import type { Request, RequestHandler, Response } from 'express'

import type { UpstreamLogin } from '../store/store.types'
import type { UpstreamApp } from '../upstream/upstream'
import type { ConnectDeps, PendingHandler } from './connect.deps'
import type { PageParams } from './connect.urls'

import { randomToken } from '../crypto/crypto'
import { errorDetail } from '../errors/errors'
import { browserSecret, linkAccount } from './connect.deps'
import { query, routeApp } from './connect.request'
import { pageUrl, sendExpired } from './connect.urls'

interface CallbackLogin {
    app: UpstreamApp
    login: UpstreamLogin
    state: string
}

export function finishUpstreamLogin(
    deps: ConnectDeps,
    cookieName: string
): RequestHandler {
    return async (req, res) => {
        const callback = resolveCallbackLogin(deps, cookieName, req)
        if (!callback) {
            sendExpired(res)
            return
        }
        const { app, login } = callback
        const { pending } = login
        const panel: PageParams = app.isInstance
            ? { host: app.host, provider: app.kind }
            : { provider: app.kind }
        const failed = app.isInstance
            ? 'signin-failed-instance'
            : 'signin-failed'
        if (!query(req, 'code')) {
            redirectWithoutCode(req, res, app, {
                cancelled: pageUrl(pending.id, {
                    ...panel,
                    error: 'signin-cancelled',
                }),
                failed: pageUrl(pending.id, { ...panel, error: failed }),
            })
            return
        }
        try {
            await completeLogin(deps, req, callback)
            res.redirect(pageUrl(pending.id))
        } catch (error) {
            console.error(
                `sign-in to ${app.kind} ${app.host} failed: ${errorDetail(error)}`
            )
            res.redirect(pageUrl(pending.id, { ...panel, error: failed }))
        }
    }
}

export function startUpstreamLogin(deps: ConnectDeps): PendingHandler {
    return async (pending, req, res) => {
        const route = routeApp(req)
        const app =
            route &&
            deps.upstream.resolve(route.kind, route.host, pending.connectionId)
        if (!app) {
            res.redirect(pageUrl(pending.id))
            return
        }
        const state = randomToken()
        const codeVerifier = randomToken()
        deps.store.authorizations.setUpstreamLogin(
            pending,
            state,
            codeVerifier,
            app
        )
        res.redirect(
            await deps.upstream.authorizationUrl(app, state, codeVerifier)
        )
    }
}

async function completeLogin(
    deps: ConnectDeps,
    req: Request,
    { app, login, state }: CallbackLogin
): Promise<void> {
    const { pending } = login
    const tokens = await deps.upstream.exchangeCode(
        app,
        new URL(req.originalUrl, deps.baseUrl),
        state,
        login.codeVerifier,
        deps.now()
    )
    await linkAccount(deps, {
        host: app.host,
        kind: app.kind,
        pending,
        source: 'oauth',
        tokens,
    })
    if (app.isInstance) {
        deps.store.instances.markVerified(
            pending.connectionId,
            app.kind,
            app.host,
            deps.now()
        )
    }
}

function redirectWithoutCode(
    req: Request,
    res: Response,
    app: UpstreamApp,
    targets: { cancelled: string; failed: string }
): void {
    const upstreamError = query(req, 'error')
    if (upstreamError === 'access_denied') {
        res.redirect(targets.cancelled)
        return
    }
    console.error(
        `sign-in to ${app.kind} ${app.host} returned no code: error=${upstreamError || '(none)'} ${query(req, 'error_description')}`
    )
    res.redirect(targets.failed)
}

function resolveCallbackLogin(
    deps: ConnectDeps,
    cookieName: string,
    req: Request
): CallbackLogin | undefined {
    const route = routeApp(req)
    const state = query(req, 'state')
    const login = state
        ? deps.store.authorizations.takeUpstreamLogin(
              state,
              browserSecret(req, cookieName),
              deps.now()
          )
        : undefined
    const isSameApp =
        route && login?.kind === route.kind && login.host === route.host
    const app =
        isSameApp &&
        deps.upstream.resolve(
            login.kind,
            login.host,
            login.pending.connectionId
        )
    if (login && route && !isSameApp) {
        console.error(
            `upstream callback for ${route.kind} ${route.host} came back for a login started with ${login.kind} ${login.host}; refused`
        )
    }
    if (!isSameApp || !app || login.pending.finishedRedirect) return undefined
    return { app, login, state }
}
