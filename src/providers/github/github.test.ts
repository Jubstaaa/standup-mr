import type { FetchLike } from '#standup.types'

import { describe, expect, it, vi } from 'vitest'

import { GitHubProvider } from './github'

function recordingFetch(pages: unknown[]): FetchLike & { calls: string[] } {
    const calls: string[] = []
    const impl = vi.fn(async (url: string, init?: RequestInit) => {
        calls.push(url)
        const headers = new Headers(init?.headers)

        expect(headers.get('authorization')).toMatch(/^(bearer|token) tok$/i)
        expect(headers.get('accept')).toBe('application/vnd.github+json')
        expect(headers.get('x-github-api-version')).toBe('2022-11-28')

        return Response.json(
            pages[Math.min(calls.length - 1, pages.length - 1)]
        )
    })

    return Object.assign(impl as unknown as FetchLike, { calls })
}

describe('GitHubProvider transport', () => {
    it('uses api.github.com for the public host', async () => {
        const fetchImpl = recordingFetch([{ id: 7, login: 'dev' }])
        const gh = new GitHubProvider('github.com', 'tok', fetchImpl)

        await gh.getIdentity()
        expect(fetchImpl.calls[0]).toBe('https://api.github.com/user')
    })

    it('uses the /api/v3 prefix for github enterprise', async () => {
        const fetchImpl = recordingFetch([{ id: 7, login: 'dev' }])
        const gh = new GitHubProvider('git.acme.com', 'tok', fetchImpl)

        await gh.getIdentity()
        expect(fetchImpl.calls[0]).toBe('https://git.acme.com/api/v3/user')
    })

    it('throws on an invalid token instead of reporting an empty day', async () => {
        const denied: FetchLike = async () => Response.json({}, { status: 401 })
        const gh = new GitHubProvider('github.com', 'tok', denied)

        await expect(gh.getIdentity()).rejects.toThrow(/token/i)
    })

    it('throws when the search rate limit is exhausted', async () => {
        const limited: FetchLike = async url =>
            new URL(url).pathname === '/user'
                ? Response.json({ id: 7, login: 'dev' })
                : Response.json(
                      {},
                      {
                          headers: { 'x-ratelimit-remaining': '0' },
                          status: 403,
                      }
                  )
        const gh = new GitHubProvider('github.com', 'tok', limited)

        await expect(gh.getMyMrs(new Date(2026, 7, 28))).rejects.toThrow(
            /rate limit/i
        )
    })

    it('encodes the search query', async () => {
        const fetchImpl = recordingFetch([
            { id: 7, login: 'dev' },
            { items: [], total_count: 0 },
        ])
        const gh = new GitHubProvider('github.com', 'tok', fetchImpl)

        await gh.getMyMrs(new Date(2026, 7, 28))
        expect(new URL(fetchImpl.calls[1]!).searchParams.get('q')).toBe(
            'is:pr is:open author:dev archived:false'
        )
    })

    it('follows the log redirect without sending the token', async () => {
        const calls: {
            auth: null | string
            redirect: RequestInit['redirect']
            url: string
        }[] = []

        const fetchImpl: FetchLike = async (url, init) => {
            calls.push({
                auth: new Headers(init?.headers).get('authorization'),
                redirect: init?.redirect,
                url,
            })

            if (url.includes('/logs')) {
                return new Response(null, {
                    headers: {
                        location: 'https://blob.example.com/log?sig=abc',
                    },
                    status: 302,
                })
            }

            return new Response(
                '2026-08-28T09:00:00.0000000Z npm ERR! code E404\n'
            )
        }

        const gh = new GitHubProvider('github.com', 'tok', fetchImpl)

        const log = await gh.getLogText('acme/web', 9)

        expect(log).toContain('npm ERR!')
        expect(calls[0]!.url).toBe(
            'https://api.github.com/repos/acme/web/actions/jobs/9/logs'
        )
        expect(calls[0]!.auth).toMatch(/tok$/)
        expect(calls[0]!.redirect).toBe('manual')
        expect(calls[1]!.url).toBe('https://blob.example.com/log?sig=abc')
        expect(calls[1]!.auth).toBeNull()
        expect(calls[1]!.redirect).toBeUndefined()
    })

    it('reads a log served inline', async () => {
        const gh = new GitHubProvider(
            'github.com',
            'tok',
            async () => new Response('npm ERR! code E404\n')
        )

        await expect(gh.getLogText('acme/web', 9)).resolves.toContain(
            'npm ERR!'
        )
    })

    it('returns an empty log when the job has none', async () => {
        const missing: FetchLike = async () =>
            new Response(null, { status: 404 })
        const gh = new GitHubProvider('github.com', 'tok', missing)

        await expect(gh.getLogText('acme/web', 9)).resolves.toBe('')
    })
})

describe('getIdentity', () => {
    it('maps login onto username', async () => {
        const gh = new GitHubProvider(
            'github.com',
            'tok',
            recordingFetch([{ id: 285, login: 'dev', name: 'Dev' }])
        )

        await expect(gh.getIdentity()).resolves.toEqual({
            id: 285,
            username: 'dev',
        })
    })

    it('reads /user only once', async () => {
        const fetchImpl = recordingFetch([{ id: 285, login: 'dev' }])
        const gh = new GitHubProvider('github.com', 'tok', fetchImpl)

        await gh.getIdentity()
        await gh.getIdentity()
        expect(fetchImpl.calls).toHaveLength(1)
    })

    it('throws a descriptive error when the api is unreachable', async () => {
        const gh = new GitHubProvider('git.acme.com', 'tok', async () => {
            throw new Error('offline')
        })

        await expect(gh.getIdentity()).rejects.toThrow(/git\.acme\.com/)
    })
})

describe('GitHubProvider transient failures', () => {
    it('retries a 503 and returns the payload from the attempt that lands', async () => {
        let calls = 0

        const flaky: FetchLike = async () => {
            calls += 1

            if (calls === 1) {
                return new Response('', { status: 503 })
            }

            return Response.json({ id: 7, login: 'dev' })
        }

        const gh = new GitHubProvider('github.com', 'tok', flaky)

        await expect(gh.getIdentity()).resolves.toEqual({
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

        const gh = new GitHubProvider('github.com', 'tok', down)

        await expect(gh.getIdentity()).rejects.toThrow(/503/)
        expect(calls).toBe(3)
    })

    it('does not retry a 401, so an invalid token fails on the first call', async () => {
        let calls = 0

        const rejected: FetchLike = async () => {
            calls += 1

            return new Response('', { status: 401 })
        }

        const gh = new GitHubProvider('github.com', 'tok', rejected)

        await expect(gh.getIdentity()).rejects.toThrow(/token/i)
        expect(calls).toBe(1)
    })
})
