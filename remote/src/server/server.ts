import type { FetchLike } from '@standup/remote-api'

import { requireMcpAuth } from '@better-auth/mcp'
import { oauthProviderAuthServerMetadata } from '@better-auth/oauth-provider'
import { glitchtipOptions } from '@jubstaa/glitchtip'
import {
    bearerAuthChallengeResponse,
    createMcpHandler,
    getOAuthProtectedResourceMetadataUrl,
    OAuthError,
    OAuthErrorCode,
} from '@modelcontextprotocol/server'
import { sentry } from '@sentry/hono/bun'
import { Hono } from 'hono'
import { rateLimiter } from 'hono-rate-limiter'
import { bodyLimit } from 'hono/body-limit'
import { secureHeaders } from 'hono/secure-headers'
import { fileURLToPath } from 'node:url'

import type { TokenRefresher } from '../accounts/accounts'
import type { Auth } from '../auth/auth'
import type { RemoteConfig } from '../config/config.types'
import type { HostCheck, Lookup } from '../ssrf/ssrf'
import type { Store } from '../store/store'
import type { Upstream } from '../upstream/upstream'

import { createTokenRefresher } from '../accounts/accounts'
import { connectionIdFor } from '../auth/auth'
import { AUTH_BASE_PATH } from '../auth/auth.constants'
import { createConnectRouter } from '../connect/connect'
import { renderLandingPage } from '../connect/connect-page'
import { errorMessage } from '../errors/errors'
import { logger } from '../logger/logger'
import { renderPrivacyPage, renderSupportPage } from '../pages/pages'
import { clientKey } from '../rate-limit/rate-limit'
import {
    blockedSet,
    createGuardedFetch,
    createGuardedLookup,
    createHostCheck,
} from '../ssrf/ssrf'
import { MAX_RESPONSE_BYTES } from '../ssrf/ssrf.constants'
import { createRemoteServer } from '../tools/tools'
import { createUpstream } from '../upstream/upstream'
import {
    ICON_CACHE_SECONDS,
    ICON_ROUTES,
    MCP_BODY_LIMIT_BYTES,
    MCP_CALLS_PER_MINUTE,
} from './server.constants'

const ASSETS_DIR = fileURLToPath(new URL('../../../assets/', import.meta.url))

export interface AppOptions {
    fetchImpl?: FetchLike
    lookup?: Lookup
    now?: () => number
}

export interface Services {
    fetchImpl: FetchLike
    freshAccessToken: TokenRefresher
    hostCheck: HostCheck
    now: () => number
    upstream: Upstream
}

interface McpMount {
    auth: Auth
    mcpUrl: URL
    services: Services
    store: Store
}

export function createApp(
    config: RemoteConfig,
    store: Store,
    auth: Auth,
    services: Services = createServices(config, store)
): Hono {
    const app = new Hono()
    const mcpUrl = new URL('/mcp', config.baseUrl)

    app.use(sentry(app, { ...glitchtipOptions, dsn: config.glitchtipDsn }))
    mountIcons(app)
    app.use(
        secureHeaders({
            contentSecurityPolicy: {
                connectSrc: ["'self'", 'https://cloudflareinsights.com'],
                defaultSrc: ["'self'"],
                frameAncestors: ["'none'"],
                imgSrc: ["'self'", 'data:'],
                scriptSrc: ["'self'", 'https://static.cloudflareinsights.com'],
                styleSrc: ["'self'", "'unsafe-inline'"],
            },
            crossOriginOpenerPolicy: false,
        })
    )
    mountPublicPages(app, store, mcpUrl)
    app.on(['GET', 'POST'], `${AUTH_BASE_PATH}/*`, c => auth.handler(c.req.raw))
    const serverMetadata = oauthProviderAuthServerMetadata(auth)
    app.get('/.well-known/oauth-authorization-server', c =>
        serverMetadata(c.req.raw)
    )
    app.get('/.well-known/*', c => auth.handler(c.req.raw))
    app.route(
        '/connect',
        createConnectRouter({
            auth,
            baseUrl: config.baseUrl,
            fetchImpl: services.fetchImpl,
            freshAccessToken: services.freshAccessToken,
            githubAppSlug: config.githubAppSlug,
            hostCheck: services.hostCheck,
            now: services.now,
            store,
            upstream: services.upstream,
        })
    )
    mountMcp(app, { auth, mcpUrl, services, store })

    return app
}

export function createServices(
    config: RemoteConfig,
    store: Store,
    options: AppOptions = {}
): Services {
    const blocked = blockedSet(config.blockedAddresses)
    const lookup = createGuardedLookup(blocked, options.lookup)
    const fetchImpl = options.fetchImpl ?? createGuardedFetch(lookup, blocked)

    const upstream = createUpstream({
        baseUrl: config.baseUrl,
        config,
        fetchImpl:
            options.fetchImpl ??
            createGuardedFetch(lookup, blocked, {
                maxResponseBytes: MAX_RESPONSE_BYTES,
            }),
        instances: store.instances,
    })
    return {
        fetchImpl,
        freshAccessToken: createTokenRefresher(upstream, store.accounts),
        hostCheck: createHostCheck(lookup),
        now: options.now ?? Date.now,
        upstream,
    }
}

function mountIcons(app: Hono): void {
    for (const [route, file] of Object.entries(ICON_ROUTES)) {
        app.get(
            route,
            () =>
                new Response(Bun.file(`${ASSETS_DIR}${file}`), {
                    headers: {
                        'Cache-Control': `public, max-age=${ICON_CACHE_SECONDS}`,
                    },
                })
        )
    }
}

function mountMcp(app: Hono, { auth, mcpUrl, services, store }: McpMount) {
    const { fetchImpl, freshAccessToken, now } = services
    const mcp = createMcpHandler(
        ctx => {
            const connectionId = ctx.authInfo?.extra?.connectionId
            if (typeof connectionId !== 'string') {
                throw new TypeError(
                    'The MCP request reached the server without a connection.'
                )
            }
            return createRemoteServer({
                connectionId,
                fetchImpl,
                freshAccessToken,
                now,
                store,
            })
        },
        {
            onerror: error => {
                logger.error(`MCP request failed: ${errorMessage(error)}`)
            },
        }
    )
    const serve = requireMcpAuth(
        auth,
        (request, claims) => {
            const connectionId = connectionIdFor(
                claims.sub ?? '',
                typeof claims.azp === 'string' ? claims.azp : ''
            )
            if (!store.connections.isActive(connectionId)) {
                return bearerAuthChallengeResponse(
                    new OAuthError(
                        OAuthErrorCode.InvalidToken,
                        'The connection behind this token no longer exists.'
                    ),
                    {
                        resourceMetadataUrl:
                            getOAuthProtectedResourceMetadataUrl(mcpUrl),
                    }
                )
            }
            store.connections.touch(connectionId, now())
            return mcp.fetch(request, {
                authInfo: {
                    clientId: typeof claims.azp === 'string' ? claims.azp : '',
                    extra: { connectionId },
                    scopes: [],
                    token: '',
                },
            })
        },
        { resource: mcpUrl.href }
    )

    app.post(
        '/mcp',
        rateLimiter({
            keyGenerator: clientKey,
            limit: MCP_CALLS_PER_MINUTE,
            standardHeaders: 'draft-7',
            windowMs: 60_000,
        }),
        bodyLimit({ maxSize: MCP_BODY_LIMIT_BYTES }),
        c => serve(c.req.raw)
    )
    app.all('/mcp', c =>
        c.json(
            {
                error: { code: -32000, message: 'Method not allowed.' },
                id: null,
                jsonrpc: '2.0',
            },
            405,
            { Allow: 'POST' }
        )
    )
}

function mountPublicPages(app: Hono, store: Store, mcpUrl: URL): void {
    app.get('/health', c => {
        try {
            store.ping()
            return c.json({ ok: true })
        } catch (cause) {
            logger.error(`health check failed: ${errorMessage(cause)}`)
            return c.json({ ok: false }, 503)
        }
    })
    app.get('/', c => c.html(renderLandingPage(mcpUrl.href)))
    app.get('/privacy', c => c.html(renderPrivacyPage()))
    app.get('/support', c => c.html(renderSupportPage()))
}
