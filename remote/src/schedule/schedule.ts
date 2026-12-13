import type { FetchLike } from '@standup/remote-api'

import * as Sentry from '@sentry/bun'
import { postWebhook, WebhookError } from '@standup/remote-api'
import { toChatDigest } from '@standup/remote-api'
import { collect } from '@standup/remote-api'
import { Cron } from 'croner'
import pLimit from 'p-limit'
import { z } from 'zod'

import type { Account } from '../accounts/accounts.types'
import type { Schedule, ScheduleSettings } from '../store/store.types'
import type { ScheduleForm, SchedulerDeps } from './schedule.types'

import {
    AccountError,
    describeAccount,
    providerFor,
} from '../accounts/accounts'
import { errorDetail, errorMessage } from '../errors/errors'
import { logger } from '../logger/logger'
import {
    BROKEN_SCHEDULE_RETRY_MS,
    CATCH_UP_LIMIT_MS,
    DAY_NAMES,
    EVERY_DAY,
    LEASE_MARGIN_MS,
    RETRY_MIN_DELAY_MS,
    SCHEDULE_DEADLINE_MS,
    TICK_INTERVAL_MS,
    TIMEZONES,
    WEEKDAYS,
} from './schedule.constants'

export type ScheduleErrorCode =
    | 'schedule-accounts-unreadable'
    | 'schedule-days'
    | 'schedule-invalid'
    | 'schedule-never'
    | 'schedule-no-account'
    | 'schedule-no-webhook'
    | 'schedule-time'
    | 'schedule-timezone'

export class ScheduleError extends Error {
    constructor(
        message: string,
        readonly code: ScheduleErrorCode
    ) {
        super(message)
    }
}

const FIELD_CODES: Record<string, ScheduleErrorCode> = {
    days: 'schedule-days',
    time: 'schedule-time',
    timezone: 'schedule-timezone',
}

const NO_DAY = 'Pick at least one day.'

const scheduleForm = z.object({
    days: z
        .array(
            z.enum(
                DAY_NAMES.map(([value]) => value),
                { error: NO_DAY }
            ),
            { error: NO_DAY }
        )
        .min(1, { error: NO_DAY }),
    time: z.iso.time({ error: 'Pick a time as HH:MM.', precision: -1 }),
    timezone: z.enum(TIMEZONES, { error: 'Pick a time zone from the list.' }),
})

export function describeSchedule(settings: ScheduleSettings): string {
    const selected = new Set(settings.days.split(','))
    const named = DAY_NAMES.filter(([value]) => selected.has(value))
        .map(([, name]) => name)
        .join(', ')
    const days =
        settings.days === WEEKDAYS
            ? 'weekdays'
            : settings.days === EVERY_DAY
              ? 'every day'
              : `on ${named}`

    return `Posts ${days} at ${settings.time} ${settings.timezone}`
}

export function nextRunAt(settings: ScheduleSettings, after: number): number {
    const [hour, minute] = settings.time.split(':')
    const cron = new Cron(`${minute} ${hour} * * ${settings.days}`, {
        timezone: settings.timezone,
    })
    const next = cron.nextRun(new Date(after))

    if (!next) {
        throw new ScheduleError('The schedule never runs.', 'schedule-never')
    }

    return next.getTime()
}

export function parseSchedule(form: ScheduleForm): ScheduleSettings {
    const parsed = scheduleForm.safeParse(form)

    if (!parsed.success) {
        const [issue] = parsed.error.issues

        throw new ScheduleError(
            issue?.message ?? 'The schedule is invalid.',
            FIELD_CODES[String(issue?.path[0])] ?? 'schedule-invalid'
        )
    }

    const { days, time, timezone } = parsed.data

    return { days: [...new Set(days)].sort().join(','), time, timezone }
}

function accountLabel(accounts: Account[], index: number): string {
    const account = accounts[index]

    return account ? describeAccount(account) : 'an account'
}

const UNREADABLE_ACCOUNT = 'Could not read this account right now.'

interface Digest {
    text: string

    warning: null | string
}

const SCHEDULE_CONCURRENCY = 4

const SCHEDULER_MONITOR = 'standup-scheduler'

const SCHEDULER_MONITOR_CONFIG = {
    checkinMargin: 2,
    maxRuntime: 5,
    schedule: { type: 'interval', unit: 'minute', value: 1 },
} as const

export async function runDueSchedules(
    deps: SchedulerDeps,
    stopping: AbortSignal = new AbortController().signal
): Promise<void> {
    const limit = pLimit(SCHEDULE_CONCURRENCY)

    await Promise.all(
        deps.store.schedules.listDue(deps.now()).map(schedule =>
            limit(async () => {
                if (stopping.aborted) {
                    return
                }

                try {
                    await runSchedule(deps, schedule, stopping)
                } catch (error) {
                    logger.error(
                        `schedule ${schedule.connectionId}: ${errorDetail(error)}`
                    )
                    report(error, schedule.connectionId)
                }
            })
        )
    )
}

export async function sendDigest(
    deps: SchedulerDeps,
    connectionId: string
): Promise<null | string> {
    const webhook = deps.store.connections.getWebhook(connectionId)

    if (!webhook) {
        throw new ScheduleError('No webhook is saved.', 'schedule-no-webhook')
    }

    const digest = await composeDigest(deps, connectionId)

    await postWebhook(webhook.url, digest.text, webhook.kind, deps.fetchImpl)

    return digest.warning
}

export function startScheduler(
    deps: SchedulerDeps,
    tickMs = TICK_INTERVAL_MS
): () => Promise<void> {
    const stop = new AbortController()
    let running: Promise<void> | undefined
    const timer = setInterval(() => {
        if (running) {
            return
        }

        running = Sentry.withMonitor(
            SCHEDULER_MONITOR,
            () => runDueSchedules(deps, stop.signal),
            SCHEDULER_MONITOR_CONFIG
        )
            .catch((error: unknown) => {
                logger.error(`scheduler tick failed: ${errorDetail(error)}`)
                Sentry.captureException(error)
            })
            .finally(() => {
                running = undefined
            })
    }, tickMs)

    timer.unref()

    return async () => {
        clearInterval(timer)
        stop.abort()
        await running
    }
}

async function composeDigest(
    deps: SchedulerDeps,
    connectionId: string
): Promise<Digest> {
    const accounts = deps.store.accounts.list(connectionId)

    if (accounts.length === 0) {
        throw new ScheduleError('No account is linked.', 'schedule-no-account')
    }

    const results = await Promise.allSettled(
        accounts.map(async account => {
            const token = await deps.freshAccessToken(account, deps.now())
            const report = await collect({
                providerImpl: providerFor(
                    account.provider,
                    account.host,
                    token,
                    deps.fetchImpl
                ),
            })

            return toChatDigest(report)
        })
    )
    const failures: unknown[] = []

    results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
            return
        }

        failures.push(result.reason)
        logger.error(
            `schedule ${connectionId}: ${accountLabel(accounts, index)} could not be read: ${errorDetail(result.reason)}`
        )
    })

    if (failures.length === accounts.length) {
        const expired = failures.find(
            (error): error is AccountError => error instanceof AccountError
        )

        if (expired) {
            throw expired
        }

        throw new ScheduleError(
            'No linked account could be read.',
            'schedule-accounts-unreadable'
        )
    }

    const sections = results.map(result =>
        result.status === 'fulfilled' ? result.value : UNREADABLE_ACCOUNT
    )
    const text =
        accounts.length === 1
            ? (sections[0] ?? UNREADABLE_ACCOUNT)
            : sections
                  .map(
                      (section, index) =>
                          `**${accountLabel(accounts, index)}**\n${section}`
                  )
                  .join('\n')
    const warning = failures.length
        ? `${failures.length} of ${accounts.length} accounts could not be read.`
        : null

    return { text, warning }
}

function describeDuration(ms: number): string {
    return ms >= 60_000 ? `${ms / 60_000} min` : `${ms / 1000} s`
}

function isTransient(error: unknown): boolean {
    if (error instanceof AccountError) {
        return false
    }

    if (error instanceof ScheduleError) {
        return error.code === 'schedule-accounts-unreadable'
    }

    if (error instanceof WebhookError) {
        return error.retryable
    }

    return true
}

function report(error: unknown, connectionId: string): void {
    Sentry.captureException(error, { tags: { connectionId } })
}

async function runSchedule(
    deps: SchedulerDeps,
    schedule: Schedule,
    stopping: AbortSignal
): Promise<void> {
    const { connectionId } = schedule
    const now = deps.now()
    let next: number

    try {
        next = nextRunAt(schedule, now)
    } catch (error) {
        logger.error(
            `schedule ${connectionId}: next run could not be computed (${errorDetail(error)}); retrying in 24 h`
        )
        report(error, connectionId)
        deps.store.schedules.markFailed(
            connectionId,
            errorMessage(error),
            now + BROKEN_SCHEDULE_RETRY_MS
        )

        return
    }

    const due = schedule.dueAt ?? schedule.nextRunAt
    const deadlineMs = deps.scheduleDeadlineMs ?? SCHEDULE_DEADLINE_MS

    if (
        !deps.store.schedules.claim(
            connectionId,
            schedule.nextRunAt,
            now + deadlineMs + LEASE_MARGIN_MS,
            due
        )
    ) {
        return
    }

    if (now - due > CATCH_UP_LIMIT_MS) {
        deps.store.schedules.markFailed(
            connectionId,
            `Skipped: the server was busy or down at the scheduled time and the run was over ${describeDuration(CATCH_UP_LIMIT_MS)} late.`,
            next
        )

        return
    }

    deps.store.connections.touch(connectionId, now)
    const deadline = AbortSignal.timeout(deadlineMs)

    try {
        const warning = await sendDigest(
            {
                ...deps,
                fetchImpl: withDeadline(
                    deps.fetchImpl,
                    AbortSignal.any([deadline, stopping])
                ),
            },
            connectionId
        )

        deps.store.schedules.markSent(connectionId, deps.now(), next, warning)
    } catch (error) {
        const reason = deadline.aborted
            ? `The run took longer than ${describeDuration(deadlineMs)} and was stopped.`
            : stopping.aborted
              ? 'The server was restarting during this run.'
              : errorMessage(error)
        const failedAt = deps.now()
        const retryAt = failedAt + Math.max(RETRY_MIN_DELAY_MS, failedAt - due)

        if (
            isTransient(error) &&
            retryAt - due <= CATCH_UP_LIMIT_MS - TICK_INTERVAL_MS
        ) {
            logger.warn(
                `schedule ${connectionId} failed, retrying in ${String(Math.round((retryAt - failedAt) / 1000))} s: ${errorDetail(error)}`
            )
            deps.store.schedules.markFailed(connectionId, reason, retryAt, due)

            return
        }

        logger.error(`schedule ${connectionId} failed: ${errorDetail(error)}`)

        if (isTransient(error)) {
            report(error, connectionId)
        }

        deps.store.schedules.markFailed(connectionId, reason, next)
    }
}

function withDeadline(fetchImpl: FetchLike, deadline: AbortSignal): FetchLike {
    return (url, init) =>
        fetchImpl(url, {
            ...init,
            signal: init?.signal
                ? AbortSignal.any([deadline, init.signal])
                : deadline,
        })
}
