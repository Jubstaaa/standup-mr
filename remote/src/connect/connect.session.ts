import type { ConnectDeps, PendingHandler } from './connect.deps'

import { randomToken } from '../crypto/crypto'
import { appPath, callbackUrl } from '../upstream/upstream'
import { identifyClient } from './client-identity'
import { renderConnectPage } from './connect-page'
import { chosenHost } from './connect.request'
import {
    pageMessages,
    pageUrl,
    redirectToClient,
    setupUrl,
} from './connect.urls'

export function cancel(deps: ConnectDeps): PendingHandler {
    return (pending, _req, res) => {
        deps.store.connections.delete(pending.connectionId)
        res.redirect(redirectToClient(pending, { error: 'access_denied' }))
    }
}

export function finish(deps: ConnectDeps): PendingHandler {
    return (pending, _req, res) => {
        if (deps.store.accounts.list(pending.connectionId).length === 0) {
            res.redirect(pageUrl(pending.id, { error: 'finish-no-account' }))
            return
        }
        const code = randomToken()
        const redirect = redirectToClient(pending, { code })
        deps.store.authorizations.completePending(
            pending,
            code,
            redirect,
            deps.now()
        )
        res.redirect(redirect)
    }
}

export function showPage(deps: ConnectDeps): PendingHandler {
    const { store, upstream } = deps
    return (pending, req, res) => {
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
}
