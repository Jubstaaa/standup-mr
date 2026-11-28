import * as oauth from 'oauth4webapi'

import type { FetchLike, ProviderKind } from '../../../src/standup.types'
import type { RemoteConfig } from '../config/config.types'
import type { InstanceRepository } from '../store/instance-repository'
import type { Instance } from '../store/store.types'
import type { UpstreamTokens } from './upstream.types'

import {
    GITHUB_HOST,
    GITHUB_INSTANCE_SCOPES,
    GITLAB_HOST,
    GITLAB_SCOPES,
} from './upstream.constants'

export type Upstream = ReturnType<typeof createUpstream>

export interface UpstreamApp {
    clientId: string
    clientSecret: string
    host: string

    isInstance: boolean

    isVerified: boolean
    kind: ProviderKind
    scopes: string[]
}

export interface UpstreamDeps {
    baseUrl: URL
    config: RemoteConfig
    fetchImpl: FetchLike
    instances: InstanceRepository
}

export function appPath(kind: ProviderKind, host: string): string {
    const isBuiltIn =
        (kind === 'github' && host === GITHUB_HOST) ||
        (kind === 'gitlab' && host === GITLAB_HOST)
    return isBuiltIn ? kind : `${kind}/${host}`
}

export function authorizationServer(
    kind: ProviderKind,
    host: string
): oauth.AuthorizationServer {
    return kind === 'github'
        ? {
              authorization_endpoint: `https://${host}/login/oauth/authorize`,
              issuer: `https://${host}/login/oauth`,
              token_endpoint: `https://${host}/login/oauth/access_token`,
          }
        : {
              authorization_endpoint: `https://${host}/oauth/authorize`,
              issuer: `https://${host}`,
              token_endpoint: `https://${host}/oauth/token`,
          }
}

export function callbackUrl(
    baseUrl: URL,
    kind: ProviderKind,
    host: string
): string {
    return new URL(`/connect/callback/${appPath(kind, host)}`, baseUrl).href
}

export function createUpstream(deps: UpstreamDeps) {
    const builtIn = builtInApps(deps.config)
    const options = { [oauth.customFetch]: deps.fetchImpl }

    function server(app: UpstreamApp): oauth.AuthorizationServer {
        return authorizationServer(app.kind, app.host)
    }

    function client(app: UpstreamApp) {
        return {
            auth: oauth.ClientSecretPost(app.clientSecret),
            client: { client_id: app.clientId },
        }
    }

    return {
        async authorizationUrl(
            app: UpstreamApp,
            state: string,
            codeVerifier: string
        ): Promise<string> {
            const endpoint = server(app).authorization_endpoint
            if (!endpoint) {
                throw new Error('The upstream has no authorization endpoint.')
            }
            const url = new URL(endpoint)
            url.search = new URLSearchParams({
                client_id: app.clientId,
                code_challenge:
                    await oauth.calculatePKCECodeChallenge(codeVerifier),
                code_challenge_method: 'S256',
                redirect_uri: callbackUrl(deps.baseUrl, app.kind, app.host),
                response_type: 'code',
                state,
                ...(app.scopes.length ? { scope: app.scopes.join(' ') } : {}),
            }).toString()
            return url.href
        },

        builtIn,

        async exchangeCode(
            app: UpstreamApp,
            callback: URL,
            state: string,
            codeVerifier: string,
            now: number
        ): Promise<UpstreamTokens> {
            const as = server(app)
            const { auth, client: oauthClient } = client(app)
            const params = oauth.validateAuthResponse(
                as,
                oauthClient,
                callback,
                state
            )
            const response = await oauth.authorizationCodeGrantRequest(
                as,
                oauthClient,
                auth,
                params,
                callbackUrl(deps.baseUrl, app.kind, app.host),
                codeVerifier,
                options
            )
            return toUpstreamTokens(
                await oauth.processAuthorizationCodeResponse(
                    as,
                    oauthClient,
                    response
                ),
                now
            )
        },

        async refresh(
            app: UpstreamApp,
            refreshToken: string,
            now: number
        ): Promise<UpstreamTokens> {
            const as = server(app)
            const { auth, client: oauthClient } = client(app)
            const response = await oauth.refreshTokenGrantRequest(
                as,
                oauthClient,
                auth,
                refreshToken,
                options
            )
            return toUpstreamTokens(
                await oauth.processRefreshTokenResponse(
                    as,
                    oauthClient,
                    response
                ),
                now
            )
        },

        resolve(
            kind: ProviderKind,
            host: string,
            connectionId: string
        ): undefined | UpstreamApp {
            const configured = builtIn.find(
                app => app.kind === kind && app.host === host
            )
            if (configured) return configured
            const instance = deps.instances.get(connectionId, kind, host)
            return instance ? fromInstance(instance) : undefined
        },
    }
}

function builtInApps(config: RemoteConfig): UpstreamApp[] {
    const apps: UpstreamApp[] = []
    if (config.github) {
        apps.push({
            host: GITHUB_HOST,
            isInstance: false,
            isVerified: true,
            kind: 'github',
            scopes: [],
            ...config.github,
        })
    }
    if (config.gitlab) {
        apps.push({
            host: GITLAB_HOST,
            isInstance: false,
            isVerified: true,
            kind: 'gitlab',
            scopes: GITLAB_SCOPES,
            ...config.gitlab,
        })
    }
    return apps
}

function fromInstance(instance: Instance): UpstreamApp {
    return {
        clientId: instance.clientId,
        clientSecret: instance.clientSecret,
        host: instance.host,
        isInstance: true,
        isVerified: instance.verifiedAt !== null,
        kind: instance.kind,

        scopes:
            instance.kind === 'github' ? GITHUB_INSTANCE_SCOPES : GITLAB_SCOPES,
    }
}

function toUpstreamTokens(
    response: oauth.TokenEndpointResponse,
    now: number
): UpstreamTokens {
    return {
        accessToken: response.access_token,
        expiresAt: response.expires_in
            ? now + response.expires_in * 1000
            : null,
        refreshToken: response.refresh_token ?? null,
    }
}
