import type { FetchLike, ProviderKind } from '@standup/remote-api'
import type { Context, Handler } from 'hono'

import { getCookie } from 'hono/cookie'

import type { TokenRefresher } from '../accounts/accounts'
import type { Auth } from '../auth/auth'
import type { HostCheck } from '../ssrf/ssrf'
import type { Store } from '../store/store'
import type { PendingConnect } from '../store/store.types'
import type { Upstream } from '../upstream/upstream'
import type { UpstreamTokens } from '../upstream/upstream.types'
import type { Form } from './connect.request'

import { providerFor } from '../accounts/accounts'
import { readForm } from './connect.request'
import { sendExpired } from './connect.urls'

export interface ConnectDeps {
    auth: Auth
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
    pending: PendingConnect
    source: 'oauth' | 'pat'
    tokens: UpstreamTokens
}

export type PendingHandler = (
    pending: PendingConnect,
    c: Context,
    form: Form
) => Promise<Response> | Response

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
): Handler {
    return async c => {
        const pending = deps.store.pending.get(
            c.req.param('pendingId') ?? '',
            getCookie(c, cookieName),
            deps.now()
        )

        if (!pending) {
            return sendExpired(c)
        }

        if (pending.finishedRedirect) {
            return c.redirect(pending.finishedRedirect)
        }

        return handler(pending, c, await readForm(c))
    }
}
