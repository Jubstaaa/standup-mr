import type { ErrorHandler } from 'hono'

import { Hono } from 'hono'
import { rateLimiter } from 'hono-rate-limiter'
import { bodyLimit } from 'hono/body-limit'
import { routePath } from 'hono/route'

import type { ConnectDeps, PendingHandler } from './connect.deps'

import { errorDetail } from '../errors/errors'
import { logger } from '../logger/logger'
import { clientKey } from '../rate-limit/rate-limit'
import { connectCookie } from './connect-cookie'
import { renderMessagePage } from './connect-page'
import {
    FORM_BODY_LIMIT_BYTES,
    TOKEN_FORM_LIMIT_PER_MINUTE,
} from './connect.constants'
import { withPending } from './connect.deps'
import { addPastedToken, chooseHost, registerInstance } from './connect.hosts'
import { finishUpstreamLogin, startUpstreamLogin } from './connect.login'
import {
    cancel,
    decideConsent,
    finish,
    showConsent,
    showPage,
    signIn,
    start,
} from './connect.session'
import {
    removeAccount,
    saveSchedule,
    saveWebhook,
    sendTest,
} from './connect.settings'

export type { ConnectDeps } from './connect.deps'

export function createConnectRouter(deps: ConnectDeps): Hono {
    const cookieName = connectCookie(deps.baseUrl).name
    const router = new Hono()
    const pending = (handler: PendingHandler) =>
        withPending(deps, cookieName, handler)
    const tokenLimit = rateLimiter({
        keyGenerator: clientKey,
        limit: TOKEN_FORM_LIMIT_PER_MINUTE,
        standardHeaders: 'draft-7',
        windowMs: 60_000,
    })

    router.use(bodyLimit({ maxSize: FORM_BODY_LIMIT_BYTES }))
    router.get('/sign-in', signIn(deps))
    router.get('/start', start(deps))
    router.get('/consent', showConsent(deps))
    router.post('/consent', decideConsent(deps))
    router.get('/callback/:kind/:host?', finishUpstreamLogin(deps, cookieName))
    router.get('/:pendingId', pending(showPage(deps)))
    router.get(
        '/:pendingId/link/:kind/:host?',
        pending(startUpstreamLogin(deps))
    )
    router.post(
        '/:pendingId/self-hosted',
        tokenLimit,
        pending(chooseHost(deps))
    )
    router.post(
        '/:pendingId/instances',
        tokenLimit,
        pending(registerInstance(deps))
    )
    router.post('/:pendingId/token', tokenLimit, pending(addPastedToken(deps)))
    router.post(
        '/:pendingId/accounts/:accountId/remove',
        pending(removeAccount(deps))
    )
    router.post('/:pendingId/webhook', pending(saveWebhook(deps)))
    router.post('/:pendingId/schedule', pending(saveSchedule(deps)))
    router.post(
        '/:pendingId/schedule/test',
        tokenLimit,
        pending(sendTest(deps))
    )
    router.post('/:pendingId/finish', pending(finish(deps)))
    router.post('/:pendingId/cancel', pending(cancel(deps)))
    router.onError(handleError)

    return router
}

const handleError: ErrorHandler = (error, c) => {
    logger.error(
        `connect ${c.req.method} ${routePath(c)}: ${errorDetail(error)}`
    )

    return c.html(
        renderMessagePage(
            'Something went wrong',
            'The connect page hit an error. Go back to your app and connect again; if it keeps happening, report it on the support page.'
        ),
        500
    )
}
