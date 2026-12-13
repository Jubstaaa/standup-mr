import type { Context, Handler } from 'hono'

import { getCookie } from 'hono/cookie'

import type { UpstreamLogin } from '../store/store.types'
import type { UpstreamApp } from '../upstream/upstream'
import type { ConnectDeps, PendingHandler } from './connect.deps'
import type { PageParams } from './connect.urls'

import { randomToken } from '../crypto/crypto'
import { errorDetail } from '../errors/errors'
import { logger } from '../logger/logger'
import { linkAccount } from './connect.deps'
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
): Handler {
    return async c => {
        const callback = resolveCallbackLogin(deps, cookieName, c)

        if (!callback) {
            return sendExpired(c)
        }

        const { app, login } = callback
        const { pending } = login
        const panel: PageParams = app.isInstance
            ? { host: app.host, provider: app.kind }
            : { provider: app.kind }
        const failed = app.isInstance
            ? 'signin-failed-instance'
            : 'signin-failed'

        if (!query(c, 'code')) {
            return redirectWithoutCode(c, app, {
                cancelled: pageUrl(pending.id, {
                    ...panel,
                    error: 'signin-cancelled',
                }),
                failed: pageUrl(pending.id, { ...panel, error: failed }),
            })
        }

        try {
            await completeLogin(deps, c, callback)

            return c.redirect(pageUrl(pending.id))
        } catch (error) {
            logger.error(
                `sign-in to ${app.kind} ${app.host} failed: ${errorDetail(error)}`
            )

            return c.redirect(pageUrl(pending.id, { ...panel, error: failed }))
        }
    }
}

export function startUpstreamLogin(deps: ConnectDeps): PendingHandler {
    return async (pending, c) => {
        const route = routeApp(c)
        const app =
            route &&
            deps.upstream.resolve(route.kind, route.host, pending.connectionId)

        if (!app) {
            return c.redirect(pageUrl(pending.id))
        }

        const state = randomToken()
        const codeVerifier = randomToken()

        deps.store.pending.setUpstreamLogin(pending, state, codeVerifier, app)

        return c.redirect(
            await deps.upstream.authorizationUrl(app, state, codeVerifier)
        )
    }
}

async function completeLogin(
    deps: ConnectDeps,
    c: Context,
    { app, login, state }: CallbackLogin
): Promise<void> {
    const { pending } = login
    const tokens = await deps.upstream.exchangeCode(
        app,
        publicUrl(c, deps.baseUrl),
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

function publicUrl(c: Context, baseUrl: URL): URL {
    const { pathname, search } = new URL(c.req.url)

    return new URL(`${pathname}${search}`, baseUrl)
}

function redirectWithoutCode(
    c: Context,
    app: UpstreamApp,
    targets: { cancelled: string; failed: string }
): Response {
    const upstreamError = query(c, 'error')

    if (upstreamError === 'access_denied') {
        return c.redirect(targets.cancelled)
    }

    logger.error(
        `sign-in to ${app.kind} ${app.host} returned no code: error=${upstreamError || '(none)'} ${query(c, 'error_description')}`
    )

    return c.redirect(targets.failed)
}

function resolveCallbackLogin(
    deps: ConnectDeps,
    cookieName: string,
    c: Context
): CallbackLogin | undefined {
    const route = routeApp(c)
    const state = query(c, 'state')
    const login = state
        ? deps.store.pending.takeUpstreamLogin(
              state,
              getCookie(c, cookieName),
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
        logger.error(
            `upstream callback for ${route.kind} ${route.host} came back for a login started with ${login.kind} ${login.host}; refused`
        )
    }

    if (!isSameApp || !app || login.pending.finishedRedirect) {
        return undefined
    }

    return { app, login, state }
}
