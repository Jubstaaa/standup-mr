import type { Provider } from '@standup/remote-api'
import type { FetchLike, ProviderKind } from '@standup/remote-api'

import { GitHubProvider } from '@standup/remote-api'
import { GitLabProvider } from '@standup/remote-api'
import * as oauth from 'oauth4webapi'

import type { AccountRepository } from '../store/account-repository'
import type { Upstream } from '../upstream/upstream'
import type { UpstreamTokens } from '../upstream/upstream.types'
import type { Account } from './accounts.types'

import { errorDetail } from '../errors/errors'
import { logger } from '../logger/logger'
import { REFRESH_CLAIM_MS, REFRESH_MARGIN_MS } from './accounts.constants'

export type TokenRefresher = ReturnType<typeof createTokenRefresher>

export class AccountError extends Error {}

export function createTokenRefresher(
    upstream: Pick<Upstream, 'refresh' | 'resolve'>,
    accounts: AccountRepository
) {
    const inFlight = new Map<string, Promise<string>>()

    async function refresh(stale: Account, now: number): Promise<string> {
        const account = accounts.get(stale.id)

        if (!account) {
            throw new AccountError(
                `The ${describeAccount(stale)} account is no longer linked. Reconnect the connector.`
            )
        }

        if (isCurrent(account, now)) {
            return account.accessToken
        }

        const app = upstream.resolve(
            account.provider,
            account.host,
            account.connectionId
        )

        if (!app || !account.refreshToken) {
            throw new AccountError(
                `The ${describeAccount(account)} login has expired. Reconnect the connector.`
            )
        }

        if (!accounts.claimRefresh(account.id, now, now + REFRESH_CLAIM_MS)) {
            throw new Error(
                `The ${describeAccount(account)} login is being renewed by another request. Try again in a moment.`
            )
        }

        let tokens: UpstreamTokens

        try {
            tokens = await upstream.refresh(app, account.refreshToken, now)
        } catch (cause) {
            accounts.releaseRefresh(account.id)
            const refusal =
                cause instanceof oauth.ResponseBodyError
                    ? ` (${cause.error}, HTTP ${cause.status})`
                    : ''

            logger.error(
                `token renewal failed for ${describeAccount(account)}: ${errorDetail(cause)}${refusal}`
            )
            throw refreshFailure(account, cause)
        }

        try {
            accounts.updateTokens(account.id, tokens)
        } catch (cause) {
            logger.error(
                `renewed tokens for ${describeAccount(account)} could not be saved: ${errorDetail(cause)}`
            )
            throw new AccountError(
                `The ${describeAccount(account)} login was renewed but could not be saved. Reconnect the connector.`
            )
        }

        return tokens.accessToken
    }

    return async function freshAccessToken(
        account: Account,
        now: number
    ): Promise<string> {
        if (isCurrent(account, now)) {
            return account.accessToken
        }

        const pending = inFlight.get(account.id)

        if (pending) {
            return pending
        }

        const refreshing = refresh(account, now).finally(() =>
            inFlight.delete(account.id)
        )

        inFlight.set(account.id, refreshing)

        return refreshing
    }
}

export function describeAccount(account: Account): string {
    return `${account.provider} · ${account.host} · ${account.username}`
}

export function pickAccount(
    accounts: Account[],
    filter: { host?: string | undefined; provider?: ProviderKind | undefined }
): Account {
    if (accounts.length === 0) {
        throw new AccountError(
            'No account is linked to this connector. Reconnect it and link GitHub or GitLab.'
        )
    }

    const host = filter.host?.toLowerCase()
    const matches = accounts.filter(
        account =>
            (!filter.provider || account.provider === filter.provider) &&
            (!host || account.host === host)
    )
    const [only] = matches

    if (matches.length === 1 && only) {
        return only
    }

    const linked = accounts.map(describeAccount).join('; ')

    if (matches.length === 0) {
        throw new AccountError(
            `No linked account matches. Linked accounts: ${linked}.`
        )
    }

    throw new AccountError(
        `Several accounts are linked (${linked}). Pass provider or host to pick one — ask the user which they mean.`
    )
}

export function providerFor(
    kind: ProviderKind,
    host: string,
    token: string,
    fetchImpl?: FetchLike
): Provider {
    return kind === 'github'
        ? new GitHubProvider(host, token, fetchImpl)
        : new GitLabProvider(host, token, fetchImpl)
}

function isCurrent(account: Account, now: number): boolean {
    return (
        account.source !== 'oauth' ||
        account.expiresAt === null ||
        account.expiresAt - REFRESH_MARGIN_MS > now
    )
}

function isRefusedGrant(error: unknown): boolean {
    return (
        error instanceof oauth.ResponseBodyError &&
        error.error === 'invalid_grant'
    )
}

function isRejectedClient(error: unknown): boolean {
    return (
        error instanceof oauth.ResponseBodyError &&
        (error.error === 'invalid_client' ||
            error.error === 'unauthorized_client')
    )
}

function refreshFailure(account: Account, cause: unknown): Error {
    if (isRefusedGrant(cause)) {
        return new AccountError(
            `The ${describeAccount(account)} login could not be renewed. Reconnect the connector.`
        )
    }

    if (isRejectedClient(cause)) {
        return new Error(
            `The ${account.host} sign-in app was rejected, so the ${describeAccount(account)} login cannot be renewed. The server operator has to fix the app; reconnecting will not help.`,
            { cause }
        )
    }

    return new Error(
        `The ${describeAccount(account)} login could not be renewed right now. Try again in a few minutes.`,
        { cause }
    )
}
