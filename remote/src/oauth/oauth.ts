import type { OAuthRegisteredClientsStore } from '@modelcontextprotocol/sdk/server/auth/clients.js'
import type {
    AuthorizationParams,
    OAuthServerProvider,
} from '@modelcontextprotocol/sdk/server/auth/provider.js'
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js'
import type {
    OAuthClientInformationFull,
    OAuthTokenRevocationRequest,
    OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js'
import type { Response } from 'express'

import {
    InvalidClientMetadataError,
    InvalidGrantError,
    InvalidTargetError,
    InvalidTokenError,
} from '@modelcontextprotocol/sdk/server/auth/errors.js'
import { randomUUID } from 'node:crypto'

import type { Store } from '../store/store'

import { connectCookie } from '../connect/connect-cookie'
import { LOOPBACK_HOSTS } from '../connect/connect.constants'
import { randomToken } from '../crypto/crypto'
import {
    ACCESS_TOKEN_TTL_MS,
    REFRESH_REUSE_GRACE_MS,
    REFRESH_TOKEN_TTL_MS,
} from '../store/store.constants'

export interface OAuthProviderOptions {
    mcpUrl: URL
    now?: () => number

    siteUrl: URL
}

const SCRIPT_SCHEMES = ['javascript:', 'data:', 'vbscript:', 'file:']

export class StandupOAuthProvider implements OAuthServerProvider {
    readonly clientsStore: OAuthRegisteredClientsStore

    private readonly mcpUrl: URL
    private readonly now: () => number
    private readonly siteUrl: URL

    constructor(
        private readonly store: Store,
        options: OAuthProviderOptions
    ) {
        this.mcpUrl = options.mcpUrl
        this.now = options.now ?? Date.now
        this.siteUrl = options.siteUrl
        this.clientsStore = {
            getClient: id => store.clients.get(id),
            registerClient: client => {
                const full = client as OAuthClientInformationFull
                assertSafeRedirects(full.redirect_uris)
                store.clients.save(full, this.now())
                return full
            },
        }
    }

    authorize(
        client: OAuthClientInformationFull,
        params: AuthorizationParams,
        res: Response
    ): Promise<void> {
        return attempt(() => {
            if (params.resource && !this.isOwnResource(params.resource.href)) {
                throw new InvalidTargetError(
                    `This server only issues tokens for ${this.mcpUrl.href}`
                )
            }
            const pendingId = randomToken()
            const browserSecret = randomToken()
            this.store.authorizations.createPending(
                {
                    browserSecret,
                    clientId: client.client_id,
                    codeChallenge: params.codeChallenge,
                    pendingId,
                    redirectUri: params.redirectUri,
                    resource: params.resource?.href ?? null,
                    scopes: params.scopes ?? [],
                    state: params.state ?? null,
                },
                this.now()
            )
            const cookie = connectCookie(this.siteUrl)
            res.cookie(cookie.name, browserSecret, cookie.options)
            res.redirect(`/connect/${pendingId}`)
        })
    }

    challengeForAuthorizationCode(
        client: OAuthClientInformationFull,
        authorizationCode: string
    ): Promise<string> {
        return attempt(() => {
            const code = this.store.authorizations.peekCode(
                authorizationCode,
                this.now()
            )
            if (code?.clientId !== client.client_id) {
                throw new InvalidGrantError(
                    'Invalid or expired authorization code'
                )
            }
            return code.codeChallenge
        })
    }

    exchangeAuthorizationCode(
        client: OAuthClientInformationFull,
        authorizationCode: string,
        _codeVerifier?: string,
        redirectUri?: string
    ): Promise<OAuthTokens> {
        return attempt(() => {
            const code = this.store.authorizations.takeCode(
                authorizationCode,
                this.now()
            )
            if (code?.clientId !== client.client_id) {
                throw new InvalidGrantError(
                    'Invalid or expired authorization code'
                )
            }
            if (redirectUri !== code.redirectUri) {
                throw new InvalidGrantError('redirect_uri does not match')
            }
            return this.issue(
                client.client_id,
                code.connectionId,
                randomUUID(),
                code.scopes,
                code.resource
            )
        })
    }

    exchangeRefreshToken(
        client: OAuthClientInformationFull,
        refreshToken: string
    ): Promise<OAuthTokens> {
        return attempt(() => {
            const stored = this.store.tokens.get(refreshToken)
            if (
                stored?.kind !== 'refresh' ||
                stored.clientId !== client.client_id ||
                stored.expiresAt < this.now()
            ) {
                throw new InvalidGrantError('Invalid refresh token')
            }

            const now = this.now()
            if (stored.usedAt !== null) {
                if (now - stored.usedAt > REFRESH_REUSE_GRACE_MS) {
                    this.store.tokens.revokeFamily(stored.family)
                    throw new InvalidGrantError('Refresh token reuse detected')
                }
            } else {
                this.store.tokens.markUsed(refreshToken, now)
            }
            return this.issue(
                client.client_id,
                stored.connectionId,
                stored.family,
                stored.scopes,
                stored.resource
            )
        })
    }

    revokeToken(
        client: OAuthClientInformationFull,
        request: OAuthTokenRevocationRequest
    ): Promise<void> {
        return attempt(() => {
            const stored = this.store.tokens.get(request.token)
            if (stored?.clientId !== client.client_id) return
            this.store.connections.delete(stored.connectionId)
        })
    }

    verifyAccessToken(token: string): Promise<AuthInfo> {
        return attempt(() => {
            const stored = this.store.tokens.get(token)
            if (
                stored?.kind !== 'access' ||
                stored.expiresAt < this.now() ||
                (stored.resource !== null &&
                    !this.isOwnResource(stored.resource))
            ) {
                throw new InvalidTokenError('Invalid or expired access token')
            }
            return {
                clientId: stored.clientId,
                expiresAt: Math.floor(stored.expiresAt / 1000),
                extra: { connectionId: stored.connectionId },
                ...(stored.resource
                    ? { resource: new URL(stored.resource) }
                    : {}),
                scopes: stored.scopes,
                token,
            }
        })
    }

    private isOwnResource(resource: string): boolean {
        const trim = (url: string) => url.replace(/\/+$/, '')
        return trim(resource) === trim(this.mcpUrl.href)
    }

    private issue(
        clientId: string,
        connectionId: string,
        family: string,
        scopes: string[],
        resource: null | string
    ): OAuthTokens {
        const now = this.now()
        const accessToken = randomToken()
        const refreshToken = randomToken()
        const base = { clientId, connectionId, family, resource, scopes }
        this.store.tokens.save(accessToken, {
            ...base,
            expiresAt: now + ACCESS_TOKEN_TTL_MS,
            kind: 'access',
        })
        this.store.tokens.save(refreshToken, {
            ...base,
            expiresAt: now + REFRESH_TOKEN_TTL_MS,
            kind: 'refresh',
        })
        this.store.connections.touch(connectionId, now)
        return {
            access_token: accessToken,
            expires_in: ACCESS_TOKEN_TTL_MS / 1000,
            refresh_token: refreshToken,
            scope: scopes.join(' ') || undefined,
            token_type: 'Bearer',
        }
    }
}

function assertSafeRedirects(redirectUris: string[]): void {
    for (const redirect of redirectUris) {
        const url = URL.parse(redirect)
        const isSafe =
            url !== null &&
            (url.protocol === 'https:' ||
                (url.protocol === 'http:' &&
                    LOOPBACK_HOSTS.includes(url.hostname)) ||
                (url.protocol !== 'http:' &&
                    !SCRIPT_SCHEMES.includes(url.protocol)))
        if (!isSafe) {
            throw new InvalidClientMetadataError(
                `Redirect URI ${redirect} must use https, or http on localhost.`
            )
        }
    }
}

function attempt<T>(run: () => T): Promise<T> {
    return new Promise(resolve => {
        resolve(run())
    })
}
