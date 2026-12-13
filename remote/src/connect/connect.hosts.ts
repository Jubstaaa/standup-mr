import type { ConnectErrorCode } from './connect.constants'
import type { ConnectDeps, PendingHandler } from './connect.deps'

import { normalizeHost } from '../ssrf/ssrf'
import { appPath } from '../upstream/upstream'
import { hostErrorCode } from './connect-errors'
import { linkAccount } from './connect.deps'
import { defaultHost, field, isProviderKind } from './connect.request'
import { pageUrl } from './connect.urls'

export function addPastedToken(deps: ConnectDeps): PendingHandler {
    return async (pending, c, form) => {
        const provider = field(form, 'provider')
        const token = field(form, 'token')

        if (!isProviderKind(provider) || !token) {
            return c.redirect(pageUrl(pending.id, { error: 'token-fields' }))
        }

        try {
            const host = normalizeHost(field(form, 'host'))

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

            return c.redirect(pageUrl(pending.id))
        } catch (error) {
            return c.redirect(
                pageUrl(pending.id, {
                    error: hostErrorCode(error, 'token-rejected'),
                    host: field(form, 'host'),
                    provider,
                })
            )
        }
    }
}

export function chooseHost(deps: ConnectDeps): PendingHandler {
    return async (pending, c, form) => {
        const provider = field(form, 'provider')

        if (!isProviderKind(provider)) {
            return c.redirect(pageUrl(pending.id))
        }

        try {
            const host = normalizeHost(field(form, 'host'))

            await deps.hostCheck(host)

            return c.redirect(pageUrl(pending.id, { host, provider }))
        } catch (error) {
            return c.redirect(
                pageUrl(pending.id, { error: hostErrorCode(error) })
            )
        }
    }
}

export function registerInstance(deps: ConnectDeps): PendingHandler {
    return async (pending, c, form) => {
        const provider = field(form, 'provider')
        const clientId = field(form, 'client_id')
        const clientSecret = field(form, 'client_secret')

        if (!isProviderKind(provider)) {
            return c.redirect(pageUrl(pending.id))
        }

        let host = ''
        const refuse = (error: ConnectErrorCode) =>
            c.redirect(pageUrl(pending.id, { error, host, provider }))

        try {
            host = normalizeHost(field(form, 'host'))

            if (!clientId || !clientSecret) {
                return refuse('instance-fields')
            }

            if (host === defaultHost(provider)) {
                return refuse('instance-built-in')
            }

            await deps.hostCheck(host)
        } catch (error) {
            return refuse(hostErrorCode(error))
        }

        const saved = deps.store.instances.save(
            pending.connectionId,
            { clientId, clientSecret, host, kind: provider },
            deps.now()
        )

        if (!saved) {
            return refuse('instance-locked')
        }

        return c.redirect(
            `${pageUrl(pending.id)}/link/${appPath(provider, host)}`
        )
    }
}
