import { describe, expect, it } from 'bun:test'
import { Hono } from 'hono'

import { pageMessages, pageUrl, setupUrl } from './connect.urls'

async function messagesFor(query: Record<string, string>) {
    const app = new Hono().get('/', c => c.json(pageMessages(c)))
    const response = await app.request(
        `/?${new URLSearchParams(query).toString()}`
    )
    return (await response.json()) as { error?: string; notice?: string }
}

describe('pageUrl', () => {
    it('omits the query when there are no params', () => {
        expect(pageUrl('abc')).toBe('/connect/abc')
    })

    it('encodes the pending id and keeps only set params', () => {
        expect(pageUrl('a/b', { error: 'token-fields' })).toBe(
            '/connect/a%2Fb?error=token-fields'
        )
    })

    it('jumps to the self-hosted panel for a host and the schedule panel for a notice', () => {
        expect(
            pageUrl('x', { host: 'git.example.com', provider: 'gitlab' })
        ).toBe('/connect/x?host=git.example.com&provider=gitlab#self-hosted')
        expect(pageUrl('x', { notice: 'schedule-saved' })).toBe(
            '/connect/x?notice=schedule-saved#schedule'
        )
    })
})

describe('setupUrl', () => {
    it('points at each provider settings page', () => {
        expect(setupUrl('github', 'github.com')).toBe(
            'https://github.com/settings/applications/new'
        )
        expect(setupUrl('gitlab', 'gl.example')).toBe(
            'https://gl.example/-/user_settings/applications'
        )
    })
})

describe('pageMessages', () => {
    it('ignores prototype keys and unknown codes', async () => {
        expect(await messagesFor({ error: 'constructor' })).toEqual({})
        expect(await messagesFor({ notice: 'nope' })).toEqual({})
    })

    it('fills the host into an error message', async () => {
        const { error } = await messagesFor({
            error: 'instance-built-in',
            host: 'gitlab.com',
            provider: 'gitlab',
        })

        expect(error).toContain('gitlab.com')
        expect(error).not.toContain('{host}')
    })
})
