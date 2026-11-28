import { describe, expect, it } from 'bun:test'

import type { MergeRequest } from '../../standup.types'

import { routedFetch } from '../base/routes.helpers'
import { GitLabProvider } from './gitlab'

function mr(overrides: Partial<MergeRequest> = {}): MergeRequest {
    return {
        branch: 'ci/release',
        bucket: 'draft',
        draft: true,
        iid: 6,
        mergeStatus: 'unchecked',
        pipeline: 'failed',
        pipelineId: 99,
        pipelineMissing: false,
        project: 'acme/web',
        projectId: 1,
        provider: 'gitlab',
        target: 'main',
        title: 'ci: release pipeline',
        unresolved: 0,
        updated: '2026-08-25',
        url: 'https://h/acme/web/-/merge_requests/6',
        ...overrides,
    }
}

describe('getBlockers', () => {
    it('ignores merge requests whose pipeline is not failed', async () => {
        const gl = new GitLabProvider(
            'h',
            't',
            routedFetch({
                '/pipelines/99/jobs': [
                    { id: 2, name: 'quality', stage: 'test', status: 'failed' },
                ],
                '/trace': 'error: this must not be reported\n',
            })
        )

        const rows = await gl.getBlockers([
            mr({ pipeline: 'success' }),
            mr({ pipeline: null, pipelineId: null }),
        ])
        expect(rows).toEqual([])
    })

    it('reports the first failed job with its extracted errors', async () => {
        const gl = new GitLabProvider(
            'h',
            't',
            routedFetch({
                '/jobs/2/trace': 'error: npm ci failed with 404\n',
                '/pipelines/99/jobs': [
                    { id: 1, name: 'lint', stage: 'test', status: 'success' },
                    { id: 2, name: 'quality', stage: 'test', status: 'failed' },
                    { id: 3, name: 'build', stage: 'build', status: 'failed' },
                ],
            })
        )

        const [row] = await gl.getBlockers([mr()])
        expect(row).toMatchObject({
            errors: ['error: npm ci failed with 404'],
            job: 'quality',
            mr: 6,
            project: 'acme/web',
            stage: 'test',
        })
    })

    it('keeps the red merge request as undiagnosed when no failed job is listed', async () => {
        const gl = new GitLabProvider(
            'h',
            't',
            routedFetch({
                '/pipelines/99/jobs': [
                    { id: 1, name: 'lint', stage: 'test', status: 'success' },
                ],
            })
        )

        const [row] = await gl.getBlockers([mr()])
        expect(row).toMatchObject({ job: 'unknown', mr: 6 })
        expect(row!.errors[0]).toMatch(
            /diagnosis unavailable: no failed job found in pipeline 99/
        )
    })

    it('asks GitLab for the failed jobs only', async () => {
        const urls: string[] = []
        const gl = new GitLabProvider('h', 't', async url => {
            urls.push(url)
            return new Response('[]')
        })

        await gl.getBlockers([mr()])

        expect(decodeURIComponent(urls[0]!)).toContain('scope[]=failed')
    })

    it('reports an undiagnosed blocker when the jobs endpoint stays unusable', async () => {
        const gl = new GitLabProvider(
            'h',
            't',
            async () => new Response('nope', { status: 500 })
        )

        const [blocker] = await gl.getBlockers([mr()])
        expect(blocker).toMatchObject({
            job: 'unknown',
            mr: 6,
            provider: 'gitlab',
        })
        expect(blocker!.errors[0]).toMatch(/diagnosis unavailable.*500/i)
    })

    it('never degrades a 401, so a revoked token still fails loudly', async () => {
        const gl = new GitLabProvider(
            'h',
            't',
            async () => new Response('', { status: 401 })
        )

        await expect(gl.getBlockers([mr()])).rejects.toThrow(/token/i)
    })

    it('diagnoses several failed merge requests independently', async () => {
        const gl = new GitLabProvider(
            'h',
            't',
            routedFetch({
                '/jobs/2/trace': 'error: first one broke\n',
                '/jobs/5/trace': 'error: second one broke\n',
                '/pipelines/77/jobs': [
                    { id: 5, name: 'deps', stage: 'setup', status: 'failed' },
                ],
                '/pipelines/99/jobs': [
                    { id: 2, name: 'quality', stage: 'test', status: 'failed' },
                ],
            })
        )

        const rows = await gl.getBlockers([
            mr(),
            mr({
                iid: 4,
                pipelineId: 77,
                project: 'acme/mobile',
                projectId: 2,
            }),
        ])

        expect(rows).toHaveLength(2)
        expect(rows.map(r => r.job).sort()).toEqual(['deps', 'quality'])
    })
})
