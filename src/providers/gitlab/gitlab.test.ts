import type { FetchLike } from '#standup.types'

import { describe, expect, it, vi } from 'vitest'

import { GitLabProvider } from './gitlab'
import { PAGE_CAP } from './gitlab.constants'

const SINCE = new Date('2026-08-01T12:00:00Z')

function page(url: string, body: unknown, more: boolean): Response {
    const next = new URL(url)

    next.searchParams.set('page', '2')
    const headers: Record<string, string> = more
        ? { link: `<${next.href}>; rel="next"` }
        : {}

    return Response.json(body, { headers })
}

function recordingFetch(
    pages: unknown[],
    more = (_call: number) => false
): FetchLike & { calls: string[] } {
    const calls: string[] = []
    const impl = vi.fn(async (url: string, init?: RequestInit) => {
        calls.push(url)
        const headers = new Headers(init?.headers)

        expect(headers.get('authorization')).toBe('Bearer tok')
        expect(headers.get('private-token')).toBeNull()
        const body = pages[Math.min(calls.length - 1, pages.length - 1)]

        return page(url, body, more(calls.length))
    })

    return Object.assign(impl as unknown as FetchLike, { calls })
}

describe('GitLabProvider transport', () => {
    it('builds the API url and sends the token header', async () => {
        const fetchImpl = recordingFetch([{ id: 7, username: 'dev' }])
        const gl = new GitLabProvider('gitlab.example.com', 'tok', fetchImpl)

        await expect(gl.getIdentity()).resolves.toEqual({
            id: 7,
            username: 'dev',
        })
        expect(fetchImpl.calls[0]).toBe(
            'https://gitlab.example.com/api/v4/user'
        )
    })

    it('encodes query parameters', async () => {
        const fetchImpl = recordingFetch([[]])
        const gl = new GitLabProvider('gitlab.example.com', 'tok', fetchImpl)

        await gl.getEvents(SINCE)
        expect(fetchImpl.calls[0]).toContain('after=2026-08-01')
        expect(fetchImpl.calls[0]).toContain('per_page=100')
    })

    it('throws when the transport fails, instead of reporting an empty day', async () => {
        const boom: FetchLike = async () => {
            throw new Error('boom')
        }

        const gl = new GitLabProvider('gitlab.example.com', 'tok', boom)

        await expect(gl.getIdentity()).rejects.toThrow(
            /gitlab\.example\.com.*boom/
        )
    })

    it('reads a 404 as an absent resource', async () => {
        const notFound: FetchLike = async () =>
            Response.json({ message: '404 Not Found' }, { status: 404 })
        const gl = new GitLabProvider('gitlab.example.com', 'tok', notFound)

        await expect(gl.projectPath(12)).resolves.toBe('12')
    })

    it('throws from getText when the transport fails', async () => {
        const boom: FetchLike = async () => {
            throw new Error('boom')
        }

        const gl = new GitLabProvider('gitlab.example.com', 'tok', boom)

        await expect(gl.getText(1, 2)).rejects.toThrow(/boom/)
    })

    it('surfaces an invalid token instead of returning nothing', async () => {
        const denied: FetchLike = async () => new Response('', { status: 401 })
        const gl = new GitLabProvider('gitlab.example.com', 'tok', denied)

        await expect(gl.getIdentity()).rejects.toThrow(/token/i)
    })

    it('stops paging when the last page has no next link', async () => {
        const full = Array.from({ length: 100 }, () => ({
            action_name: 'pushed to',
            created_at: '2026-08-02T10:00:00Z',
        }))
        const fetchImpl = recordingFetch(
            [full, full.slice(0, 1)],
            call => call === 1
        )
        const gl = new GitLabProvider('gitlab.example.com', 'tok', fetchImpl)

        const rows = await gl.getEvents(SINCE)

        expect(rows).toHaveLength(101)
        expect(fetchImpl.calls).toHaveLength(2)
    })

    it('respects the page cap', async () => {
        const full = Array.from({ length: 100 }, () => ({
            action_name: 'pushed to',
            created_at: '2026-08-02T10:00:00Z',
        }))
        const fetchImpl = recordingFetch([full], () => true)
        const gl = new GitLabProvider('gitlab.example.com', 'tok', fetchImpl)

        const rows = await gl.getEvents(SINCE)

        expect(rows).toHaveLength(PAGE_CAP * 100)
        expect(fetchImpl.calls).toHaveLength(PAGE_CAP)
    })
})

describe('GitLabProvider transient failures', () => {
    it('retries a 503 and returns the payload from the attempt that lands', async () => {
        let calls = 0

        const flaky: FetchLike = async () => {
            calls += 1

            if (calls === 1) {
                return new Response('', { status: 503 })
            }

            return Response.json({ id: 7, username: 'dev' })
        }

        const gl = new GitLabProvider('gitlab.example.com', 'tok', flaky)

        await expect(gl.getIdentity()).resolves.toEqual({
            id: 7,
            username: 'dev',
        })
        expect(calls).toBe(2)
    })

    it('still throws once the host stays down, so a bad run is never silent', async () => {
        let calls = 0

        const down: FetchLike = async () => {
            calls += 1

            return new Response('', { status: 503 })
        }

        const gl = new GitLabProvider('gitlab.example.com', 'tok', down)

        await expect(gl.getIdentity()).rejects.toThrow(/503/)
        expect(calls).toBe(3)
    })

    it('does not retry a 401, so an invalid token fails on the first call', async () => {
        let calls = 0

        const rejected: FetchLike = async () => {
            calls += 1

            return new Response('', { status: 401 })
        }

        const gl = new GitLabProvider('gitlab.example.com', 'tok', rejected)

        await expect(gl.getIdentity()).rejects.toThrow(/token/i)
        expect(calls).toBe(1)
    })
})
