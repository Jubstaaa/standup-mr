import type { Request, RequestHandler, Response } from 'express'

import type { FetchLike, ProviderKind } from '../../../src/standup.types'
import type { TokenRefresher } from '../accounts/accounts'
import type { HostCheck } from '../ssrf/ssrf'
import type { Store } from '../store/store'
import type { PendingAuthorization } from '../store/store.types'
import type { Upstream } from '../upstream/upstream'
import type { UpstreamTokens } from '../upstream/upstream.types'

import { providerFor } from '../accounts/accounts'
import { sendExpired } from './connect.urls'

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

export interface LinkAccountInput {
    host: string
    kind: ProviderKind
    pending: PendingAuthorization
    source: 'oauth' | 'pat'
    tokens: UpstreamTokens
}

export type PendingHandler = (
    pending: PendingAuthorization,
    req: Request,
    res: Response
) => Promise<void> | void

export function browserSecret(
    req: Request,
    cookieName: string
): string | undefined {
    const cookies = req.cookies as Record<string, unknown> | undefined
    const value = cookies?.[cookieName]
    return typeof value === 'string' ? value : undefined
}

export async function linkAccount(
    deps: ConnectDeps,
    { host, kind, pending, source, tokens }: LinkAccountInput
): Promise<void> {
    const identity = await providerFor(
        kind,
        host,
        tokens.accessToken,
        deps.fetchImpl
    ).getIdentity()
    deps.store.accounts.add({
        connectionId: pending.connectionId,
        host,
        provider: kind,
        source,
        username: identity.username,
        ...tokens,
    })
}

export function withPending(
    deps: ConnectDeps,
    cookieName: string,
    handler: PendingHandler
): RequestHandler {
    return async (req, res) => {
        const pending = deps.store.authorizations.getPending(
            String(req.params.pendingId),
            browserSecret(req, cookieName),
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
