import { describe, expect, it } from 'vitest'

import { routedFetch } from '../base/routes.helpers'
import { GitLabProvider } from './gitlab'

const TODAY = new Date(2026, 7, 28)

describe('getIdentity', () => {
    it('returns id and username', async () => {
        const gl = new GitLabProvider(
            'h',
            't',
            routedFetch({ '/user': { id: 285, name: 'Dev', username: 'dev' } })
        )

        await expect(gl.getIdentity()).resolves.toEqual({
            id: 285,
            username: 'dev',
        })
    })

    it('throws a descriptive error when the api is unreachable', async () => {
        const gl = new GitLabProvider('gitlab.example.com', 't', async () => {
            throw new Error('offline')
        })

        await expect(gl.getIdentity()).rejects.toThrow(/gitlab\.example\.com/)
    })
})

describe('getEvents', () => {
    it('shapes rows and resolves project paths', async () => {
        const gl = new GitLabProvider(
            'h',
            't',
            routedFetch({
                '/events': [
                    {
                        action_name: 'pushed to',
                        created_at: '2026-08-27T10:57:00.000Z',
                        project_id: 12,
                        push_data: {
                            commit_count: 2,
                            commit_title: 'fix(filter): send both dates',
                            ref: 'fix/date-range',
                        },
                        target_title: 'Web',
                        target_type: 'Project',
                    },
                ],
                '/projects/12': { path_with_namespace: 'acme/web' },
            })
        )

        const rows = await gl.getEvents(new Date('2026-08-20T00:00:00Z'))

        expect(rows).toHaveLength(1)
        expect(rows[0]).toMatchObject({
            at: '2026-08-27T10:57',
            branch: 'fix/date-range',
            commits: 2,
            project: 'acme/web',
        })
    })

    it('tolerates events with no push data', async () => {
        const gl = new GitLabProvider(
            'h',
            't',
            routedFetch({
                '/events': [
                    {
                        action_name: 'opened',
                        created_at: '2026-08-27T11:02:00.000+03:00',
                        project_id: 12,
                        target_title: 'fix: skip empty chip row',
                        target_type: 'MergeRequest',
                    },
                ],
                '/projects/12': { path_with_namespace: 'acme/web' },
            })
        )

        const [row] = await gl.getEvents(new Date('2026-08-20T00:00:00Z'))

        expect(row).toMatchObject({
            branch: '',
            commits: 0,
            title: 'fix: skip empty chip row',
        })
    })
})

describe('getMyMrs', () => {
    it('assigns buckets and flags a missing pipeline', async () => {
        const gl = new GitLabProvider(
            'h',
            't',
            routedFetch({
                'discussions': [],
                'merge_requests/6': {
                    head_pipeline: { id: 99, status: 'failed' },
                },
                'merge_requests/7': { head_pipeline: null },
                'scope=created_by_me': [
                    {
                        detailed_merge_status: 'mergeable',
                        draft: false,
                        iid: 7,
                        project_id: 1,
                        references: { full: 'acme/web!7' },
                        source_branch: 'refactor/loading',
                        target_branch: 'main',
                        title: 'refactor: loading state',
                        updated_at: '2026-08-26T00:00:00Z',
                        web_url: 'https://h/acme/web/-/merge_requests/7',
                    },
                    {
                        detailed_merge_status: 'draft_status',
                        draft: true,
                        iid: 6,
                        project_id: 1,
                        references: { full: 'acme/web!6' },
                        source_branch: 'ci/release',
                        target_branch: 'main',
                        title: 'ci: release pipeline',
                        updated_at: '2026-08-25T00:00:00Z',
                        web_url: 'https://h/acme/web/-/merge_requests/6',
                    },
                ],
            })
        )

        const rows = await gl.getMyMrs(TODAY)
        const byIid = Object.fromEntries(rows.map(r => [r.iid, r]))

        expect(byIid[6]!.bucket).toBe('draft')
        expect(byIid[7]!.bucket).toBe('ready')
        expect(byIid[7]!.pipeline).toBeNull()
        expect(byIid[7]!.pipelineMissing).toBe(true)
    })

    it('takes the pipeline GitLab shows on the MR, not a stale one', async () => {
        const gl = new GitLabProvider(
            'h',
            't',
            routedFetch({
                'discussions': [],
                'merge_requests/8': {
                    head_pipeline: { id: 2, status: 'success' },
                },
                'merge_requests/8/pipelines': [{ id: 1, status: 'failed' }],
                'scope=created_by_me': [
                    {
                        detailed_merge_status: 'mergeable',
                        draft: false,
                        iid: 8,
                        project_id: 1,
                        references: { full: 'acme/web!8' },
                        source_branch: 'feat/rate-limit',
                        target_branch: 'main',
                        title: 'feat: rate limit',
                        updated_at: '2026-08-27T00:00:00Z',
                        web_url: 'https://h/acme/web/-/merge_requests/8',
                    },
                ],
            })
        )

        const [row] = await gl.getMyMrs(TODAY)

        expect(row!.pipeline).toBe('success')
        expect(row!.pipelineId).toBe(2)
        expect(row!.bucket).toBe('ready')
    })

    it('counts unresolved discussions', async () => {
        const gl = new GitLabProvider(
            'h',
            't',
            routedFetch({
                'discussions': [
                    {
                        notes: [
                            {
                                resolvable: true,
                                resolved: false,
                                system: false,
                            },
                        ],
                    },
                    {
                        notes: [
                            { resolvable: true, resolved: true, system: false },
                        ],
                    },
                    { notes: [{ resolvable: false, system: true }] },
                ],
                'merge_requests/49': {
                    head_pipeline: { id: 5, status: 'success' },
                },
                'scope=created_by_me': [
                    {
                        detailed_merge_status: 'unchecked',
                        draft: false,
                        iid: 49,
                        project_id: 1,
                        references: { full: 'acme/web!49' },
                        source_branch: 'fix/chips',
                        target_branch: 'main',
                        title: 'fix: drop chips',
                        updated_at: '2026-08-27T00:00:00Z',
                        web_url: 'https://h/acme/web/-/merge_requests/49',
                    },
                ],
            })
        )

        const [row] = await gl.getMyMrs(TODAY)

        expect(row!.unresolved).toBe(1)
        expect(row!.bucket).toBe('blocked')
    })

    it('stamps the provider on every merge request', async () => {
        const gl = new GitLabProvider(
            'h',
            't',
            routedFetch({
                '/merge_requests': [
                    {
                        detailed_merge_status: 'mergeable',
                        draft: false,
                        iid: 11,
                        project_id: 3,
                        references: { full: 'acme/api!11' },
                        source_branch: 'feat/stories',
                        target_branch: 'main',
                        title: 'feat: add stories endpoint',
                        updated_at: '2026-08-27T09:00:00.000+03:00',
                        web_url: 'https://h/acme/api/-/merge_requests/11',
                    },
                ],
            })
        )

        const [row] = await gl.getMyMrs(TODAY)

        expect(row).toMatchObject({ iid: 11, provider: 'gitlab' })
    })
})

describe('getReviews', () => {
    it('marks merge requests I already approved', async () => {
        const gl = new GitLabProvider(
            'h',
            't',
            routedFetch({
                'approvals': { approved_by: [{ user: { id: 285 } }] },
                'reviewer_id=': [
                    {
                        author: { name: 'Teammate' },
                        draft: false,
                        iid: 53,
                        project_id: 1,
                        references: { full: 'acme/web!53' },
                        title: 'feat: refund limits',
                        updated_at: '2026-08-27T00:00:00Z',
                        web_url: 'https://h/acme/web/-/merge_requests/53',
                    },
                ],
            })
        )

        const [row] = await gl.getReviews({ id: 285, username: 'dev' }, TODAY)

        expect(row).toMatchObject({
            approvedByMe: true,
            author: 'Teammate',
            fresh: true,
        })
    })

    it('leaves unapproved merge requests pending', async () => {
        const gl = new GitLabProvider(
            'h',
            't',
            routedFetch({
                'approvals': { approved_by: [] },
                'reviewer_id=': [
                    {
                        author: { name: 'Teammate' },
                        draft: false,
                        iid: 54,
                        project_id: 1,
                        references: { full: 'acme/web!54' },
                        title: 'feat: balance inquiry',
                        updated_at: '2026-08-28T00:00:00Z',
                        web_url: 'https://h/acme/web/-/merge_requests/54',
                    },
                ],
            })
        )

        const [row] = await gl.getReviews({ id: 285, username: 'dev' }, TODAY)

        expect(row!.approvedByMe).toBe(false)
    })

    it('measures freshness against the given today, not the wall clock', async () => {
        const longAgo = new Date('2020-01-15T00:00:00Z')
        const gl = new GitLabProvider(
            'h',
            't',
            routedFetch({
                'approvals': { approved_by: [] },
                'reviewer_id=': [
                    {
                        author: { name: 'Teammate' },
                        draft: false,
                        iid: 12,
                        project_id: 1,
                        references: { full: 'acme/web!12' },
                        title: 'chore: recent back then',
                        updated_at: '2020-01-14T00:00:00Z',
                        web_url: 'https://h/acme/web/-/merge_requests/12',
                    },
                ],
            })
        )

        const [row] = await gl.getReviews({ id: 285, username: 'dev' }, longAgo)

        expect(row!.fresh).toBe(true)
    })
})
