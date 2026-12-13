import { describe, expect, it } from 'vitest'

import type { StandupReport } from '../standup.types'

import { toMarkdown } from './render'

const REPORT = {
    blockers: [
        {
            errors: ['error: GET .../@acme/ui-1.2.0.tgz - 404'],
            job: 'quality',
            mr: 6,
            project: 'acme/mobile',
            provider: 'gitlab' as const,
            stage: 'quality',
            title: 'ci: release pipeline',
            url: 'https://h/x',
        },
    ],
    myMrs: [
        {
            branch: 'x',
            bucket: 'ready' as const,
            draft: false,
            iid: 7,
            mergeStatus: 'mergeable',
            pipeline: null,
            pipelineId: null,
            pipelineMissing: true,
            project: 'acme/web',
            projectId: 1,
            provider: 'gitlab' as const,
            target: 'main',
            title: 'refactor: loading state',
            unresolved: 0,
            updated: '2026-08-26',
            url: 'u',
        },
        {
            branch: 'y',
            bucket: 'blocked' as const,
            draft: false,
            iid: 49,
            mergeStatus: 'unchecked',
            pipeline: 'success',
            pipelineId: 5,
            pipelineMissing: false,
            project: 'acme/web',
            projectId: 1,
            provider: 'gitlab' as const,
            target: 'main',
            title: 'fix: drop chips',
            unresolved: 1,
            updated: '2026-08-27',
            url: 'u',
        },
    ],
    previousDays: [
        {
            date: '2026-08-28',
            events: [
                {
                    action: 'pushed to',
                    at: '2026-08-28T10:57',
                    branch: 'fix/date-range',
                    commits: 2,
                    commitTitle: 'fix(filter): send both dates',
                    project: 'acme/web',
                    targetType: 'Project',
                    title: '',
                },
            ],
            gapDays: 3,
            label: 'Friday, 28 August',
        },
        {
            date: '2026-08-29',
            events: [
                {
                    action: 'opened',
                    at: '2026-08-29T11:02',
                    branch: '',
                    commits: 0,
                    commitTitle: '',
                    project: 'acme/ui',
                    targetType: 'MergeRequest',
                    title: 'fix: skip empty chip row',
                },
            ],
            gapDays: 2,
            label: 'Saturday, 29 August',
        },
    ],
    provider: 'gitlab' as const,
    reviewPendingCount: 1,
    reviews: [
        {
            approvedByMe: false,
            author: 'Teammate',
            draft: false,
            fresh: true,
            iid: 54,
            project: 'acme/web',
            provider: 'gitlab' as const,
            title: 'feat: balance inquiry',
            updated: '2026-08-28',
            url: 'u',
        },
        {
            approvedByMe: true,
            author: 'Teammate',
            draft: false,
            fresh: true,
            iid: 53,
            project: 'acme/web',
            provider: 'gitlab' as const,
            title: 'feat: refund limits',
            updated: '2026-08-27',
            url: 'u',
        },
    ],
    today: { date: '2026-08-31', label: 'Monday, 31 August' },
    todayEvents: [],
    user: 'dev',
    warnings: [],
} satisfies StandupReport

describe('toMarkdown', () => {
    it("renders the top header with today's label and the user", () => {
        const out = toMarkdown(REPORT)

        expect(out).toContain('# Monday, 31 August — dev')
    })

    it('states that it is a digest, not a written note', () => {
        expect(toMarkdown(REPORT).toLowerCase()).toContain('digest')
    })

    it('flags a merge request with no pipeline', () => {
        expect(toMarkdown(REPORT).toLowerCase()).toContain('no pipeline')
    })

    it('shows the pending review count, not the raw total', () => {
        const out = toMarkdown(REPORT)

        expect(out).toContain('1 pending')
        expect(out).toContain('feat: balance inquiry')
        expect(out).not.toContain('feat: refund limits')
    })

    it('renders blocker error lines', () => {
        expect(toMarkdown(REPORT)).toContain('404')
    })

    it('omits the blocker section when there are none', () => {
        expect(toMarkdown({ ...REPORT, blockers: [] })).not.toContain(
            'Blockers'
        )
    })

    it('renders Turkish headings', () => {
        expect(toMarkdown(REPORT, 'tr')).toContain('Önceki')
    })

    it('renders every populated bucket, in order', () => {
        const ready = REPORT.myMrs[0]!
        const blocked = REPORT.myMrs[1]!
        const all = {
            ...REPORT,
            myMrs: [
                {
                    ...ready,
                    bucket: 'stale' as const,
                    iid: 1,
                    pipelineMissing: false,
                },
                {
                    ...ready,
                    bucket: 'draft' as const,
                    iid: 2,
                    pipelineMissing: false,
                },
                { ...blocked, bucket: 'blocked' as const, iid: 3 },
                {
                    ...ready,
                    bucket: 'ready' as const,
                    iid: 4,
                    pipelineMissing: false,
                },
            ],
        }

        const out = toMarkdown(all)
        const positions = [
            '## Ready to merge',
            '## Blocked',
            '## Drafts',
            '## Stale',
        ].map(h => out.indexOf(h))

        expect(positions.every(i => i >= 0)).toBe(true)
        expect(positions).toEqual([...positions].sort((a, b) => a - b))
    })
})

describe('toMarkdown for github', () => {
    const GITHUB_REPORT = {
        ...REPORT,
        blockers: REPORT.blockers.map(blocker => ({
            ...blocker,
            provider: 'github' as const,
        })),
        myMrs: REPORT.myMrs.map(mr => ({ ...mr, provider: 'github' as const })),
        provider: 'github' as const,
        reviews: REPORT.reviews.map(review => ({
            ...review,
            provider: 'github' as const,
        })),
    } satisfies StandupReport

    it('uses the hash prefix for pull requests', () => {
        const out = toMarkdown(GITHUB_REPORT)

        expect(out).toContain('#49')
        expect(out).not.toContain('!49')
    })

    it('uses the hash prefix for reviews and blockers too', () => {
        const out = toMarkdown(GITHUB_REPORT)

        expect(out).toContain('#54')
        expect(out).toContain('#6')
    })

    it('calls the blocking comments a change request', () => {
        expect(toMarkdown(GITHUB_REPORT)).toContain('change request')
    })

    it('says it in Turkish too', () => {
        expect(toMarkdown(GITHUB_REPORT, 'tr')).toContain('değişiklik isteği')
    })

    it('keeps the bang prefix and the unresolved wording for gitlab', () => {
        const out = toMarkdown(REPORT)

        expect(out).toContain('!49')
        expect(out).toContain('unresolved comment')
    })
})

describe('toMarkdown across a weekend', () => {
    it('gives every active day its own section', () => {
        const out = toMarkdown(REPORT)

        expect(out).toContain('Friday, 28 August')
        expect(out).toContain('Saturday, 29 August')
    })

    it("keeps each day's events under that day", () => {
        const out = toMarkdown(REPORT)
        const friday = out.indexOf('Friday, 28 August')
        const saturday = out.indexOf('Saturday, 29 August')

        expect(out.indexOf('fix(filter): send both dates')).toBeGreaterThan(
            friday
        )
        expect(out.indexOf('fix(filter): send both dates')).toBeLessThan(
            saturday
        )
        expect(out.indexOf('skip empty chip row')).toBeGreaterThan(saturday)
    })
})
