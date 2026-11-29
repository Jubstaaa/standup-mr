import type { Request } from 'express'

import { describe, expect, it } from 'bun:test'

import type { PendingAuthorization } from '../store/store.types'

import {
    pageMessages,
    pageUrl,
    redirectToClient,
    setupUrl,
} from './connect.urls'

function requestWith(query: Record<string, unknown>): Request {
    return { query } as unknown as Request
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

describe('redirectToClient', () => {
    it('adds the params and the stored state to the client redirect', () => {
        const pending = {
            redirectUri: 'https://client.example/cb?keep=1',
            state: 'st',
        } as PendingAuthorization

        expect(redirectToClient(pending, { code: 'c1' })).toBe(
            'https://client.example/cb?keep=1&code=c1&state=st'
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
    it('ignores prototype keys and unknown codes', () => {
        expect(pageMessages(requestWith({ error: 'constructor' }))).toEqual({})
        expect(pageMessages(requestWith({ notice: 'nope' }))).toEqual({})
    })

    it('fills the host into an error message', () => {
        const { error } = pageMessages(
            requestWith({
                error: 'instance-built-in',
                host: 'gitlab.com',
                provider: 'gitlab',
            })
        )

        expect(error).toContain('gitlab.com')
        expect(error).not.toContain('{host}')
    })
})
