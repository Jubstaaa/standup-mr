import type { FetchLike, ProviderKind } from '@standup/remote-api'

import * as oauth from 'oauth4webapi'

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

interface CodeExchange {
    callback: URL
    codeVerifier: string
    now: number
    state: string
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

    return {
        authorizationUrl: (
            app: UpstreamApp,
            state: string,
            codeVerifier: string
        ) => authorizationUrl(deps, app, state, codeVerifier),

        builtIn,

        exchangeCode: (
            app: UpstreamApp,
            callback: URL,
            state: string,
            codeVerifier: string,
            now: number
        ) => exchangeCode(deps, app, { callback, codeVerifier, now, state }),

        refresh: (app: UpstreamApp, refreshToken: string, now: number) =>
            refresh(deps, app, refreshToken, now),

        resolve(
            kind: ProviderKind,
            host: string,
            connectionId: string
        ): undefined | UpstreamApp {
            const configured = builtIn.find(
                app => app.kind === kind && app.host === host
            )

            if (configured) {
                return configured
            }

            const instance = deps.instances.get(connectionId, kind, host)

            return instance ? fromInstance(instance) : undefined
        },
    }
}

async function authorizationUrl(
    deps: UpstreamDeps,
    app: UpstreamApp,
    state: string,
    codeVerifier: string
): Promise<string> {
    const endpoint = authorizationServer(
        app.kind,
        app.host
    ).authorization_endpoint

    if (!endpoint) {
        throw new Error('The upstream has no authorization endpoint.')
    }

    const url = new URL(endpoint)

    url.search = new URLSearchParams({
        client_id: app.clientId,
        code_challenge: await oauth.calculatePKCECodeChallenge(codeVerifier),
        code_challenge_method: 'S256',
        redirect_uri: callbackUrl(deps.baseUrl, app.kind, app.host),
        response_type: 'code',
        state,
        ...(app.scopes.length ? { scope: app.scopes.join(' ') } : {}),
    }).toString()

    return url.href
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

function clientOf(app: UpstreamApp) {
    return {
        auth: oauth.ClientSecretPost(app.clientSecret),
        client: { client_id: app.clientId },
    }
}

function customFetch(deps: UpstreamDeps) {
    return { [oauth.customFetch]: deps.fetchImpl }
}

async function exchangeCode(
    deps: UpstreamDeps,
    app: UpstreamApp,
    { callback, codeVerifier, now, state }: CodeExchange
): Promise<UpstreamTokens> {
    const as = authorizationServer(app.kind, app.host)
    const { auth, client } = clientOf(app)
    const params = oauth.validateAuthResponse(as, client, callback, state)
    const response = await oauth.authorizationCodeGrantRequest(
        as,
        client,
        auth,
        params,
        callbackUrl(deps.baseUrl, app.kind, app.host),
        codeVerifier,
        customFetch(deps)
    )

    return toUpstreamTokens(
        await oauth.processAuthorizationCodeResponse(as, client, response),
        now
    )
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

async function refresh(
    deps: UpstreamDeps,
    app: UpstreamApp,
    refreshToken: string,
    now: number
): Promise<UpstreamTokens> {
    const as = authorizationServer(app.kind, app.host)
    const { auth, client } = clientOf(app)
    const response = await oauth.refreshTokenGrantRequest(
        as,
        client,
        auth,
        refreshToken,
        customFetch(deps)
    )

    return toUpstreamTokens(
        await oauth.processRefreshTokenResponse(as, client, response),
        now
    )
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
