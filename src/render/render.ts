import type {
    ActivityEvent,
    MergeRequest,
    StandupReport,
} from '../standup.types'
import type { Strings } from './render.types'

import {
    BUCKET_ORDER,
    PROVIDER_STRINGS,
    REF_PREFIX,
    STRINGS,
} from './render.constants'

export function toMarkdown(report: StandupReport, lang = 'en'): string {
    const base = STRINGS[lang] ?? STRINGS.en
    const t: Strings = {
        ...base,
        ...PROVIDER_STRINGS[report.provider][lang],
    }
    const ref = REF_PREFIX[report.provider]

    const out = [
        ...headerLines(report, t),
        ...previousDayLines(report, t),
        ...todayLines(report, t),
        ...myMrLines(report, t, ref),
        ...reviewLines(report, t, ref),
        ...blockerLines(report, t, ref),
    ]

    return `${out.join('\n').trimEnd()}\n`
}

function blockerLines(
    report: StandupReport,
    t: Strings,
    ref: string
): string[] {
    if (report.blockers.length === 0) {
        return []
    }

    return [
        `## ${t.blockers}`,
        '',
        ...report.blockers.flatMap(blocker => [
            `- \`${blocker.project}\` ${ref}${blocker.mr} — job \`${blocker.job}\``,
            ...blocker.errors.map(line => `  - \`${line}\``),
        ]),
        '',
    ]
}

function eventLine(event: ActivityEvent): string {
    const detail = event.commits
        ? `${event.commitTitle || event.branch} (${event.commits} commit)`
        : event.title || event.action

    return `- \`${event.project}\` ${event.action} — ${detail}`
}

function headerLines(report: StandupReport, t: Strings): string[] {
    return [`# ${report.today.label} — ${report.user}`, '', `_${t.digest}_`, '']
}

function mrLine(mr: MergeRequest, t: Strings, ref: string): string {
    const notes: string[] = []

    if (mr.pipelineMissing) {
        notes.push(t.noPipeline)
    }

    if (mr.unresolved) {
        notes.push(`${mr.unresolved} ${t.unresolved}`)
    }

    const suffix = notes.length > 0 ? ` — **${notes.join(', ')}**` : ''

    return `- \`${mr.project}\` ${ref}${mr.iid} ${mr.title}${suffix}`
}

function myMrLines(report: StandupReport, t: Strings, ref: string): string[] {
    return BUCKET_ORDER.flatMap(bucket => {
        const rows = report.myMrs.filter(mr => mr.bucket === bucket)

        if (rows.length === 0) {
            return []
        }

        return [
            `## ${t[bucket]} (${rows.length})`,
            '',
            ...rows.map(mr => mrLine(mr, t, ref)),
            '',
        ]
    })
}

function previousDayLines(report: StandupReport, t: Strings): string[] {
    if (report.previousDays.length === 0) {
        return [`## ${t.previous}`, '', `_${t.nothing}_`, '']
    }

    return report.previousDays.flatMap(day => [
        `## ${t.previous}: ${day.label}`,
        '',
        ...day.events.map(eventLine),
        '',
    ])
}

function reviewLines(report: StandupReport, t: Strings, ref: string): string[] {
    const pending = report.reviews.filter(r => !r.approvedByMe)

    if (pending.length === 0) {
        return []
    }

    return [
        `## ${t.reviews} (${report.reviewPendingCount} ${t.pending})`,
        '',
        ...pending.map(
            review =>
                `- \`${review.project}\` ${ref}${review.iid} ${review.title} — ${review.author}`
        ),
        '',
    ]
}

function todayLines(report: StandupReport, t: Strings): string[] {
    if (report.todayEvents.length === 0) {
        return []
    }

    return [`## ${t.today}`, '', ...report.todayEvents.map(eventLine), '']
}
