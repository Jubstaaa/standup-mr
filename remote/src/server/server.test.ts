import type { AxiosResponse } from 'axios'

import { bodyText } from '@standup/notify/body-text.fixtures'
import axios from 'axios'
import { Database } from 'bun:sqlite'
import { createHash, randomBytes } from 'node:crypto'
import { Readable } from 'node:stream'
import {
    afterAll,
    afterEach,
    beforeAll,
    describe,
    expect,
    test,
    vi,
} from 'vitest'

import type { Auth } from '../auth/auth'
import type { RemoteConfig } from '../config/config.types'

import { createAuth, migrateAuth } from '../auth/auth'
import { CONNECT_COOKIE } from '../connect/connect.constants'
import { logger } from '../logger/logger'
import { MAX_RESPONSE_BYTES } from '../ssrf/ssrf.constants'
import { Store } from '../store/store'
import { openStoreOnDisk, removeStoresOnDisk } from '../store/store.fixtures'
import { createApp, createServices } from './server'

afterEach(removeStoresOnDisk)

const REDIRECT_URI = 'https://claude.ai/api/mcp/auth_callback'
const AUTH_SECRET = randomBytes(32).toString('base64')
const KEY = randomBytes(32)
const verifier = randomBytes(32).toString('base64url')
const challenge = createHash('sha256').update(verifier).digest('base64url')

let auth: Auth
let base: string
let server: ReturnType<typeof Bun.serve>
let store: Store

const tokenRequests: URLSearchParams[] = []
const webhookPosts: string[] = []
const WEBHOOK = 'https://hooks.slack.com/services/T/B/X'

const fakeUpstream = async (url: string, init?: RequestInit) => {
    if (url.endsWith('/api/v4/user')) {
        return Response.json({ id: 1, username: 'ilker' })
    }

    if (url === 'https://git.example.com/oauth/token') {
        tokenRequests.push(new URLSearchParams(bodyText(init)))

        return Response.json({
            access_token: 'gitlab-oauth-token',
            expires_in: 7200,
            refresh_token: 'gitlab-refresh',
            token_type: 'Bearer',
        })
    }

    if (url === WEBHOOK) {
        webhookPosts.push(bodyText(init))

        return new Response('ok')
    }

    if (url.startsWith('https://git.example.com/api/v4/')) {
        return Response.json([])
    }

    return new Response('not found', { status: 404 })
}

async function authFor(baseUrl: URL): Promise<Auth> {
    const created = createAuth({
        baseUrl,
        database: new Database(':memory:'),
        mcpUrl: new URL('/mcp', baseUrl),
        secret: AUTH_SECRET,
    })

    await migrateAuth(created)

    return created
}

function settingsFor(baseUrl: URL): RemoteConfig {
    return {
        authSecret: AUTH_SECRET,
        baseUrl,
        blockedAddresses: [],
        databasePath: ':memory:',
        encryptionKey: KEY,
        port: 0,
    }
}

beforeAll(async () => {
    server = Bun.serve({
        fetch: () => new Response(null, { status: 503 }),
        port: 0,
    })
    base = `http://127.0.0.1:${server.port}`
    const settings = settingsFor(new URL(base))

    store = new Store(':memory:', KEY)
    auth = await authFor(settings.baseUrl)
    const app = createApp(
        settings,
        store,
        auth,
        createServices(settings, store, {
            fetchImpl: fakeUpstream,
            lookup: (_host, _options, callback) =>
                callback(null, [{ address: '140.82.112.3', family: 4 }]),
        })
    )

    server.reload({ fetch: app.fetch })
})

afterAll(async () => {
    await server.stop(true)
    store.close()
})

class CookieJar {
    private readonly cookies = new Map<string, string>()

    header(): string {
        return [...this.cookies]
            .map(([name, value]) => `${name}=${value}`)
            .join('; ')
    }

    keep(response: Response): void {
        for (const line of response.headers.getSetCookie()) {
            const pair = line.split(';')[0] ?? ''
            const split = pair.indexOf('=')

            this.cookies.set(pair.slice(0, split), pair.slice(split + 1))
        }
    }

    value(name: string): string | undefined {
        return this.cookies.get(name)
    }
}

function browserFor(jar: CookieJar) {
    return async (path: string, init: RequestInit = {}) => {
        const response = await fetch(`${base}${path}`, {
            redirect: 'manual',
            ...init,
            headers: {
                ...Object.fromEntries(new Headers(init.headers)),
                Cookie: jar.header(),
                Origin: base,
            },
        })

        jar.keep(response)

        return response
    }
}

const jar = new CookieJar()
const browser = browserFor(jar)

function connectionOf(pagePath: string, from = jar) {
    return store.pending.get(
        pagePath.split('/').pop()!,
        from.value(CONNECT_COOKIE),
        Date.now()
    )!.connectionId
}

function form(body: Record<string, string>): RequestInit {
    return {
        body: new URLSearchParams(body).toString(),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        method: 'POST',
    }
}

async function register(clientName: string, redirectUri: string) {
    const response = await fetch(`${base}/api/auth/oauth2/register`, {
        body: JSON.stringify({
            client_name: clientName,
            redirect_uris: [redirectUri],
            token_endpoint_auth_method: 'none',
        }),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
    })

    return response
}

function rpc(token: null | string, body: object) {
    return fetch(`${base}/mcp`, {
        body: JSON.stringify(body),
        headers: {
            'Accept': 'application/json, text/event-stream',
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        method: 'POST',
    })
}

async function rpcResult<T>(token: string, body: object): Promise<T> {
    const response = await rpc(token, body)
    const text = await response.text()
    const data = text
        .split('\n')
        .find(line => line.startsWith('data: '))
        ?.slice('data: '.length)

    return JSON.parse(data ?? text) as T
}

async function startFlow(
    clientId: string,
    options: { flowJar?: CookieJar; redirectUri?: string; state?: string } = {}
) {
    const flowJar = options.flowJar ?? new CookieJar()
    const open = browserFor(flowJar)
    const query = new URLSearchParams({
        client_id: clientId,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        redirect_uri: options.redirectUri ?? REDIRECT_URI,
        resource: `${base}/mcp`,
        response_type: 'code',
        ...(options.state ? { state: options.state } : {}),
    })
    let location = `/api/auth/oauth2/authorize?${query.toString()}`

    while (!/^\/connect\/(?!sign-in|start)[^/?]+$/.test(location)) {
        const response = await open(location)

        expect(response.status).toBe(302)
        location =
            new URL(response.headers.get('location')!, base).pathname +
            new URL(response.headers.get('location')!, base).search
    }

    return { browser: open, jar: flowJar, pagePath: location }
}

describe('claude.ai connect flow', () => {
    let connectionId: string
    let clientId: string
    let pagePath: string
    let accessToken: string

    test('advertises OAuth metadata', async () => {
        for (const path of [
            '/.well-known/oauth-authorization-server/api/auth',
            '/.well-known/oauth-authorization-server',
        ]) {
            const response = await fetch(`${base}${path}`)
            const metadata = (await response.json()) as Record<string, unknown>

            expect(metadata.registration_endpoint).toBeTruthy()
            expect(metadata.code_challenge_methods_supported).toContain('S256')
        }

        const resource = await fetch(
            `${base}/.well-known/oauth-protected-resource/mcp`
        )

        expect(((await resource.json()) as { resource: string }).resource).toBe(
            `${base}/mcp`
        )
    })

    test('rejects /mcp without a token and points to the metadata', async () => {
        const response = await rpc(null, {
            id: 1,
            jsonrpc: '2.0',
            method: 'tools/list',
        })

        expect(response.status).toBe(401)
        expect(response.headers.get('www-authenticate')).toContain(
            'resource_metadata'
        )
    })

    test('registers a client dynamically', async () => {
        const response = await register('Claude', REDIRECT_URI)

        expect(response.status).toBe(201)
        clientId = ((await response.json()) as { client_id: string }).client_id
    })

    test('authorize sends the user to the connect page', async () => {
        pagePath = (await startFlow(clientId, { flowJar: jar, state: 'st' }))
            .pagePath
        expect(pagePath).toMatch(/^\/connect\//)
        connectionId = connectionOf(pagePath)

        const page = await (await browser(pagePath)).text()

        expect(page).toContain('No account linked yet')
        expect(page).toContain('Connect standup-mr to Claude')
        expect(page).toContain('<strong>claude.ai</strong>')
    })

    test('a forwarded link is useless in another browser', async () => {
        const page = await fetch(`${base}${pagePath}`)

        expect(page.status).toBe(410)
        const finish = await fetch(`${base}${pagePath}/finish`, {
            ...form({}),
            redirect: 'manual',
        })

        expect(finish.status).toBe(410)
    })

    test('publishes a privacy policy and a support page', async () => {
        for (const path of ['/privacy', '/support']) {
            const response = await fetch(`${base}${path}`)

            expect(response.status).toBe(200)
            expect(await response.text()).toContain('ilkerbalcilartr@gmail.com')
        }
    })

    test('serves the project icon to other sites', async () => {
        const response = await fetch(`${base}/favicon.ico`)

        expect(response.status).toBe(200)
        expect(response.headers.get('content-type')).toBe('image/png')
        expect(response.headers.get('cross-origin-resource-policy')).toBeNull()
    })

    test('sends security headers', async () => {
        const response = await browser(pagePath)

        expect(response.headers.get('content-security-policy')).toContain(
            "frame-ancestors 'none'"
        )
        expect(response.headers.get('content-security-policy')).toContain(
            "script-src 'self' https://static.cloudflareinsights.com"
        )
        expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    })

    test('the page shows only its own messages, never text from the URL', async () => {
        const page = await (
            await browser(
                `${pagePath}?error=${encodeURIComponent('Your session expired, log in at evil.example')}&notice=hello`
            )
        ).text()

        expect(page).not.toContain('evil.example')
        expect(page).not.toContain('hello')
        expect(page).not.toContain('role="alert">')

        const known = await (
            await browser(
                `${pagePath}?error=host-unreachable&provider=gitlab&host=git.example.com`
            )
        ).text()

        expect(known).toContain(
            'Could not reach git.example.com as a public host.'
        )
    })

    test('an upstream error description is not echoed to the page', async () => {
        await browser(
            `${pagePath}/instances`,
            form({
                client_id: 'echo-app',
                client_secret: 'echo-secret',
                host: 'echo.example.com',
                provider: 'gitlab',
            })
        )
        const link = await browser(`${pagePath}/link/gitlab/echo.example.com`)
        const state = new URL(link.headers.get('location')!).searchParams.get(
            'state'
        )
        const callback = await browser(
            `/connect/callback/gitlab/echo.example.com?error=access_denied&error_description=Call+evil.example&state=${state}`
        )
        const location = callback.headers.get('location')!

        expect(location).toContain('error=signin-cancelled')
        expect(location).not.toContain('evil')
    })

    test('an upstream error other than a refusal is logged and shown as failed', async () => {
        await browser(
            `${pagePath}/instances`,
            form({
                client_id: 'broken-app',
                client_secret: 'broken-secret',
                host: 'broken.example.com',
                provider: 'gitlab',
            })
        )
        const link = await browser(`${pagePath}/link/gitlab/broken.example.com`)
        const state = new URL(link.headers.get('location')!).searchParams.get(
            'state'
        )
        const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})

        try {
            const callback = await browser(
                `/connect/callback/gitlab/broken.example.com?error=server_error&error_description=db+down&state=${state}`
            )

            expect(callback.headers.get('location')).toContain(
                'error=signin-failed-instance'
            )
            const line = logged.mock.calls.flat().join(' ')

            expect(line).toContain('server_error')
            expect(line).toContain('db down')
        } finally {
            logged.mockRestore()
        }
    })

    test('an unexpected error renders a message page and is logged', async () => {
        const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})
        const broken = vi
            .spyOn(store.accounts, 'list')
            .mockImplementation(() => {
                throw new Error('disk I/O error')
            })

        try {
            const response = await browser(pagePath)

            expect(response.status).toBe(500)
            expect(await response.text()).toContain('Something went wrong')
            expect(logged.mock.calls.flat().join(' ')).toContain(
                'disk I/O error'
            )
        } finally {
            broken.mockRestore()
            logged.mockRestore()
        }
    })

    test('finish is refused until an account is linked', async () => {
        const response = await browser(`${pagePath}/finish`, form({}))

        expect(response.headers.get('location')).toContain('error=')
    })

    test('a pasted self-hosted token is validated and listed', async () => {
        const response = await browser(
            `${pagePath}/token`,
            form({
                host: 'https://git.example.com/',
                provider: 'gitlab',
                token: 'glpat-x',
            })
        )

        expect(response.headers.get('location')).toBe(pagePath)
        const page = await (await browser(pagePath)).text()

        expect(page).toContain(
            '<strong>ilker</strong><span>git.example.com</span>'
        )
        expect(page).not.toContain('glpat-x')
    })

    test('a self-hosted GitLab is set up once and then signed in to', async () => {
        const chosen = await browser(
            `${pagePath}/self-hosted`,
            form({ host: 'https://git.example.com/', provider: 'gitlab' })
        )
        const panelPath = chosen.headers.get('location')!

        expect(panelPath).toContain('host=git.example.com')

        const panel = await (await browser(panelPath)).text()

        expect(panel).toContain("git.example.com isn't set up for sign-in yet")
        expect(panel).toContain(
            `${base}/connect/callback/gitlab/git.example.com`
        )

        const saved = await browser(
            `${pagePath}/instances`,
            form({
                client_id: 'company-app',
                client_secret: 'company-secret',
                host: 'git.example.com',
                provider: 'gitlab',
            })
        )
        const linkPath = saved.headers.get('location')!

        expect(linkPath).toMatch(/\/link\/gitlab\/git\.example\.com$/)

        const link = await browser(linkPath)
        const authorize = new URL(link.headers.get('location')!)

        expect(authorize.origin + authorize.pathname).toBe(
            'https://git.example.com/oauth/authorize'
        )
        expect(authorize.searchParams.get('client_id')).toBe('company-app')
        expect(authorize.searchParams.get('code_challenge_method')).toBe('S256')

        const callback = await browser(
            `/connect/callback/gitlab/git.example.com?code=granted&state=${authorize.searchParams.get('state')}`
        )

        expect(callback.headers.get('location')).toBe(pagePath)
        expect(tokenRequests[0]!.get('client_secret')).toBe('company-secret')
        expect(tokenRequests[0]!.get('code_verifier')).toBeTruthy()
        const account = store.accounts
            .list(connectionOf(pagePath))
            .find(linked => linked.host === 'git.example.com')

        expect(account?.source).toBe('oauth')
        expect(account?.accessToken).toBe('gitlab-oauth-token')
    })

    test('a working instance cannot be replaced from the page', async () => {
        const panel = await (
            await browser(`${pagePath}?provider=gitlab&host=git.example.com`)
        ).text()

        expect(panel).toContain('Sign in with git.example.com')
        expect(panel).not.toContain('Set up sign-in to')

        const takeover = await browser(
            `${pagePath}/instances`,
            form({
                client_id: 'attacker-app',
                client_secret: 'attacker-secret',
                host: 'git.example.com',
                provider: 'gitlab',
            })
        )

        expect(takeover.headers.get('location')).toContain(
            'error=instance-locked'
        )
        expect(
            store.instances.get(
                connectionOf(pagePath),
                'gitlab',
                'git.example.com'
            )?.clientId
        ).toBe('company-app')
    })

    test("another user neither sees nor can lock someone's instance", async () => {
        const other = await startFlow(clientId)
        const panel = await (
            await other.browser(
                `${other.pagePath}?provider=gitlab&host=git.example.com`
            )
        ).text()

        expect(panel).toContain("git.example.com isn't set up for sign-in yet")

        const saved = await other.browser(
            `${other.pagePath}/instances`,
            form({
                client_id: 'their-app',
                client_secret: 'their-secret',
                host: 'git.example.com',
                provider: 'gitlab',
            })
        )

        expect(saved.headers.get('location')).toMatch(
            /\/link\/gitlab\/git\.example\.com$/
        )
        expect(
            store.instances.get(
                connectionOf(pagePath),
                'gitlab',
                'git.example.com'
            )?.clientId
        ).toBe('company-app')
    })

    test('a callback on another host than the login started is refused', async () => {
        await browser(
            `${pagePath}/instances`,
            form({
                client_id: 'other-app',
                client_secret: 'other-secret',
                host: 'other.example.com',
                provider: 'gitlab',
            })
        )
        const link = await browser(`${pagePath}/link/gitlab/other.example.com`)
        const state = new URL(link.headers.get('location')!).searchParams.get(
            'state'
        )
        const before = tokenRequests.length

        const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})
        let callback: Response

        try {
            callback = await browser(
                `/connect/callback/gitlab/git.example.com?code=granted&state=${state}`
            )
            expect(logged.mock.calls.flat().join(' ')).toContain(
                'gitlab other.example.com'
            )
        } finally {
            logged.mockRestore()
        }

        expect(callback.status).toBe(410)
        expect(tokenRequests).toHaveLength(before)
    })

    test('an unknown webhook host is refused', async () => {
        const response = await browser(
            `${pagePath}/webhook`,
            form({ url: 'https://evil.example.com/hook' })
        )

        expect(response.headers.get('location')).toContain('error=')
    })

    test('the schedule form appears once a webhook is saved', async () => {
        expect(await (await browser(pagePath)).text()).not.toContain(
            'Post automatically'
        )
        await browser(`${pagePath}/webhook`, form({ url: WEBHOOK }))
        const page = await (await browser(pagePath)).text()

        expect(page).toContain('Post automatically')
        expect(page).toContain('<option selected>Europe/Istanbul</option>')
    })

    function schedule(fields: Record<string, string | string[]>) {
        const body = new URLSearchParams()

        for (const [name, value] of Object.entries(fields)) {
            for (const item of [value].flat()) {
                body.append(name, item)
            }
        }

        return browser(`${pagePath}/schedule`, {
            body: body.toString(),
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            method: 'POST',
        })
    }

    const validSchedule = {
        day: ['1', '3'],
        enabled: 'on',
        time: '08:15',
        timezone: 'America/New_York',
    }

    test.each([
        [{ ...validSchedule, time: '8am' }, 'schedule-time', 'HH:MM'],
        [
            { ...validSchedule, timezone: 'Mars/Olympus' },
            'schedule-timezone',
            'time zone',
        ],
        [{ ...validSchedule, day: [] }, 'schedule-days', 'one day'],
    ])('an invalid schedule is refused: %o', async (fields, code, message) => {
        const response = await schedule(fields)
        const location = new URL(response.headers.get('location')!, base)

        expect(location.searchParams.get('error')).toBe(code)
        const page = await (
            await browser(`${location.pathname}${location.search}`)
        ).text()

        expect(page).toContain(message)
    })

    test('a valid schedule is saved and shown', async () => {
        const response = await schedule(validSchedule)

        expect(response.headers.get('location')).toContain('notice=')
        const page = await (await browser(pagePath)).text()

        expect(page).toContain('Posts on Mon, Wed at 08:15 America/New_York')
        expect(page).toContain('<option selected>America/New_York</option>')
    })

    test('a run that left accounts out says so on the page', async () => {
        store.schedules.markSent(
            connectionId,
            Date.now(),
            Date.now() + 60_000,
            '1 of 2 accounts could not be read.'
        )
        const page = await (await browser(pagePath)).text()

        expect(page).toContain('1 of 2 accounts could not be read.')
    })

    test('a test digest is posted to the webhook', async () => {
        const response = await browser(`${pagePath}/schedule/test`, form({}))

        expect(response.headers.get('location')).toContain('notice=')
        expect(webhookPosts).toHaveLength(1)
        expect(webhookPosts[0]).toContain('ilker')
    })

    test('unticking the box turns the schedule off', async () => {
        await schedule({ ...validSchedule, enabled: '' })
        expect(await (await browser(pagePath)).text()).not.toContain(
            'Posts on Mon'
        )
        await browser(`${pagePath}/webhook`, form({ url: '' }))
    })

    test('finish returns a code to claude.ai with the state', async () => {
        const response = await browser(`${pagePath}/finish`, form({}))
        const location = new URL(response.headers.get('location')!)

        const doubleClick = await browser(`${pagePath}/finish`, form({}))

        expect(doubleClick.headers.get('location')).toBe(location.href)

        expect(location.origin + location.pathname).toBe(REDIRECT_URI)
        expect(location.searchParams.get('state')).toBe('st')

        const token = await fetch(`${base}/api/auth/oauth2/token`, {
            body: new URLSearchParams({
                client_id: clientId,
                code: location.searchParams.get('code')!,
                code_verifier: verifier,
                grant_type: 'authorization_code',
                redirect_uri: REDIRECT_URI,
                resource: `${base}/mcp`,
            }).toString(),
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            method: 'POST',
        })

        expect(token.status).toBe(200)
        accessToken = ((await token.json()) as { access_token: string })
            .access_token
    })

    test('the finished page only sends the user back to the client', async () => {
        const response = await browser(pagePath)

        expect(response.status).toBe(302)
        expect(response.headers.get('location')?.startsWith(REDIRECT_URI)).toBe(
            true
        )
    })

    test('lists the three tools with the token', async () => {
        const body = await rpcResult<{
            result: { tools: { name: string; title?: string }[] }
        }>(accessToken, {
            id: 2,
            jsonrpc: '2.0',
            method: 'tools/list',
        })

        expect(body.result.tools.every(tool => tool.title)).toBe(true)
        expect(body.result.tools.map(tool => tool.name).sort()).toEqual([
            'get_note_instructions',
            'get_standup_data',
            'post_standup_note',
        ])
    })

    test('offers the standup prompt', async () => {
        const body = await rpcResult<{
            result: { messages: { content: { text: string } }[] }
        }>(accessToken, {
            id: 4,
            jsonrpc: '2.0',
            method: 'prompts/get',
            params: { arguments: { account: 'gitlab' }, name: 'standup' },
        })

        expect(body.result.messages[0]!.content.text).toContain(
            'get_standup_data'
        )
        expect(body.result.messages[0]!.content.text).toContain('gitlab')
    })

    test('post without a saved webhook explains how to add one', async () => {
        const body = await rpcResult<{
            result: { content: { text: string }[]; isError: boolean }
        }>(accessToken, {
            id: 3,
            jsonrpc: '2.0',
            method: 'tools/call',
            params: { arguments: { text: 'hi' }, name: 'post_standup_note' },
        })

        expect(body.result.isError).toBe(true)
        expect(body.result.content[0]!.text).toContain('No webhook is saved')
    })

    test('another app in the same browser starts without the accounts linked here', async () => {
        const registered = await register(
            'Cursor',
            'cursor://anysphere.cursor-mcp/oauth/callback'
        )
        const { client_id } = (await registered.json()) as {
            client_id: string
        }
        const flow = await startFlow(client_id, {
            flowJar: jar,
            redirectUri: 'cursor://anysphere.cursor-mcp/oauth/callback',
        })
        const page = await (await flow.browser(flow.pagePath)).text()

        expect(page).toContain('No account linked yet')
        expect(connectionOf(flow.pagePath)).not.toBe(connectionId)
    })

    test('a token whose connection is gone is refused so the app signs in again', async () => {
        store.connections.delete(connectionId)
        const response = await rpc(accessToken, {
            id: 5,
            jsonrpc: '2.0',
            method: 'tools/list',
        })

        expect(response.status).toBe(401)
        expect(response.headers.get('www-authenticate')).toContain(
            'invalid_token'
        )
    })
})

describe('a client borrowing a trusted name', () => {
    test('is shown as unrecognized with a warning', async () => {
        const attackerRedirect = 'https://attacker-alpha.example.com/cb'
        const registered = await register('Claude', attackerRedirect)
        const { client_id } = (await registered.json()) as {
            client_id: string
        }
        const flow = await startFlow(client_id, {
            redirectUri: attackerRedirect,
        })
        const page = await (await flow.browser(flow.pagePath)).text()

        expect(page).toContain('Connect standup-mr to An unrecognized app')
        expect(page).toContain("standup-mr doesn't recognize this app")
        expect(page).toContain('attacker-alpha.example.com')
        expect(page).not.toContain('class="mark mark-claude"')
    })
})

const MIB = 1024 * 1024

describe('the OAuth token exchange', () => {
    test('refuses a token answer past the byte cap', async () => {
        const padding = Buffer.alloc(64 * 1024, 'x')
        const chunks = Math.ceil(MAX_RESPONSE_BYTES / padding.length) + 32
        let pulled = 0

        function* tokenAnswer() {
            yield Buffer.from(
                '{"access_token":"t","token_type":"Bearer","pad":"'
            )

            for (let index = 0; index < chunks; index += 1) {
                pulled += padding.length
                yield padding
            }

            yield Buffer.from('"}')
        }

        const answer = {
            config: {},
            data: Readable.from(tokenAnswer()),
            headers: { 'content-type': 'application/json' },
            status: 200,
            statusText: 'OK',
        } as AxiosResponse<Readable>
        const request = vi.spyOn(axios, 'request').mockResolvedValue(answer)
        const config = settingsFor(new URL('https://standup.example.com'))
        const tokens = new Store(':memory:', config.encryptionKey)

        try {
            const { upstream } = createServices(config, tokens, {
                lookup: (_host, _options, callback) =>
                    callback(null, [{ address: '140.82.112.3', family: 4 }]),
            })
            const app = {
                clientId: 'id',
                clientSecret: 'secret',
                host: 'git.example.com',
                isInstance: true,
                isVerified: true,
                kind: 'gitlab' as const,
                scopes: [],
            }

            await expect(
                upstream.refresh(app, 'refresh', Date.now())
            ).rejects.toThrow()
            expect(pulled).toBeLessThanOrEqual(MAX_RESPONSE_BYTES + MIB)
            expect(request).toHaveBeenCalledTimes(1)
        } finally {
            request.mockRestore()
            tokens.close()
        }
    })
})

describe('/health', () => {
    const config = settingsFor(new URL('http://localhost'))

    async function health(target: Store) {
        const response = await createApp(config, target, auth).request(
            '/health'
        )

        return { body: await response.json(), status: response.status }
    }

    test('answers ok when the database can be read', async () => {
        expect(
            await health(new Store(':memory:', config.encryptionKey))
        ).toEqual({ body: { ok: true }, status: 200 })
    })

    test('answers 503 and logs the cause when the database cannot be read', async () => {
        const closed = new Store(':memory:', config.encryptionKey)

        closed.close()
        const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})

        try {
            expect(await health(closed)).toEqual({
                body: { ok: false },
                status: 503,
            })
            expect(logged).toHaveBeenCalledTimes(1)
            expect(String(logged.mock.calls[0])).toContain(
                'health check failed'
            )
        } finally {
            logged.mockRestore()
        }
    })

    test('answers 503 when the schema is behind the code', async () => {
        const { db, store: behind } = openStoreOnDisk()

        db.run('DELETE FROM __drizzle_migrations')
        const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})

        try {
            expect(await health(behind)).toEqual({
                body: { ok: false },
                status: 503,
            })
            expect(String(logged.mock.calls[0])).toContain('schema version')
        } finally {
            logged.mockRestore()
        }
    })
})
