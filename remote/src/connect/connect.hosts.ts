import type { ConnectErrorCode } from './connect.constants'
import type { ConnectDeps, PendingHandler } from './connect.deps'

import { normalizeHost } from '../ssrf/ssrf'
import { appPath } from '../upstream/upstream'
import { hostErrorCode } from './connect-errors'
import { linkAccount } from './connect.deps'
import { defaultHost, field, isProviderKind } from './connect.request'
import { pageUrl } from './connect.urls'

export function addPastedToken(deps: ConnectDeps): PendingHandler {
    return async (pending, req, res) => {
        const provider = field(req, 'provider')
        const token = field(req, 'token')
        if (!isProviderKind(provider) || !token) {
            res.redirect(pageUrl(pending.id, { error: 'token-fields' }))
            return
        }
        try {
            const host = normalizeHost(field(req, 'host'))
            await deps.hostCheck(host)
            await linkAccount(deps, {
                host,
                kind: provider,
                pending,
                source: 'pat',
                tokens: {
                    accessToken: token,
                    expiresAt: null,
                    refreshToken: null,
                },
            })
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
}

export function chooseHost(deps: ConnectDeps): PendingHandler {
    return async (pending, req, res) => {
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
}

export function registerInstance(deps: ConnectDeps): PendingHandler {
    return async (pending, req, res) => {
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
        const saved = deps.store.instances.save(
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
}
