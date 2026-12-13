import { bodyText } from '@standup/notify/body-text.fixtures'
import { randomBytes } from 'node:crypto'
import { relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, test } from 'vitest'

import type { ToolContext } from './tools'

import { createTokenRefresher } from '../accounts/accounts'
import { Store } from '../store/store'
import { startConnection } from '../store/store.fixtures'
import { createRemoteServer, runRemotePost, runRemoteStandup } from './tools'
import { NO_WEBHOOK_MESSAGE } from './tools.constants'

let context: ToolContext
let posted: { body: string; url: string }[]

beforeEach(() => {
    const store = new Store(':memory:', randomBytes(32))
    const { connectionId } = startConnection(store)

    posted = []
    context = {
        connectionId,
        fetchImpl: async (url, init) => {
            posted.push({ body: bodyText(init), url })

            return new Response('ok')
        },
        freshAccessToken: createTokenRefresher(
            {
                refresh: () => Promise.reject(new Error('refresh failed')),
                resolve: () => undefined,
            },
            store.accounts
        ),
        now: () => 0,
        store,
    }
})

describe('get_standup_data', () => {
    test('fails with a reconnect hint when nothing is linked', async () => {
        const result = await runRemoteStandup({}, context)

        expect(result.isError).toBe(true)
        expect(result.content[0]!.text).toMatch(/No account is linked/)
    })

    test('reports a host the guarded fetch refuses', async () => {
        context.store.accounts.add({
            accessToken: 'glpat',
            connectionId: context.connectionId,
            expiresAt: null,
            host: 'git.example.com',
            provider: 'gitlab',
            refreshToken: null,
            source: 'pat',
            username: 'ilker',
        })

        context.fetchImpl = async () => {
            throw new Error('git.example.com points to a private address.')
        }

        const result = await runRemoteStandup({}, context)

        expect(result.isError).toBe(true)
        expect(result.content[0]!.text).toContain('private address')
    })
})

describe('post_standup_note', () => {
    test('explains how to add a webhook when none is saved', async () => {
        const result = await runRemotePost({ text: 'note' }, context)

        expect(result.isError).toBe(true)
        expect(result.content[0]!.text).toBe(NO_WEBHOOK_MESSAGE)
    })

    test('posts to the saved webhook', async () => {
        context.store.connections.setWebhook(context.connectionId, {
            kind: 'slack',
            url: 'https://hooks.slack.com/services/T/B/X',
        })
        const result = await runRemotePost(
            { text: 'Yesterday: shipped' },
            context
        )

        expect(result.isError).toBeUndefined()
        expect(posted[0]!.url).toBe('https://hooks.slack.com/services/T/B/X')
        expect(posted[0]!.body).toContain('shipped')
    })
})

test('registers the three tools', () => {
    expect(() => createRemoteServer(context)).not.toThrow()
})

test('the server module graph leaves out local credential discovery', async () => {
    const build = await Bun.build({
        entrypoints: [fileURLToPath(new URL('../index.ts', import.meta.url))],
        metafile: true,
        packages: 'external',
        target: 'bun',
        throw: true,
    })

    const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))
    const modules = Object.keys(build.metafile?.inputs ?? {}).map(path =>
        relative(repoRoot, resolve(path))
    )

    expect(modules).toContain('src/mcp-tools/mcp-tools.ts')
    expect(
        modules.filter(path =>
            /^(?:mcp\/|src\/config\/|src\/providers\/select)/.test(path)
        )
    ).toEqual([])
})
