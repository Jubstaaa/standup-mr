import type {
    ErrorRequestHandler,
    Request,
    RequestHandler,
    Response,
} from 'express'

import cookieParser from 'cookie-parser'
import { Router, urlencoded } from 'express'
import { rateLimit } from 'express-rate-limit'

import type { FetchLike, ProviderKind } from '../../../src/standup.types'
import type { TokenRefresher } from '../accounts/accounts'
import type { HostCheck } from '../ssrf/ssrf'
import type { Store } from '../store/store'
import type { PendingAuthorization } from '../store/store.types'
import type { Upstream } from '../upstream/upstream'
import type { UpstreamTokens } from '../upstream/upstream.types'
import type { ConnectErrorCode, ConnectNoticeCode } from './connect.constants'

import { inferWebhookKind } from '../../../src/notify/notify'
import { providerFor } from '../accounts/accounts'
import { randomToken } from '../crypto/crypto'
import { errorDetail } from '../errors/errors'
import { clientKey } from '../rate-limit/rate-limit'
import {
    nextRunAt,
    parseSchedule,
    ScheduleError,
    sendDigest,
} from '../schedule/schedule'
import { normalizeHost } from '../ssrf/ssrf'
import { appPath, callbackUrl } from '../upstream/upstream'
import { GITHUB_HOST, GITLAB_HOST } from '../upstream/upstream.constants'
import { identifyClient } from './client-identity'
import { connectCookie } from './connect-cookie'
import { digestErrorCode, hostErrorCode } from './connect-errors'
import { renderConnectPage, renderMessagePage } from './connect-page'
import {
    CONNECT_ERRORS,
    CONNECT_NOTICES,
    TOKEN_FORM_LIMIT_PER_MINUTE,
} from './connect.constants'

export interface ConnectDeps {
    baseUrl: URL
    fetchImpl: FetchLike
    freshAccessToken: TokenRefresher
    githubAppSlug?: string | undefined
    hostCheck: HostCheck
    now: () => number
    store: Store
    upstream: Upstream
}

interface PageParams {
    error?: ConnectErrorCode
    host?: string
    notice?: ConnectNoticeCode
    provider?: ProviderKind
}

type PendingHandler = (
    pending: PendingAuthorization,
    req: Request,
    res: Response
) => Promise<void> | void

export function createConnectRouter(deps: ConnectDeps): Router {
    const { store, upstream } = deps
    const cookieName = connectCookie(deps.baseUrl).name
    const router = Router()

    function browserSecret(req: Request): string | undefined {
        const cookies = req.cookies as Record<string, unknown> | undefined
        const value = cookies?.[cookieName]
        return typeof value === 'string' ? value : undefined
    }
    router.use(cookieParser(), urlencoded({ extended: false, limit: '8kb' }))

    function withPending(handler: PendingHandler): RequestHandler {
        return async (req, res) => {
            const pending = store.authorizations.getPending(
                String(req.params.pendingId),
                browserSecret(req),
                deps.now()
            )
            if (!pending) {
                sendExpired(res)
                return
            }

            if (pending.finishedRedirect) {
                res.redirect(pending.finishedRedirect)
                return
            }
            await handler(pending, req, res)
        }
    }

    function routeApp(
        req: Request
    ): undefined | { host: string; kind: ProviderKind } {
        const { host, kind } = req.params
        if (!isProviderKind(kind)) return undefined
        return {
            host: typeof host === 'string' ? host : defaultHost(kind),
            kind,
        }
    }

    async function linkAccount(
        pending: PendingAuthorization,
        kind: ProviderKind,
        host: string,
        tokens: UpstreamTokens,
        source: 'oauth' | 'pat'
    ): Promise<void> {
        const identity = await providerFor(
            kind,
            host,
            tokens.accessToken,
            deps.fetchImpl
        ).getIdentity()
        store.accounts.add({
            connectionId: pending.connectionId,
            host,
            provider: kind,
            source,
            username: identity.username,
            ...tokens,
        })
    }

    const showPage: PendingHandler = (pending, req, res) => {
        const client = store.clients.get(pending.clientId)
        const chosen = chosenHost(req)
        const app = chosen
            ? upstream.resolve(chosen.kind, chosen.host, pending.connectionId)
            : undefined
        res.setHeader('Cache-Control', 'no-store')
        res.send(
            renderConnectPage({
                accounts: store.accounts.list(pending.connectionId),
                client: identifyClient(
                    client?.client_name,
                    pending.redirectUri
                ),
                pendingId: pending.id,
                schedule: store.schedules.get(pending.connectionId),
                webhook: store.connections.getWebhook(pending.connectionId),
                ...pageMessages(req),
                githubInstallUrl: deps.githubAppSlug
                    ? `https://github.com/apps/${deps.githubAppSlug}/installations/new`
                    : undefined,
                providers: upstream.builtIn.map(builtIn => ({
                    host: builtIn.host,
                    href: `${pageUrl(pending.id)}/link/${appPath(builtIn.kind, builtIn.host)}`,
                    kind: builtIn.kind,
                })),
                selfHosted: chosen && {
                    ...chosen,
                    callbackUrl: callbackUrl(
                        deps.baseUrl,
                        chosen.kind,
                        chosen.host
                    ),
                    canSetUp: !app || (app.isInstance && !app.isVerified),
                    setupUrl: setupUrl(chosen.kind, chosen.host),
                    signInHref: app
                        ? `${pageUrl(pending.id)}/link/${appPath(chosen.kind, chosen.host)}`
                        : undefined,
                },
            })
        )
    }

    const startUpstreamLogin: PendingHandler = async (pending, req, res) => {
        const route = routeApp(req)
        const app =
            route &&
            upstream.resolve(route.kind, route.host, pending.connectionId)
        if (!app) {
            res.redirect(pageUrl(pending.id))
            return
        }
        const state = randomToken()
        const codeVerifier = randomToken()
        store.authorizations.setUpstreamLogin(pending, state, codeVerifier, app)
        res.redirect(await upstream.authorizationUrl(app, state, codeVerifier))
    }

    const finishUpstreamLogin: RequestHandler = async (req, res) => {
        const route = routeApp(req)
        const state = query(req, 'state')
        const login = state
            ? store.authorizations.takeUpstreamLogin(
                  state,
                  browserSecret(req),
                  deps.now()
              )
            : undefined
        const isSameApp =
            route && login?.kind === route.kind && login.host === route.host
        const app =
            isSameApp &&
            upstream.resolve(login.kind, login.host, login.pending.connectionId)
        if (login && route && !isSameApp) {
            console.error(
                `upstream callback for ${route.kind} ${route.host} came back for a login started with ${login.kind} ${login.host}; refused`
            )
        }
        if (!isSameApp || !app || login.pending.finishedRedirect) {
            sendExpired(res)
            return
        }
        const { pending } = login
        const panel = app.isInstance
            ? { host: app.host, provider: app.kind }
            : { provider: app.kind }
        const failed = app.isInstance
            ? 'signin-failed-instance'
            : 'signin-failed'
        if (!query(req, 'code')) {
            const upstreamError = query(req, 'error')
            if (upstreamError === 'access_denied') {
                res.redirect(
                    pageUrl(pending.id, { ...panel, error: 'signin-cancelled' })
                )
                return
            }
            console.error(
                `sign-in to ${app.kind} ${app.host} returned no code: error=${upstreamError || '(none)'} ${query(req, 'error_description')}`
            )
            res.redirect(pageUrl(pending.id, { ...panel, error: failed }))
            return
        }
        try {
            const tokens = await upstream.exchangeCode(
                app,
                new URL(req.originalUrl, deps.baseUrl),
                state,
                login.codeVerifier,
                deps.now()
            )
            await linkAccount(pending, app.kind, app.host, tokens, 'oauth')
            if (app.isInstance) {
                store.instances.markVerified(
                    pending.connectionId,
                    app.kind,
                    app.host,
                    deps.now()
                )
            }
            res.redirect(pageUrl(pending.id))
        } catch (error) {
            console.error(
                `sign-in to ${app.kind} ${app.host} failed: ${errorDetail(error)}`
            )
            res.redirect(pageUrl(pending.id, { ...panel, error: failed }))
        }
    }

    const chooseHost: PendingHandler = async (pending, req, res) => {
        const provider = field(req, 'provider')
        if (!isProviderKind(provider)) {
            res.redirect(pageUrl(pending.id))
            return
        }
        try {
            const host = normalizeHost(field(req, 'host'))
            await deps.hostCheck(host)
            res.redirect(pageUrl(pending.id, { host, provider }))
        } catch (error) {
            res.redirect(pageUrl(pending.id, { error: hostErrorCode(error) }))
        }
    }

    const registerInstance: PendingHandler = async (pending, req, res) => {
        const provider = field(req, 'provider')
        const clientId = field(req, 'client_id')
        const clientSecret = field(req, 'client_secret')
        if (!isProviderKind(provider)) {
            res.redirect(pageUrl(pending.id))
            return
        }
        let host = ''
        const refuse = (error: ConnectErrorCode) => {
            res.redirect(pageUrl(pending.id, { error, host, provider }))
        }
        try {
            host = normalizeHost(field(req, 'host'))
            if (!clientId || !clientSecret) {
                refuse('instance-fields')
                return
            }
            if (host === defaultHost(provider)) {
                refuse('instance-built-in')
                return
            }
            await deps.hostCheck(host)
        } catch (error) {
            refuse(hostErrorCode(error))
            return
        }
        const saved = store.instances.save(
            pending.connectionId,
            { clientId, clientSecret, host, kind: provider },
            deps.now()
        )
        if (!saved) {
            refuse('instance-locked')
            return
        }
        res.redirect(`${pageUrl(pending.id)}/link/${appPath(provider, host)}`)
    }

    const addPastedToken: PendingHandler = async (pending, req, res) => {
        const provider = field(req, 'provider')
        const token = field(req, 'token')
        if (!isProviderKind(provider) || !token) {
            res.redirect(pageUrl(pending.id, { error: 'token-fields' }))
            return
        }
        try {
            const host = normalizeHost(field(req, 'host'))
            await deps.hostCheck(host)
            await linkAccount(
                pending,
                provider,
                host,
                { accessToken: token, expiresAt: null, refreshToken: null },
                'pat'
            )
            res.redirect(pageUrl(pending.id))
        } catch (error) {
            res.redirect(
                pageUrl(pending.id, {
                    error: hostErrorCode(error, 'token-rejected'),
                    host: field(req, 'host'),
                    provider,
                })
            )
        }
    }

    const removeAccount: PendingHandler = (pending, req, res) => {
        store.accounts.remove(
            pending.connectionId,
            String(req.params.accountId)
        )
        res.redirect(pageUrl(pending.id))
    }

    const saveWebhook: PendingHandler = (pending, req, res) => {
        const url = field(req, 'url')
        if (!url) {
            store.connections.setWebhook(pending.connectionId, undefined)
            res.redirect(pageUrl(pending.id))
            return
        }

        const kind = url.startsWith('https://') ? inferWebhookKind(url) : null
        if (!kind) {
            res.redirect(pageUrl(pending.id, { error: 'webhook-invalid' }))
            return
        }
        store.connections.setWebhook(pending.connectionId, { kind, url })
        res.redirect(pageUrl(pending.id))
    }

    const saveSchedule: PendingHandler = (pending, req, res) => {
        if (field(req, 'enabled') !== 'on') {
            store.schedules.delete(pending.connectionId)
            res.redirect(pageUrl(pending.id, { notice: 'schedule-off' }))
            return
        }
        try {
            const settings = parseSchedule({
                days: fieldList(req, 'day'),
                time: field(req, 'time'),
                timezone: field(req, 'timezone'),
            })
            store.schedules.set(
                pending.connectionId,
                settings,
                nextRunAt(settings, deps.now())
            )
            res.redirect(pageUrl(pending.id, { notice: 'schedule-saved' }))
        } catch (error) {
            if (!(error instanceof ScheduleError)) throw error
            res.redirect(pageUrl(pending.id, { error: error.code }))
        }
    }

    const sendTest: PendingHandler = async (pending, _req, res) => {
        try {
            await sendDigest(deps, pending.connectionId)
            res.redirect(pageUrl(pending.id, { notice: 'test-posted' }))
        } catch (error) {
            res.redirect(pageUrl(pending.id, { error: digestErrorCode(error) }))
        }
    }

    const finish: PendingHandler = (pending, _req, res) => {
        if (store.accounts.list(pending.connectionId).length === 0) {
            res.redirect(pageUrl(pending.id, { error: 'finish-no-account' }))
            return
        }
        const code = randomToken()
        const redirect = redirectToClient(pending, { code })
        store.authorizations.completePending(
            pending,
            code,
            redirect,
            deps.now()
        )
        res.redirect(redirect)
    }

    const cancel: PendingHandler = (pending, _req, res) => {
        store.connections.delete(pending.connectionId)
        res.redirect(redirectToClient(pending, { error: 'access_denied' }))
    }

    const tokenLimit = rateLimit({
        keyGenerator: clientKey,
        legacyHeaders: false,
        limit: TOKEN_FORM_LIMIT_PER_MINUTE,
        standardHeaders: 'draft-8',
        windowMs: 60_000,
    })

    router.get('/callback/:kind{/:host}', finishUpstreamLogin)
    router.get('/:pendingId', withPending(showPage))
    router.get(
        '/:pendingId/link/:kind{/:host}',
        withPending(startUpstreamLogin)
    )
    router.post('/:pendingId/self-hosted', tokenLimit, withPending(chooseHost))
    router.post(
        '/:pendingId/instances',
        tokenLimit,
        withPending(registerInstance)
    )
    router.post('/:pendingId/token', tokenLimit, withPending(addPastedToken))
    router.post(
        '/:pendingId/accounts/:accountId/remove',
        withPending(removeAccount)
    )
    router.post('/:pendingId/webhook', withPending(saveWebhook))
    router.post('/:pendingId/schedule', withPending(saveSchedule))
    router.post('/:pendingId/schedule/test', tokenLimit, withPending(sendTest))
    router.post('/:pendingId/finish', withPending(finish))
    router.post('/:pendingId/cancel', withPending(cancel))

    const handleError: ErrorRequestHandler = (error, req, res, next) => {
        console.error(
            `connect ${req.method} ${(req.route as undefined | { path?: string })?.path ?? req.path}: ${errorDetail(error)}`
        )
        if (res.headersSent) {
            next(error)
            return
        }
        res.status(500).send(
            renderMessagePage(
                'Something went wrong',
                'The connect page hit an error. Go back to your app and connect again; if it keeps happening, report it on the support page.'
            )
        )
    }
    router.use(handleError)

    return router
}

function bodyOf(req: Request): Record<string, unknown> | undefined {
    return req.body as Record<string, unknown> | undefined
}

function chosenHost(
    req: Request
): undefined | { host: string; kind: ProviderKind } {
    const kind = query(req, 'provider')
    if (!isProviderKind(kind) || !query(req, 'host')) return undefined
    try {
        return { host: normalizeHost(query(req, 'host')), kind }
    } catch {
        return undefined
    }
}

function defaultHost(kind: ProviderKind): string {
    return kind === 'github' ? GITHUB_HOST : GITLAB_HOST
}

function field(req: Request, name: string): string {
    const value = bodyOf(req)?.[name]
    return typeof value === 'string' ? value.trim() : ''
}

function fieldList(req: Request, name: string): string[] {
    const value = bodyOf(req)?.[name]
    const values = Array.isArray(value) ? value : [value]
    return values.filter((item): item is string => typeof item === 'string')
}

function isKey<T extends object>(
    table: T,
    key: string
): key is Extract<keyof T, string> {
    return Object.hasOwn(table, key)
}

function isProviderKind(value: unknown): value is ProviderKind {
    return value === 'github' || value === 'gitlab'
}

function pageMessages(req: Request): { error?: string; notice?: string } {
    const error = query(req, 'error')
    const notice = query(req, 'notice')
    const provider = query(req, 'provider')
    const host =
        chosenHost(req)?.host ??
        (isProviderKind(provider) ? defaultHost(provider) : 'that host')
    return {
        ...(isKey(CONNECT_ERRORS, error)
            ? { error: CONNECT_ERRORS[error].replace('{host}', host) }
            : {}),
        ...(isKey(CONNECT_NOTICES, notice)
            ? { notice: CONNECT_NOTICES[notice] }
            : {}),
    }
}

function pageUrl(pendingId: string, params: PageParams = {}): string {
    const base = `/connect/${encodeURIComponent(pendingId)}`
    const query = new URLSearchParams(
        Object.entries(params).filter(([, value]) => value) as [
            string,
            string,
        ][]
    ).toString()
    const anchor = params.host
        ? '#self-hosted'
        : params.notice
          ? '#schedule'
          : ''
    return `${query ? `${base}?${query}` : base}${anchor}`
}

function query(req: Request, name: string): string {
    const value = req.query[name]
    return typeof value === 'string' ? value : ''
}

function redirectToClient(
    pending: PendingAuthorization,
    params: Record<string, string>
): string {
    const target = new URL(pending.redirectUri)
    for (const [name, value] of Object.entries(params)) {
        target.searchParams.set(name, value)
    }
    if (pending.state) target.searchParams.set('state', pending.state)
    return target.href
}

function sendExpired(res: Response): void {
    res.status(410).send(
        renderMessagePage(
            'This link has expired',
            'Connect links work once, for 15 minutes, and only in the browser that started them. Go back to your app and connect again.'
        )
    )
}

function setupUrl(kind: ProviderKind, host: string): string {
    return kind === 'github'
        ? `https://${host}/settings/applications/new`
        : `https://${host}/-/user_settings/applications`
}
