import type { FetchLike } from '#standup.types'

import { describe, expect, it } from 'vitest'

import { GitHubProvider } from '../github/github'
import { GitLabProvider } from '../gitlab/gitlab'
import { REQUEST_CONCURRENCY } from './http'
import { routedFetch } from './routes.helpers'

const ITEMS = 25

function gitlabMrs() {
    return Array.from({ length: ITEMS }, (_, n) => ({
        author: { name: 'Dev' },
        draft: false,
        iid: n + 1,
        project_id: n + 1,
        references: { full: `acme/web!${n + 1}` },
        source_branch: 'b',
        target_branch: 'main',
        title: `mr ${n + 1}`,
        updated_at: '2026-08-27T10:00:00Z',
        web_url: `https://h/acme/web/-/merge_requests/${n + 1}`,
    }))
}

function pullDetails() {
    return Object.fromEntries(
        Array.from({ length: ITEMS }, (_, n) => [
            `/pulls/${n + 1}`,
            {
                base: { ref: 'main', repo: { id: 1 } },
                draft: false,
                head: { ref: 'b', sha: `sha${n + 1}` },
                number: n + 1,
                updated_at: '2026-08-27T10:00:00Z',
            },
        ])
    )
}

function searchItems() {
    return Array.from({ length: ITEMS }, (_, n) => ({
        html_url: `https://github.com/acme/web/pull/${n + 1}`,
        number: n + 1,
        repository_url: 'https://api.github.com/repos/acme/web',
        title: `pr ${n + 1}`,
        updated_at: '2026-08-27T10:00:00Z',
    }))
}

function trackingFetch(routes: Record<string, unknown>) {
    const inner = routedFetch(routes)
    let inFlight = 0
    let peak = 0

    const impl: FetchLike = async (url, init) => {
        inFlight += 1
        peak = Math.max(peak, inFlight)
        await new Promise(resolve => setTimeout(resolve, 2))

        try {
            return await inner(url, init)
        } finally {
            inFlight -= 1
        }
    }

    return { impl, peak: () => peak }
}

describe('provider fan-out', () => {
    it('caps concurrent GitHub review lookups', async () => {
        const { impl, peak } = trackingFetch({
            'reviews': [],
            'search/issues': { items: searchItems(), total_count: ITEMS },
        })
        const gh = new GitHubProvider('github.com', 't', impl)

        const rows = await gh.getReviews(
            { id: 1, username: 'me' },
            new Date(2026, 7, 28)
        )

        expect(rows).toHaveLength(ITEMS)
        expect(peak()).toBeLessThanOrEqual(REQUEST_CONCURRENCY)
    })

    it('caps concurrent GitLab approval lookups', async () => {
        const { impl, peak } = trackingFetch({
            'approvals': { approved_by: [] },
            'reviewer_id=': gitlabMrs(),
        })
        const gl = new GitLabProvider('h', 't', impl)

        const rows = await gl.getReviews(
            { id: 1, username: 'me' },
            new Date(2026, 7, 28)
        )

        expect(rows).toHaveLength(ITEMS)
        expect(peak()).toBeLessThanOrEqual(REQUEST_CONCURRENCY)
    })

    it('caps concurrent GitLab project path lookups', async () => {
        const events = Array.from({ length: ITEMS }, (_, n) => ({
            action_name: 'pushed to',
            created_at: '2026-08-27T10:00:00Z',
            project_id: n + 1,
        }))
        const { impl, peak } = trackingFetch({
            '/events': events,
            'projects/': { path_with_namespace: 'acme/web' },
        })
        const gl = new GitLabProvider('h', 't', impl)

        const rows = await gl.getEvents(new Date(2026, 7, 20))

        expect(rows).toHaveLength(ITEMS)
        expect(peak()).toBeLessThanOrEqual(REQUEST_CONCURRENCY)
    })

    it('caps concurrent merge request shaping on both providers', async () => {
        const github = trackingFetch({
            'check-runs': { check_runs: [] },
            'reviews': [],
            'search/issues': { items: searchItems(), total_count: ITEMS },
            ...pullDetails(),
        })
        const gitlab = trackingFetch({
            'discussions': [],
            'scope=created_by_me': gitlabMrs(),
        })

        await new GitHubProvider('github.com', 't', github.impl).getMyMrs(
            new Date(2026, 7, 28)
        )
        await new GitLabProvider('h', 't', gitlab.impl).getMyMrs(
            new Date(2026, 7, 28)
        )

        expect(github.peak()).toBeLessThanOrEqual(REQUEST_CONCURRENCY * 2)
        expect(gitlab.peak()).toBeLessThanOrEqual(REQUEST_CONCURRENCY * 2)
    })
})
