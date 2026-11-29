import type { ErrorRequestHandler } from 'express'

import cookieParser from 'cookie-parser'
import { Router, urlencoded } from 'express'
import { rateLimit } from 'express-rate-limit'

import type { ConnectDeps, PendingHandler } from './connect.deps'

import { errorDetail } from '../errors/errors'
import { clientKey } from '../rate-limit/rate-limit'
import { connectCookie } from './connect-cookie'
import { renderMessagePage } from './connect-page'
import { TOKEN_FORM_LIMIT_PER_MINUTE } from './connect.constants'
import { withPending } from './connect.deps'
import { addPastedToken, chooseHost, registerInstance } from './connect.hosts'
import { finishUpstreamLogin, startUpstreamLogin } from './connect.login'
import { cancel, finish, showPage } from './connect.session'
import {
    removeAccount,
    saveSchedule,
    saveWebhook,
    sendTest,
} from './connect.settings'

export type { ConnectDeps } from './connect.deps'

export function createConnectRouter(deps: ConnectDeps): Router {
    const cookieName = connectCookie(deps.baseUrl).name
    const router = Router()
    const pending = (handler: PendingHandler) =>
        withPending(deps, cookieName, handler)
    const tokenLimit = rateLimit({
        keyGenerator: clientKey,
        legacyHeaders: false,
        limit: TOKEN_FORM_LIMIT_PER_MINUTE,
        standardHeaders: 'draft-8',
        windowMs: 60_000,
    })

    router.use(cookieParser(), urlencoded({ extended: false, limit: '8kb' }))
    router.get('/callback/:kind{/:host}', finishUpstreamLogin(deps, cookieName))
    router.get('/:pendingId', pending(showPage(deps)))
    router.get(
        '/:pendingId/link/:kind{/:host}',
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
    router.use(handleError)

    return router
}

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
