const MINUTE = 60_000

export const TICK_INTERVAL_MS = MINUTE

export const CATCH_UP_LIMIT_MS = 30 * MINUTE

export const SCHEDULE_DEADLINE_MS = 2 * MINUTE

export const RETRY_MIN_DELAY_MS = MINUTE

export const LEASE_MARGIN_MS = MINUTE

export const BROKEN_SCHEDULE_RETRY_MS = 24 * 60 * MINUTE

export const TIMEZONES: readonly string[] = Intl.supportedValuesOf('timeZone')

export const DEFAULT_TIME = '09:30'
export const DEFAULT_TIMEZONE = 'Europe/Istanbul'
export const WEEKDAYS = '1,2,3,4,5'
export const EVERY_DAY = '0,1,2,3,4,5,6'

export const DAY_NAMES: readonly [string, string][] = [
    ['1', 'Mon'],
    ['2', 'Tue'],
    ['3', 'Wed'],
    ['4', 'Thu'],
    ['5', 'Fri'],
    ['6', 'Sat'],
    ['0', 'Sun'],
]
