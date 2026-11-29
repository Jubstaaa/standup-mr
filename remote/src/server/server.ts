import type { Express } from 'express'

import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js'
import {
    getOAuthProtectedResourceMetadataUrl,
    mcpAuthRouter,
} from '@modelcontextprotocol/sdk/server/auth/router.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import helmet from 'helmet'
import { fileURLToPath } from 'node:url'

import type { FetchLike } from '../../../src/standup.types'
import type { TokenRefresher } from '../accounts/accounts'
import type { RemoteConfig } from '../config/config.types'
import type { HostCheck, Lookup } from '../ssrf/ssrf'
import type { Store } from '../store/store'
import type { Upstream } from '../upstream/upstream'

import { createTokenRefresher } from '../accounts/accounts'
import { createConnectRouter } from '../connect/connect'
import { renderLandingPage } from '../connect/connect-page'
import { errorMessage } from '../errors/errors'
import { StandupOAuthProvider } from '../oauth/oauth'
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
    ICON_CACHE,
    ICON_ROUTES,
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
    mcpUrl: URL
    provider: StandupOAuthProvider
    services: Services
    store: Store
}

export function createApp(
    config: RemoteConfig,
    store: Store,
    services: Services = createServices(config, store)
): Express {
    const app = express()
    const mcpUrl = new URL('/mcp', config.baseUrl)
    const provider = new StandupOAuthProvider(store, {
        mcpUrl,
        now: services.now,
        siteUrl: config.baseUrl,
    })

    mountIcons(app)
    app.use(
        helmet({
            contentSecurityPolicy: {
                directives: { formAction: null, frameAncestors: ["'none'"] },
            },
            crossOriginOpenerPolicy: false,
        })
    )
    mountPublicPages(app, store, mcpUrl)
    mountOAuth(app, config, provider, mcpUrl)
    app.use(
        '/connect',
        createConnectRouter({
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
    mountMcp(app, { mcpUrl, provider, services, store })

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

function mountIcons(app: Express): void {
    for (const [route, file] of Object.entries(ICON_ROUTES)) {
        app.get(route, (_req, res) => {
            res.sendFile(file, { maxAge: ICON_CACHE, root: ASSETS_DIR })
        })
    }
}

function mountMcp(
    app: Express,
    { mcpUrl, provider, services, store }: McpMount
): void {
    const { fetchImpl, freshAccessToken, now } = services
    const toolLimit = rateLimit({
        keyGenerator: req => {
            const connectionId = req.auth?.extra?.connectionId
            return typeof connectionId === 'string'
                ? connectionId
                : clientKey(req)
        },
        legacyHeaders: false,
        limit: MCP_CALLS_PER_MINUTE,
        standardHeaders: 'draft-8',
        windowMs: 60_000,
    })

    app.post(
        '/mcp',
        requireBearerAuth({
            resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(mcpUrl),
            verifier: provider,
        }),
        toolLimit,
        express.json({ limit: '256kb' }),
        async (req, res) => {
            const connectionId = req.auth?.extra?.connectionId
            if (typeof connectionId !== 'string') {
                res.status(401).json({ error: 'invalid_token' })
                return
            }
            const server = createRemoteServer({
                connectionId,
                fetchImpl,
                freshAccessToken,
                now,
                store,
            })
            const transport = new StreamableHTTPServerTransport({
                enableJsonResponse: true,
            })
            res.on('close', () => {
                void transport.close()
                void server.close()
            })
            await server.connect(transport)
            await transport.handleRequest(req, res, req.body)
        }
    )

    app.all('/mcp', (_req, res) => {
        res.status(405)
            .set('Allow', 'POST')
            .json({
                error: { code: -32000, message: 'Method not allowed.' },
                id: null,
                jsonrpc: '2.0',
            })
    })
}

function mountOAuth(
    app: Express,
    config: RemoteConfig,
    provider: StandupOAuthProvider,
    mcpUrl: URL
): void {
    const authLimit = { keyGenerator: clientKey }
    app.use(
        mcpAuthRouter({
            authorizationOptions: { rateLimit: authLimit },
            clientRegistrationOptions: { rateLimit: authLimit },
            issuerUrl: config.baseUrl,
            provider,
            resourceName: 'standup-mr',
            resourceServerUrl: mcpUrl,
            revocationOptions: { rateLimit: authLimit },
            serviceDocumentationUrl: new URL(
                'https://github.com/Jubstaaa/standup-mr'
            ),
            tokenOptions: { rateLimit: authLimit },
        })
    )
}

function mountPublicPages(app: Express, store: Store, mcpUrl: URL): void {
    app.get('/health', (_req, res) => {
        try {
            store.ping()
            res.json({ ok: true })
        } catch (cause) {
            console.error(`health check failed: ${errorMessage(cause)}`)
            res.status(503).json({ ok: false })
        }
    })

    app.get('/', (_req, res) => {
        res.send(renderLandingPage(mcpUrl.href))
    })

    app.get('/privacy', (_req, res) => {
        res.send(renderPrivacyPage())
    })

    app.get('/support', (_req, res) => {
        res.send(renderSupportPage())
    })
}
