import type { Context, Handler } from 'hono'

import { setCookie } from 'hono/cookie'

import type { ConnectDeps, PendingHandler } from './connect.deps'

import { connectionIdFor } from '../auth/auth'
import { randomToken } from '../crypto/crypto'
import { appPath, callbackUrl } from '../upstream/upstream'
import { identifyClient } from './client-identity'
import { connectCookie } from './connect-cookie'
import { renderConnectPage, renderConsentPage } from './connect-page'
import {
    clientName,
    completeAuthorization,
    consent,
    sessionUserId,
    signInAnonymously,
    verifiedQuery,
} from './connect.auth'
import { chosenHost, field, readForm } from './connect.request'
import { pageMessages, pageUrl, sendExpired, setupUrl } from './connect.urls'

export function cancel(deps: ConnectDeps): PendingHandler {
    return async (pending, c) => {
        if (!deps.store.connections.isActive(pending.connectionId)) {
            deps.store.connections.delete(pending.connectionId)
        }

        const redirect = await completeAuthorization(
            deps.auth,
            c,
            pending.oauthQuery,
            false
        )

        deps.store.pending.finish(pending, redirect)

        return c.redirect(redirect)
    }
}

export function decideConsent(deps: ConnectDeps): Handler {
    return async c => {
        const form = await readForm(c)
        const oauthQuery = field(form, 'oauth_query')

        if (!(await verifiedQuery(deps.auth, oauthQuery))) {
            return sendExpired(c)
        }

        return c.redirect(
            await consent(
                deps.auth,
                c,
                oauthQuery,
                field(form, 'accept') === 'yes'
            )
        )
    }
}

export function finish(deps: ConnectDeps): PendingHandler {
    return async (pending, c) => {
        if (deps.store.accounts.list(pending.connectionId).length === 0) {
            return c.redirect(
                pageUrl(pending.id, { error: 'finish-no-account' })
            )
        }

        const redirect = await completeAuthorization(
            deps.auth,
            c,
            pending.oauthQuery,
            true
        )

        deps.store.connections.activate(pending.connectionId, deps.now())
        deps.store.pending.finish(pending, redirect)

        return c.redirect(redirect)
    }
}

export function showConsent(deps: ConnectDeps): Handler {
    return async c => {
        const oauthQuery = signedQuery(c)
        const params = await verifiedQuery(deps.auth, oauthQuery)

        if (!params) {
            return sendExpired(c)
        }

        c.header('Cache-Control', 'no-store')

        return c.html(
            renderConsentPage(await clientIdentity(deps, c, params), oauthQuery)
        )
    }
}

export function showPage(deps: ConnectDeps): PendingHandler {
    const { store, upstream } = deps

    return async (pending, c) => {
        const chosen = chosenHost(c)
        const app = chosen
            ? upstream.resolve(chosen.kind, chosen.host, pending.connectionId)
            : undefined

        c.header('Cache-Control', 'no-store')

        return c.html(
            renderConnectPage({
                accounts: store.accounts.list(pending.connectionId),
                client: await clientIdentity(
                    deps,
                    c,
                    new URLSearchParams(pending.oauthQuery)
                ),
                pendingId: pending.id,
                schedule: store.schedules.get(pending.connectionId),
                webhook: store.connections.getWebhook(pending.connectionId),
                ...pageMessages(c),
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
}

export function signIn(deps: ConnectDeps): Handler {
    return async c => {
        const oauthQuery = signedQuery(c)

        if (!(await verifiedQuery(deps.auth, oauthQuery))) {
            return sendExpired(c)
        }

        return signInAnonymously(deps.auth, c, oauthQuery)
    }
}

export function start(deps: ConnectDeps): Handler {
    return async c => {
        const oauthQuery = signedQuery(c)
        const userId = await sessionUserId(deps.auth, c)
        const params = await verifiedQuery(deps.auth, oauthQuery)
        const clientId = params?.get('client_id')

        if (!userId || !clientId) {
            return sendExpired(c)
        }

        const connectionId = connectionIdFor(userId, clientId)
        const now = deps.now()
        const browserSecret = randomToken()

        deps.store.connections.ensure(connectionId, now)
        const pending = deps.store.pending.create(
            {
                browserSecret,
                connectionId,
                oauthQuery,
                pendingId: randomToken(),
            },
            now
        )
        const cookie = connectCookie(deps.baseUrl)

        setCookie(c, cookie.name, browserSecret, cookie.options)

        return c.redirect(pageUrl(pending.id))
    }
}

async function clientIdentity(
    deps: ConnectDeps,
    c: Context,
    params: URLSearchParams
) {
    return identifyClient(
        await clientName(deps.auth, c, params.get('client_id') ?? ''),
        params.get('redirect_uri') ?? ''
    )
}

function signedQuery(c: Context): string {
    return new URL(c.req.url).search.slice(1)
}
