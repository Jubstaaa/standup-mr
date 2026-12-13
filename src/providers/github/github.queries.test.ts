import type { FetchLike } from '#standup.types'

import { describe, expect, it } from 'vitest'

import { routedFetch } from '../base/routes.helpers'
import { GitHubProvider } from './github'

describe('getEvents', () => {
    it('reads the feed for the authenticated login and sorts ascending', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch({
                '/user': { id: 1, login: 'dev' },
                '/users/dev/events': [
                    {
                        created_at: '2026-08-27T11:00:00Z',
                        payload: {
                            action: 'opened',
                            pull_request: { title: 'feat: stories' },
                        },
                        repo: { name: 'acme/api' },
                        type: 'PullRequestEvent',
                    },
                    {
                        created_at: '2026-08-27T09:00:00Z',
                        payload: {
                            commits: [{ message: 'fix: a' }],
                            ref: 'refs/heads/main',
                            size: 3,
                        },
                        repo: { name: 'acme/web' },
                        type: 'PushEvent',
                    },
                ],
            })
        )

        const rows = await gh.getEvents(new Date(2026, 7, 21))

        expect(rows).toHaveLength(2)
        expect(rows[0]!.action).toBe('pushed to')
        expect(rows[1]!.action).toBe('opened')
    })

    it('drops events older than the lookback window', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch({
                '/user': { id: 1, login: 'dev' },
                '/users/dev/events': [
                    {
                        created_at: '2026-06-01T09:00:00Z',
                        payload: { ref: 'refs/heads/main', size: 1 },
                        repo: { name: 'acme/web' },
                        type: 'PushEvent',
                    },
                ],
            })
        )

        await expect(gh.getEvents(new Date(2026, 7, 21))).resolves.toEqual([])
    })

    it('warns on an empty feed instead of implying a quiet day', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch({
                '/user': { id: 1, login: 'dev' },
                '/users/dev/events': [],
            })
        )

        await gh.getEvents(new Date(2026, 7, 21))

        expect(gh.warnings().join('')).toMatch(/events feed/i)
    })

    it('reports the warning as data and leaves stderr alone', async () => {
        const written: string[] = []
        const original = process.stderr.write

        process.stderr.write = (chunk: unknown) => {
            written.push(String(chunk))

            return true
        }

        try {
            const gh = new GitHubProvider(
                'github.com',
                't',
                routedFetch({
                    '/user': { id: 1, login: 'dev' },
                    '/users/dev/events': [],
                })
            )

            await gh.getEvents(new Date(2026, 7, 21))
        } finally {
            process.stderr.write = original
        }

        expect(written).toEqual([])
    })

    it('stops at the documented event feed cap instead of asking for a page beyond it', async () => {
        const pages: string[] = []
        const full = Array.from({ length: 100 }, () => ({
            created_at: '2026-08-27T09:00:00Z',
            payload: { ref: 'refs/heads/main', size: 1 },
            repo: { name: 'acme/web' },
            type: 'PushEvent',
        }))

        const fetchImpl: FetchLike = async (url: string) => {
            if (new URL(url).pathname === '/user') {
                return new Response(JSON.stringify({ id: 1, login: 'dev' }), {
                    status: 200,
                })
            }

            pages.push(url)
            const next = new URL(url)

            next.searchParams.set('page', String(pages.length + 1))

            return Response.json(full, {
                headers: { link: `<${next.href}>; rel="next"` },
            })
        }

        const gh = new GitHubProvider('github.com', 't', fetchImpl)

        await gh.getEvents(new Date(2026, 7, 21))
        expect(pages).toHaveLength(3)
    })
})

const TODAY = new Date(2026, 7, 28)

describe('getMyMrs', () => {
    it('shapes a pull request into the contract', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch({
                '/commits/abc123/check-runs': {
                    check_runs: [
                        {
                            conclusion: 'success',
                            id: 7,
                            name: 'build',
                            status: 'completed',
                        },
                    ],
                    total_count: 1,
                },
                '/repos/acme/api/pulls/11': {
                    base: { ref: 'main', repo: { id: 909 } },
                    draft: false,
                    head: { ref: 'feat/stories', sha: 'abc123' },
                    html_url: 'https://github.com/acme/api/pull/11',
                    mergeable_state: 'blocked',
                    number: 11,
                    title: 'feat: add stories endpoint',
                    updated_at: '2026-08-27T09:00:00Z',
                },
                '/repos/acme/api/pulls/11/reviews': [
                    { state: 'CHANGES_REQUESTED', user: { login: 'teammate' } },
                ],
                '/user': { id: 1, login: 'dev' },
                'search/issues': {
                    items: [
                        {
                            html_url: 'https://github.com/acme/api/pull/11',
                            number: 11,
                            repository_url:
                                'https://api.github.com/repos/acme/api',
                            title: 'feat: add stories endpoint',
                            updated_at: '2026-08-27T09:00:00Z',
                        },
                    ],
                    total_count: 1,
                },
            })
        )

        const [row] = await gh.getMyMrs(TODAY)

        expect(row).toMatchObject({
            branch: 'feat/stories',
            bucket: 'blocked',
            iid: 11,
            mergeStatus: 'blocked',
            pipeline: 'success',
            project: 'acme/api',
            projectId: 909,
            provider: 'github',
            target: 'main',
            unresolved: 1,
        })
    })

    it('reports a pull request whose only failing check timed out as blocked, not ready', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch({
                '/commits/def456/check-runs': {
                    check_runs: [
                        {
                            conclusion: 'cancelled',
                            id: 8,
                            name: 'slow',
                            status: 'completed',
                        },
                    ],
                    total_count: 1,
                },
                '/repos/acme/api/pulls/12': {
                    base: { ref: 'main', repo: { id: 910 } },
                    draft: false,
                    head: { ref: 'feat/timeout', sha: 'def456' },
                    html_url: 'https://github.com/acme/api/pull/12',
                    mergeable_state: 'clean',
                    number: 12,
                    title: 'feat: add timeout job',
                    updated_at: '2026-08-27T09:00:00Z',
                },
                '/repos/acme/api/pulls/12/reviews': [],
                '/user': { id: 1, login: 'dev' },
                'search/issues': {
                    items: [
                        {
                            html_url: 'https://github.com/acme/api/pull/12',
                            number: 12,
                            repository_url:
                                'https://api.github.com/repos/acme/api',
                            title: 'feat: add timeout job',
                            updated_at: '2026-08-27T09:00:00Z',
                        },
                    ],
                    total_count: 1,
                },
            })
        )

        const [row] = await gh.getMyMrs(TODAY)

        expect(row).toMatchObject({
            bucket: 'blocked',
            pipeline: 'canceled',
        })
    })

    it('searches for open pull requests authored by the login', async () => {
        const urls: string[] = []

        const fetchImpl: FetchLike = async (url: string) => {
            urls.push(url)

            if (url.includes('/user')) {
                return new Response(JSON.stringify({ id: 1, login: 'dev' }), {
                    status: 200,
                })
            }

            return new Response(JSON.stringify({ items: [], total_count: 0 }), {
                status: 200,
            })
        }

        const gh = new GitHubProvider('github.com', 't', fetchImpl)

        await gh.getMyMrs(TODAY)
        const search = urls.find(url => url.includes('search/issues'))!

        expect(decodeURIComponent(search).replaceAll('+', ' ')).toContain(
            'is:pr is:open author:dev archived:false'
        )
    })

    it('marks a pull request with no checks as missing a pipeline when its repo has some', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch({
                '/commits/sha1/check-runs': {
                    check_runs: [
                        {
                            conclusion: 'success',
                            id: 1,
                            name: 'build',
                            status: 'completed',
                        },
                    ],
                },
                '/commits/sha2/check-runs': { check_runs: [] },
                '/repos/acme/web/pulls/1': {
                    base: { ref: 'main', repo: { id: 1 } },
                    draft: false,
                    head: { ref: 'a', sha: 'sha1' },
                    html_url: 'u1',
                    number: 1,
                    title: 'with ci',
                    updated_at: '2026-08-27T09:00:00Z',
                },
                '/repos/acme/web/pulls/1/reviews': [],
                '/repos/acme/web/pulls/2': {
                    base: { ref: 'main', repo: { id: 1 } },
                    draft: false,
                    head: { ref: 'b', sha: 'sha2' },
                    html_url: 'u2',
                    number: 2,
                    title: 'without ci',
                    updated_at: '2026-08-27T09:00:00Z',
                },
                '/repos/acme/web/pulls/2/reviews': [],
                '/user': { id: 1, login: 'dev' },
                'search/issues': {
                    items: [
                        {
                            html_url: 'u1',
                            number: 1,
                            repository_url:
                                'https://api.github.com/repos/acme/web',
                            title: 'with ci',
                            updated_at: '2026-08-27T09:00:00Z',
                        },
                        {
                            html_url: 'u2',
                            number: 2,
                            repository_url:
                                'https://api.github.com/repos/acme/web',
                            title: 'without ci',
                            updated_at: '2026-08-27T09:00:00Z',
                        },
                    ],
                    total_count: 1,
                },
            })
        )

        const rows = await gh.getMyMrs(TODAY)

        expect(rows.find(row => row.iid === 1)!.pipelineMissing).toBe(false)
        expect(rows.find(row => row.iid === 2)!.pipelineMissing).toBe(true)
    })

    it('drops a pull request whose detail fetch 404s, keeping the rest', async () => {
        const fetchImpl: FetchLike = async (url: string) => {
            if (url.includes('/user')) {
                return new Response(JSON.stringify({ id: 1, login: 'dev' }), {
                    status: 200,
                })
            }

            if (url.includes('search/issues')) {
                return new Response(
                    JSON.stringify({
                        items: [
                            {
                                html_url: 'u3',
                                number: 3,
                                repository_url:
                                    'https://api.github.com/repos/acme/web',
                                title: 'gone',
                                updated_at: '2026-08-27T09:00:00Z',
                            },
                            {
                                html_url: 'u4',
                                number: 4,
                                repository_url:
                                    'https://api.github.com/repos/acme/web',
                                title: 'still open',
                                updated_at: '2026-08-27T09:00:00Z',
                            },
                        ],
                        total_count: 1,
                    }),
                    { status: 200 }
                )
            }

            if (url.includes('/repos/acme/web/pulls/3/reviews')) {
                return new Response('[]', { status: 200 })
            }

            if (url.includes('/repos/acme/web/pulls/3')) {
                return new Response(null, { status: 404 })
            }

            if (url.includes('/repos/acme/web/pulls/4/reviews')) {
                return new Response('[]', { status: 200 })
            }

            if (url.includes('/repos/acme/web/pulls/4')) {
                return new Response(
                    JSON.stringify({
                        base: { ref: 'main', repo: { id: 1 } },
                        draft: false,
                        head: { ref: 'b', sha: 'sha4' },
                        html_url: 'u4',
                        number: 4,
                        title: 'still open',
                        updated_at: '2026-08-27T09:00:00Z',
                    }),
                    { status: 200 }
                )
            }

            if (url.includes('/commits/sha4/check-runs')) {
                return new Response(JSON.stringify({ check_runs: [] }), {
                    status: 200,
                })
            }

            return new Response('[]', { status: 200 })
        }

        const gh = new GitHubProvider('github.com', 't', fetchImpl)

        const rows = await gh.getMyMrs(TODAY)

        expect(rows).toHaveLength(1)
        expect(rows[0]!.iid).toBe(4)
    })
})

describe('getReviews', () => {
    const me = { id: 1, username: 'dev' }

    it('shapes a review request', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch({
                '/reviews': [{ state: 'APPROVED', user: { login: 'dev' } }],
                'search/issues': {
                    items: [
                        {
                            html_url: 'https://github.com/acme/web/pull/54',
                            number: 54,
                            repository_url:
                                'https://api.github.com/repos/acme/web',
                            title: 'feat: balance inquiry',
                            updated_at: '2026-08-28T08:00:00Z',
                            user: { login: 'teammate' },
                        },
                    ],
                    total_count: 1,
                },
            })
        )

        const [row] = await gh.getReviews(me, TODAY)

        expect(row).toMatchObject({
            approvedByMe: true,
            author: 'teammate',
            fresh: true,
            iid: 54,
            project: 'acme/web',
            provider: 'github',
        })
    })

    it('searches for pull requests that requested my review', async () => {
        const urls: string[] = []

        const fetchImpl: FetchLike = async (url: string) => {
            urls.push(url)

            return new Response(JSON.stringify({ items: [], total_count: 0 }), {
                status: 200,
            })
        }

        const gh = new GitHubProvider('github.com', 't', fetchImpl)

        await gh.getReviews(me, TODAY)
        const query = decodeURIComponent(urls[0]!).replaceAll('+', ' ')

        expect(query).toContain('is:pr is:open review-requested:dev')
    })

    it('marks a review older than a week as not fresh', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch({
                '/reviews': [],
                'search/issues': {
                    items: [
                        {
                            html_url: 'u',
                            number: 12,
                            repository_url:
                                'https://api.github.com/repos/acme/web',
                            title: 'chore: bump deps',
                            updated_at: '2026-08-01T08:00:00Z',
                            user: { login: 'teammate' },
                        },
                    ],
                    total_count: 1,
                },
            })
        )

        const [row] = await gh.getReviews(me, TODAY)

        expect(row).toMatchObject({ approvedByMe: false, fresh: false })
    })

    it('sorts the newest review request first', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch({
                '/reviews': [],
                'search/issues': {
                    items: [
                        {
                            html_url: 'u',
                            number: 1,
                            repository_url:
                                'https://api.github.com/repos/acme/web',
                            title: 'older',
                            updated_at: '2026-08-25T08:00:00Z',
                            user: { login: 'teammate' },
                        },
                        {
                            html_url: 'u',
                            number: 2,
                            repository_url:
                                'https://api.github.com/repos/acme/web',
                            title: 'newer',
                            updated_at: '2026-08-27T08:00:00Z',
                            user: { login: 'teammate' },
                        },
                    ],
                    total_count: 1,
                },
            })
        )

        const rows = await gh.getReviews(me, TODAY)

        expect(rows.map(row => row.iid)).toEqual([2, 1])
    })
})
