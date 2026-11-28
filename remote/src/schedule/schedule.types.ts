import type { FetchLike } from '../../../src/standup.types'
import type { TokenRefresher } from '../accounts/accounts'
import type { Store } from '../store/store'

export interface ScheduleForm {
    days: string[]
    time: string
    timezone: string
}

export interface SchedulerDeps {
    fetchImpl: FetchLike
    freshAccessToken: TokenRefresher
    now: () => number

    scheduleDeadlineMs?: number
    store: Store
}
