import type { Provider } from '../providers/base/base.types'
import type { StandupReport } from '../standup.types'

import { isoDay, label, previousActiveDays } from '../dates/dates'
import { MS_PER_DAY } from '../dates/dates.constants'
import { LOOKBACK_DAYS } from './report.constants'

export interface ReportCollectOptions {
    lang?: string | undefined
    providerImpl: Provider
}

export async function buildReport(
    provider: Provider,
    today: Date,
    lang = 'en',
    lookbackDays = LOOKBACK_DAYS
): Promise<StandupReport> {
    const identity = await provider.getIdentity()

    const since = new Date(today.getTime() - lookbackDays * MS_PER_DAY)
    const events = await provider.getEvents(since)

    const days = previousActiveDays(
        new Set(events.map(e => e.at.slice(0, 10))),
        today
    )

    const previousDays = days.map(({ date, gapDays }) => ({
        date,
        events: events.filter(e => e.at.slice(0, 10) === date),
        gapDays,
        label: label(new Date(`${date}T00:00:00`), lang),
    }))

    const todayEvents = events.filter(e => e.at.slice(0, 10) === isoDay(today))

    const myMrs = await provider.getMyMrs(today)
    const [reviews, blockers] = await Promise.all([
        provider.getReviews(identity, today),
        provider.getBlockers(myMrs),
    ])

    return {
        blockers,
        myMrs,
        previousDays,
        provider: provider.kind,
        reviewPendingCount: reviews.filter(r => !r.approvedByMe).length,
        reviews,
        today: { date: isoDay(today), label: label(today, lang) },
        todayEvents,
        user: identity.username,
        warnings: provider.warnings?.() ?? [],
    }
}

export async function collect(
    options: ReportCollectOptions
): Promise<StandupReport> {
    return buildReport(options.providerImpl, new Date(), options.lang ?? 'en')
}
