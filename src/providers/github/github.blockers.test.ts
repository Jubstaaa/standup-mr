import { describe, expect, it } from 'bun:test'

import type { FetchLike, MergeRequest } from '../../standup.types'

import { REDIRECT, routedFetch } from '../base/routes.helpers'
import { GitHubProvider } from './github'

function pr(overrides: Partial<MergeRequest> = {}): MergeRequest {
    return {
        branch: 'ci/release',
        bucket: 'blocked',
        draft: false,
        iid: 6,
        mergeStatus: 'unstable',
        pipeline: 'failed',
        pipelineId: 99,
        pipelineMissing: false,
        project: 'acme/web',
        projectId: 1,
        provider: 'github',
        target: 'main',
        title: 'ci: release pipeline',
        unresolved: 0,
        updated: '2026-08-25',
        url: 'https://github.com/acme/web/pull/6',
        ...overrides,
    }
}

const ACTIONS_ROUTES = {
    '/actions/jobs/901/logs': REDIRECT,
    '/actions/runs': {
        workflow_runs: [
            { conclusion: 'success', id: 499, name: 'nightly' },
            { conclusion: 'failure', id: 500, name: 'release' },
        ],
    },
    '/actions/runs/500/jobs': {
        jobs: [
            { conclusion: 'success', id: 900, name: 'build' },
            { conclusion: 'failure', id: 901, name: 'quality' },
        ],
    },
    '/log': '2026-08-28T09:12:02.0000000Z npm ERR! code E404\n2026-08-28T09:12:04.0000000Z ##[error]Process completed with exit code 1.\n',
    '/pulls/6': {
        base: { ref: 'main', repo: { id: 1 } },
        draft: false,
        head: { ref: 'ci/release', sha: 'abc123' },
        html_url: 'u',
        number: 6,
        title: 'ci: release pipeline',
        updated_at: '2026-08-25T09:00:00Z',
    },
}

const TIMED_OUT_ROUTES = {
    '/actions/jobs/901/logs': REDIRECT,
    '/actions/runs': {
        workflow_runs: [{ conclusion: 'timed_out', id: 500, name: 'release' }],
    },
    '/actions/runs/500/jobs': {
        jobs: [{ conclusion: 'timed_out', id: 901, name: 'quality' }],
    },
    '/log': '2026-08-28T09:12:02.0000000Z ##[error]The operation was canceled after the job timed out.\n',
    '/pulls/6': ACTIONS_ROUTES['/pulls/6'],
}

describe('getBlockers', () => {
    it('ignores pull requests whose checks are not failed', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch(ACTIONS_ROUTES)
        )

        await expect(
            gh.getBlockers([pr({ pipeline: 'success' })])
        ).resolves.toEqual([])
    })

    it('walks run to job to log and reports the error lines', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch(ACTIONS_ROUTES)
        )

        const [blocker] = await gh.getBlockers([pr()])
        expect(blocker).toMatchObject({
            job: 'quality',
            mr: 6,
            project: 'acme/web',
            provider: 'github',
            stage: 'release',
            url: 'https://github.com/acme/web/pull/6',
        })
        expect(blocker!.errors).toEqual([
            'npm ERR! code E404',
            'Process completed with exit code 1.',
        ])
    })

    it('falls back to the check run summary when the failure is not an actions job', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch({
                '/actions/runs': { workflow_runs: [] },
                '/commits/abc123/check-runs': {
                    check_runs: [
                        {
                            app: { slug: 'circleci-checks' },
                            conclusion: 'failure',
                            id: 3,
                            name: 'circleci: build',
                            output: {
                                summary: 'error: bundle exec rspec failed',
                                text: 'fatal: 3 examples, 1 failure',
                            },
                            status: 'completed',
                        },
                    ],
                },
                '/pulls/6': ACTIONS_ROUTES['/pulls/6'],
            })
        )

        const [blocker] = await gh.getBlockers([pr()])
        expect(blocker).toMatchObject({
            job: 'circleci: build',
            stage: 'circleci-checks',
        })
        expect(blocker!.errors).toEqual([
            'error: bundle exec rspec failed',
            'fatal: 3 examples, 1 failure',
        ])
    })

    it('keeps the red pull request as undiagnosed when no failed job or usable summary is found', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch({
                '/actions/runs': { workflow_runs: [] },
                '/commits/abc123/check-runs': {
                    check_runs: [
                        {
                            app: { slug: 'github-actions' },
                            conclusion: 'failure',
                            id: 3,
                            name: 'lint',
                            output: { summary: null, text: null },
                            status: 'completed',
                        },
                    ],
                },
                '/pulls/6': ACTIONS_ROUTES['/pulls/6'],
            })
        )

        const [blocker] = await gh.getBlockers([pr()])
        expect(blocker).toMatchObject({ job: 'unknown', mr: 6 })
        expect(blocker!.errors[0]).toMatch(
            /diagnosis unavailable: no failed job found for commit abc123/
        )
    })

    it('keeps the red pull request as undiagnosed when the head sha cannot be read', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch({
                '/pulls/6': {
                    draft: false,
                    html_url: 'u',
                    number: 6,
                    title: 't',
                    updated_at: '2026-08-25T09:00:00Z',
                },
            })
        )

        const [blocker] = await gh.getBlockers([pr()])
        expect(blocker!.errors[0]).toMatch(/head commit .* could not be read/)
    })

    it('asks only for the latest attempt of each job', async () => {
        const urls: string[] = []
        const inner = routedFetch(ACTIONS_ROUTES)
        const gh = new GitHubProvider('github.com', 't', async (url, init) => {
            urls.push(url)
            return await inner(url, init)
        })

        await gh.getBlockers([pr()])

        expect(urls.find(url => url.includes('/runs/500/jobs'))).toContain(
            'filter=latest'
        )
    })

    it('names the job when its log cannot be downloaded', async () => {
        const gh = new GitHubProvider('github.com', 't', async (url, init) =>
            url.startsWith('https://blob.example.com')
                ? new Response('denied', { status: 403 })
                : await routedFetch(ACTIONS_ROUTES)(url, init)
        )

        const [blocker] = await gh.getBlockers([pr()])

        expect(blocker).toMatchObject({ job: 'quality' })
        expect(blocker!.errors).toEqual(['job log unavailable: HTTP 403'])
    })

    it('diagnoses several failed pull requests', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch(ACTIONS_ROUTES)
        )

        const blockers = await gh.getBlockers([
            pr(),
            pr({ iid: 6, project: 'acme/web' }),
        ])
        expect(blockers).toHaveLength(2)
    })

    it('reaches the actions log when the run and its job timed out rather than failed', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch(TIMED_OUT_ROUTES)
        )

        const [blocker] = await gh.getBlockers([pr()])
        expect(blocker).toMatchObject({ job: 'quality', stage: 'release' })
        expect(blocker!.errors).toEqual([
            'The operation was canceled after the job timed out.',
        ])
    })

    it('falls back to the check run summary when the actions log yields no error lines', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch({
                '/actions/jobs/901/logs': '',
                '/actions/runs': ACTIONS_ROUTES['/actions/runs'],
                '/actions/runs/500/jobs':
                    ACTIONS_ROUTES['/actions/runs/500/jobs'],
                '/commits/abc123/check-runs': {
                    check_runs: [
                        {
                            app: { slug: 'github-actions' },
                            conclusion: 'failure',
                            id: 4,
                            name: 'quality',
                            output: {
                                summary: 'error: real reason here',
                                text: null,
                            },
                            status: 'completed',
                        },
                    ],
                },
                '/pulls/6': ACTIONS_ROUTES['/pulls/6'],
            })
        )

        const [blocker] = await gh.getBlockers([pr()])
        expect(blocker).toMatchObject({
            job: 'quality',
            stage: 'github-actions',
        })
        expect(blocker!.errors).toEqual(['error: real reason here'])
    })

    it('still names the failed actions job when nothing diagnostic exists anywhere', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            routedFetch({
                '/actions/jobs/901/logs': '',
                '/actions/runs': ACTIONS_ROUTES['/actions/runs'],
                '/actions/runs/500/jobs':
                    ACTIONS_ROUTES['/actions/runs/500/jobs'],
                '/commits/abc123/check-runs': { check_runs: [] },
                '/pulls/6': ACTIONS_ROUTES['/pulls/6'],
            })
        )

        const [blocker] = await gh.getBlockers([pr()])
        expect(blocker).toMatchObject({
            errors: [],
            job: 'quality',
            stage: 'release',
        })
    })
})

describe('getBlockers when the diagnosis itself fails', () => {
    it('reports an undiagnosed blocker instead of losing the whole note', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            async () => new Response('', { status: 403 })
        )

        const [blocker] = await gh.getBlockers([pr()])
        expect(blocker).toMatchObject({
            job: 'unknown',
            mr: 6,
            project: 'acme/web',
            provider: 'github',
            stage: 'unknown',
        })
        expect(blocker!.errors[0]).toMatch(/diagnosis unavailable.*403/i)
    })

    it('keeps the diagnosis of the pull requests that did answer', async () => {
        const routes = routedFetch(ACTIONS_ROUTES)
        const mixed: FetchLike = async (url, init) => {
            if (url.includes('acme/api'))
                return new Response('', { status: 403 })
            return routes(url, init)
        }
        const gh = new GitHubProvider('github.com', 't', mixed)

        const blockers = await gh.getBlockers([
            pr(),
            pr({ iid: 9, project: 'acme/api' }),
        ])
        expect(blockers).toHaveLength(2)
        expect(blockers.find(b => b.mr === 6)!.job).toBe('quality')
        expect(blockers.find(b => b.mr === 9)!.errors[0]).toMatch(
            /diagnosis unavailable/i
        )
    })

    it('never degrades a 401, so a revoked token still fails loudly', async () => {
        const gh = new GitHubProvider(
            'github.com',
            't',
            async () => new Response('', { status: 401 })
        )

        await expect(gh.getBlockers([pr()])).rejects.toThrow(/token/i)
    })
})
