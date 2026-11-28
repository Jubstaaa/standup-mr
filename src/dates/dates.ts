import { MS_PER_DAY } from './dates.constants'

export function isoDay(day: Date): string {
    const year = day.getFullYear()
    const month = String(day.getMonth() + 1).padStart(2, '0')
    const date = String(day.getDate()).padStart(2, '0')
    return `${year}-${month}-${date}`
}

export function label(day: Date, lang = 'en'): string {
    const locale = lang === 'tr' ? 'tr' : 'en'
    const parts = new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'long',
        weekday: 'long',
    }).formatToParts(day)
    const part = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find(p => p.type === type)?.value ?? ''
    return locale === 'tr'
        ? `${part('day')} ${part('month')} ${part('weekday')}`
        : `${part('weekday')}, ${part('day')} ${part('month')}`
}

export function localAt(iso: string): string {
    const at = new Date(iso)
    const hours = String(at.getHours()).padStart(2, '0')
    const minutes = String(at.getMinutes()).padStart(2, '0')
    return `${isoDay(at)}T${hours}:${minutes}`
}

export function localDay(iso: string): string {
    return localAt(iso).slice(0, 10)
}

export function previousActiveDays(
    eventDates: Set<string>,
    today: Date
): { date: string; gapDays: number }[] {
    const cutoff = isoDay(today)
    const past = [...eventDates].filter(day => day < cutoff).sort()
    if (past.length === 0) return []

    const anchor = past.findLast(day => isWeekday(day)) ?? past[0] ?? cutoff

    return past
        .filter(day => day >= anchor)
        .map(day => ({
            date: day,
            gapDays: Math.round(
                (Date.parse(`${cutoff}T00:00:00Z`) -
                    Date.parse(`${day}T00:00:00Z`)) /
                    MS_PER_DAY
            ),
        }))
}

function isWeekday(day: string): boolean {
    const weekday = new Date(`${day}T00:00:00`).getDay()
    return weekday >= 1 && weekday <= 5
}
