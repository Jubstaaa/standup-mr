import { describe, expect, it } from 'bun:test'

import type { RawEvent } from './github.types'

import { mapEvent, repoFromUrl } from './github.map'

describe('repoFromUrl', () => {
    it('pulls owner and repo out of an api url', () => {
        expect(repoFromUrl('https://api.github.com/repos/acme/web')).toBe(
            'acme/web'
        )
    })

    it('works for a github enterprise url', () => {
        expect(repoFromUrl('https://git.acme.com/api/v3/repos/acme/web')).toBe(
            'acme/web'
        )
    })

    it('returns an empty string when the url has no repo', () => {
        expect(repoFromUrl('https://api.github.com/user')).toBe('')
    })
})

describe('mapEvent', () => {
    it('reports the true commit count, not the truncated commit list', () => {
        const raw: RawEvent = {
            created_at: '2026-08-27T10:57:00Z',
            payload: {
                commits: [
                    { message: 'fix(filter): send both dates' },
                    { message: 'chore: tidy up\n\nlonger body' },
                ],
                ref: 'refs/heads/fix/date-range',
                size: 34,
            },
            repo: { name: 'acme/web' },
            type: 'PushEvent',
        }

        expect(mapEvent(raw)).toMatchObject({
            action: 'pushed to',
            branch: 'fix/date-range',
            commits: 34,
            commitTitle: 'chore: tidy up',
            project: 'acme/web',
        })
    })

    it('uses the pull request action verb and the merge request target type', () => {
        const raw: RawEvent = {
            created_at: '2026-08-27T11:00:00Z',
            payload: {
                action: 'opened',
                pull_request: { title: 'feat: add stories endpoint' },
            },
            repo: { name: 'acme/api' },
            type: 'PullRequestEvent',
        }

        expect(mapEvent(raw)).toMatchObject({
            action: 'opened',
            commits: 0,
            commitTitle: '',
            targetType: 'MergeRequest',
            title: 'feat: add stories endpoint',
        })
    })

    it('maps review and comment events onto one verb', () => {
        const review: RawEvent = {
            created_at: '2026-08-27T12:00:00Z',
            payload: { pull_request: { title: 'fix: token expiry' } },
            repo: { name: 'acme/api' },
            type: 'PullRequestReviewEvent',
        }
        const comment: RawEvent = {
            created_at: '2026-08-27T12:30:00Z',
            payload: { issue: { title: 'flaky test' } },
            repo: { name: 'acme/api' },
            type: 'IssueCommentEvent',
        }

        expect(mapEvent(review).action).toBe('reviewed')
        expect(mapEvent(comment)).toMatchObject({
            action: 'commented on',
            targetType: 'Note',
        })
    })

    it('strips the refs/heads prefix and names branch creation', () => {
        const raw: RawEvent = {
            created_at: '2026-08-27T13:00:00Z',
            payload: { ref: 'release/0.2.0' },
            repo: { name: 'acme/web' },
            type: 'CreateEvent',
        }

        expect(mapEvent(raw)).toMatchObject({
            action: 'created',
            branch: 'release/0.2.0',
        })
    })

    it('falls back to a readable verb for an unknown event type', () => {
        const raw: RawEvent = {
            created_at: '2026-08-27T14:00:00Z',
            repo: { name: 'acme/web' },
            type: 'ReleaseEvent',
        }

        expect(mapEvent(raw).action).toBe('release')
    })

    it('survives a payload with nothing in it', () => {
        const raw: RawEvent = {
            created_at: '2026-08-27T15:00:00Z',
            type: 'PushEvent',
        }

        expect(mapEvent(raw)).toMatchObject({
            branch: '',
            commits: 0,
            commitTitle: '',
            project: '',
            title: '',
        })
    })
})
