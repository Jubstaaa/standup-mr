import type { FetchLike } from '@standup/remote-api'

import * as Sentry from '@sentry/bun'
import { bodyText } from '@standup/notify/body-text.fixtures'
import { randomBytes } from 'node:crypto'
import { beforeEach, describe, expect, test, vi } from 'vitest'

vi.mock('@sentry/bun', () => ({
    captureException: vi.fn(),
    withMonitor: (_slug: string, callback: () => unknown) => callback(),
}))

import type { SchedulerDeps } from './schedule.types'

import { AccountError, createTokenRefresher } from '../accounts/accounts'
import { logger } from '../logger/logger'
import { Store } from '../store/store'
import { startConnection } from '../store/store.fixtures'
import {
    describeSchedule,
    nextRunAt,
    parseSchedule,
    runDueSchedules,
    startScheduler,
} from './schedule'
import { CATCH_UP_LIMIT_MS, RETRY_MIN_DELAY_MS } from './schedule.constants'

const WEBHOOK = 'https://hooks.slack.com/services/T/B/X'
const WEEKDAYS_0930 = {
    days: '1,2,3,4,5',
    time: '09:30',
    timezone: 'Europe/Istanbul',
}

const MONDAY_0930 = Date.parse('2026-10-12T06:30:00Z')

let store: Store
let connectionId: string
let deps: SchedulerDeps
let posted: string[]
let clock: number

const fakeFetch: FetchLike = async (url, init) => {
    if (url === WEBHOOK) {
        posted.push(bodyText(init))

        return new Response('ok')
    }

    if (url.endsWith('/api/v4/user')) {
        return Response.json({ id: 1, username: 'ilker' })
    }

    return Response.json([])
}

function linkGitLab(host: string): void {
    store.accounts.add({
        accessToken: 'glpat',
        connectionId,
        expiresAt: null,
        host,
        provider: 'gitlab',
        refreshToken: null,
        source: 'pat',
        username: 'ilker',
    })
}

beforeEach(() => {
    store = new Store(':memory:', randomBytes(32))
    connectionId = startConnection(store).connectionId
    posted = []
    clock = MONDAY_0930
    deps = {
        fetchImpl: fakeFetch,
        freshAccessToken: createTokenRefresher(
            {
                refresh: () => Promise.reject(new Error('refresh failed')),
                resolve: () => undefined,
            },
            store.accounts
        ),
        now: () => clock,
        store,
    }
})

describe('nextRunAt', () => {
    test('finds the time in the chosen time zone', () => {
        const saturday = Date.parse('2026-10-17T12:00:00Z')

        expect(new Date(nextRunAt(WEEKDAYS_0930, saturday)).toISOString()).toBe(
            '2026-10-19T06:30:00.000Z'
        )
        const newYork = { ...WEEKDAYS_0930, timezone: 'America/New_York' }

        expect(new Date(nextRunAt(newYork, saturday)).toISOString()).toBe(
            '2026-10-19T13:30:00.000Z'
        )
    })

    test('moves past a run that is due now', () => {
        expect(nextRunAt(WEEKDAYS_0930, MONDAY_0930)).toBe(
            Date.parse('2026-10-13T06:30:00Z')
        )
    })
})

describe('parseSchedule', () => {
    const valid = {
        days: ['5', '1', '1'],
        time: '09:30',
        timezone: 'Europe/Istanbul',
    }

    test('keeps each day once, in order', () => {
        expect(parseSchedule(valid).days).toBe('1,5')
    })

    test.each([
        [{ ...valid, time: '9:30' }, /HH:MM/],
        [{ ...valid, time: '24:00' }, /HH:MM/],
        [{ ...valid, time: '09:30:00' }, /HH:MM/],
        [{ ...valid, timezone: 'Mars/Olympus' }, /time zone/],
        [{ ...valid, days: [] }, /one day/],
        [{ ...valid, days: ['7'] }, /one day/],
    ])('rejects %o', (form, message) => {
        expect(() => parseSchedule(form)).toThrow(message)
    })

    test('describes the schedule', () => {
        expect(describeSchedule(WEEKDAYS_0930)).toBe(
            'Posts weekdays at 09:30 Europe/Istanbul'
        )
        expect(describeSchedule({ ...WEEKDAYS_0930, days: '0,6' })).toBe(
            'Posts on Sat, Sun at 09:30 Europe/Istanbul'
        )
    })
})

describe('runDueSchedules', () => {
    beforeEach(() => {
        store.connections.setWebhook(connectionId, {
            kind: 'slack',
            url: WEBHOOK,
        })
        store.schedules.set(connectionId, WEEKDAYS_0930, MONDAY_0930)
    })

    test('posts one message with a section per account', async () => {
        linkGitLab('git.one.com')
        linkGitLab('git.two.com')
        await runDueSchedules(deps)

        expect(posted).toHaveLength(1)
        expect(posted[0]).toContain('gitlab · git.one.com · ilker')
        expect(posted[0]).toContain('gitlab · git.two.com · ilker')
        const schedule = store.schedules.get(connectionId)!

        expect(schedule.lastSentAt).toBe(MONDAY_0930)
        expect(schedule.lastError).toBeNull()
        expect(schedule.nextRunAt).toBe(Date.parse('2026-10-13T06:30:00Z'))
    })

    test('leaves schedules that are not due yet', async () => {
        linkGitLab('git.one.com')
        clock = MONDAY_0930 - 1
        await runDueSchedules(deps)
        expect(posted).toHaveLength(0)
        expect(store.schedules.get(connectionId)!.nextRunAt).toBe(MONDAY_0930)
    })

    test('skips a run missed by more than the catch-up limit', async () => {
        linkGitLab('git.one.com')
        clock = MONDAY_0930 + CATCH_UP_LIMIT_MS + 1
        await runDueSchedules(deps)

        expect(posted).toHaveLength(0)
        const schedule = store.schedules.get(connectionId)!

        expect(schedule.lastSentAt).toBeNull()
        expect(schedule.lastError).toMatch(/skipped/i)
        expect(schedule.nextRunAt).toBe(Date.parse('2026-10-13T06:30:00Z'))
    })

    test('posts once when two servers run the same due schedule', async () => {
        linkGitLab('git.one.com')

        const other: SchedulerDeps = { ...deps }

        await Promise.all([runDueSchedules(deps), runDueSchedules(other)])
        expect(posted).toHaveLength(1)
    })

    test('runs schedules due at the same time side by side', async () => {
        linkGitLab('git.one.com')
        const second = startConnection(store, 0, 'second').connectionId

        store.connections.setWebhook(second, { kind: 'slack', url: WEBHOOK })
        store.schedules.set(second, WEEKDAYS_0930, MONDAY_0930)
        store.accounts.add({
            accessToken: 'glpat',
            connectionId: second,
            expiresAt: null,
            host: 'git.two.com',
            provider: 'gitlab',
            refreshToken: null,
            source: 'pat',
            username: 'ilker',
        })

        let inFlight = 0
        let most = 0

        deps.fetchImpl = async (url, init) => {
            if (url !== WEBHOOK) {
                return fakeFetch(url, init)
            }

            inFlight += 1
            most = Math.max(most, inFlight)
            await new Promise(resolve => setTimeout(resolve, 20))
            inFlight -= 1

            return fakeFetch(url, init)
        }

        await runDueSchedules(deps)

        expect(posted).toHaveLength(2)
        expect(most).toBe(2)
    })

    test('still sends a run that is a little late', async () => {
        linkGitLab('git.one.com')
        clock = MONDAY_0930 + CATCH_UP_LIMIT_MS
        await runDueSchedules(deps)
        expect(posted).toHaveLength(1)
    })

    test('records a failure and moves on', async () => {
        await runDueSchedules(deps)

        expect(posted).toHaveLength(0)
        const schedule = store.schedules.get(connectionId)!

        expect(schedule.lastError).toMatch(/No account is linked/)
        expect(schedule.nextRunAt).toBe(Date.parse('2026-10-13T06:30:00Z'))
    })

    test('records a webhook that rejects the post', async () => {
        linkGitLab('git.one.com')
        deps.fetchImpl = async (url, init) =>
            url === WEBHOOK
                ? new Response('gone', { status: 404 })
                : fakeFetch(url, init)
        await runDueSchedules(deps)
        expect(store.schedules.get(connectionId)!.lastError).toMatch(/HTTP 404/)
    })

    test('retries a webhook server error later the same day', async () => {
        linkGitLab('git.one.com')
        const tuesday = Date.parse('2026-10-13T06:30:00Z')

        deps.fetchImpl = async (url, init) =>
            url === WEBHOOK
                ? new Response('busy', { status: 503 })
                : fakeFetch(url, init)
        const warned = vi.spyOn(logger, 'warn').mockImplementation(() => {})

        try {
            await runDueSchedules(deps)
        } finally {
            warned.mockRestore()
        }

        expect(store.schedules.get(connectionId)).toMatchObject({
            dueAt: MONDAY_0930,
            lastError: 'Webhook rejected the message: HTTP 503.',
            nextRunAt: MONDAY_0930 + RETRY_MIN_DELAY_MS,
        })

        deps.fetchImpl = fakeFetch
        clock = MONDAY_0930 + RETRY_MIN_DELAY_MS
        await runDueSchedules(deps)
        expect(posted).toHaveLength(1)
        expect(store.schedules.get(connectionId)).toMatchObject({
            dueAt: null,
            lastError: null,
            nextRunAt: tuesday,
        })
    })

    test('stops retrying once a retry would fall past the catch-up limit', async () => {
        linkGitLab('git.one.com')
        clock = MONDAY_0930 + CATCH_UP_LIMIT_MS / 2
        deps.fetchImpl = async (url, init) =>
            url === WEBHOOK
                ? new Response('busy', { status: 503 })
                : fakeFetch(url, init)
        const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})

        try {
            await runDueSchedules(deps)
        } finally {
            logged.mockRestore()
        }

        expect(store.schedules.get(connectionId)).toMatchObject({
            dueAt: null,
            nextRunAt: Date.parse('2026-10-13T06:30:00Z'),
        })
    })

    test('reports a run that failed for good, not one that will be retried', async () => {
        linkGitLab('git.one.com')
        const captured = vi.mocked(Sentry.captureException)

        captured.mockClear()
        deps.fetchImpl = async (url, init) =>
            url === WEBHOOK
                ? new Response('busy', { status: 503 })
                : fakeFetch(url, init)
        const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})
        const warned = vi.spyOn(logger, 'warn').mockImplementation(() => {})

        try {
            await runDueSchedules(deps)
            expect(captured).not.toHaveBeenCalled()
            clock = MONDAY_0930 + CATCH_UP_LIMIT_MS / 2
            store.schedules.markFailed(connectionId, 'busy', clock, MONDAY_0930)
            await runDueSchedules(deps)
        } finally {
            logged.mockRestore()
            warned.mockRestore()
        }

        expect(captured).toHaveBeenCalledOnce()
        expect(captured.mock.calls[0]?.[1]).toEqual({
            tags: { connectionId },
        })
    })

    test('does not report a login the user has to renew', async () => {
        linkGitLab('git.one.com')
        const captured = vi.mocked(Sentry.captureException)

        captured.mockClear()

        deps.freshAccessToken = async () => {
            throw new AccountError('The login has expired. Reconnect.')
        }

        await runDueSchedules(deps)
        expect(captured).not.toHaveBeenCalled()
    })

    test('runs again a run whose server stopped before it finished', async () => {
        linkGitLab('git.one.com')
        store.schedules.claim(
            connectionId,
            MONDAY_0930,
            MONDAY_0930 + RETRY_MIN_DELAY_MS,
            MONDAY_0930
        )
        clock = MONDAY_0930 + RETRY_MIN_DELAY_MS
        await runDueSchedules(deps)
        expect(posted).toHaveLength(1)
    })

    test('records a missing webhook', async () => {
        linkGitLab('git.one.com')
        store.connections.setWebhook(connectionId, undefined)
        await runDueSchedules(deps)
        expect(store.schedules.get(connectionId)!.lastError).toMatch(
            /No webhook/
        )
    })

    test('posts the accounts that worked and names the one that failed', async () => {
        linkGitLab('git.one.com')
        linkGitLab('git.bad.com')
        deps.fetchImpl = async (url, init) =>
            url.startsWith('https://git.bad.com/')
                ? new Response('down', { status: 500 })
                : fakeFetch(url, init)

        const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})

        try {
            await runDueSchedules(deps)
            const line = logged.mock.calls.flat().join(' ')

            expect(line).toContain(connectionId)
            expect(line).toContain('gitlab · git.bad.com · ilker')
            expect(line).toContain('git.bad.com returned 500')
        } finally {
            logged.mockRestore()
        }

        expect(posted).toHaveLength(1)
        expect(posted[0]).toContain('gitlab · git.one.com · ilker')

        expect(posted[0]).toContain('Could not read this account right now.')
        expect(posted[0]).not.toContain('500')
        const schedule = store.schedules.get(connectionId)!

        expect(schedule.lastError).toBeNull()
        expect(schedule.lastSentAt).toBe(MONDAY_0930)
        expect(schedule.lastWarning).toBe('1 of 2 accounts could not be read.')
    })

    test('a clean run clears an earlier warning', async () => {
        linkGitLab('git.one.com')
        store.schedules.markSent(connectionId, 1, MONDAY_0930, 'old warning')
        await runDueSchedules(deps)
        expect(store.schedules.get(connectionId)!.lastWarning).toBeNull()
    })

    test('records a failure when no account could be read', async () => {
        linkGitLab('git.bad.com')
        deps.fetchImpl = async (url, init) =>
            url.startsWith('https://git.bad.com/')
                ? new Response('down', { status: 500 })
                : fakeFetch(url, init)
        await runDueSchedules(deps)

        expect(posted).toHaveLength(0)
        expect(store.schedules.get(connectionId)).toMatchObject({
            lastError: 'No linked account could be read.',
            nextRunAt: MONDAY_0930 + RETRY_MIN_DELAY_MS,
        })
    })

    test('records an expired login as the reason when every account has one', async () => {
        linkGitLab('git.one.com')

        deps.freshAccessToken = async () => {
            throw new AccountError('The login has expired. Reconnect.')
        }

        await runDueSchedules(deps)
        expect(store.schedules.get(connectionId)!.lastError).toMatch(/expired/)
    })

    test('advances and records a schedule whose next run cannot be found', async () => {
        linkGitLab('git.one.com')
        store.schedules.set(
            connectionId,
            { ...WEEKDAYS_0930, timezone: 'Mars/Olympus' },
            MONDAY_0930
        )
        const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})

        try {
            await runDueSchedules(deps)
            expect(logged.mock.calls.flat().join(' ')).toContain(
                'retrying in 24 h'
            )
        } finally {
            logged.mockRestore()
        }

        const schedule = store.schedules.get(connectionId)!

        expect(schedule.lastError).toBeTruthy()
        expect(schedule.nextRunAt).toBeGreaterThan(MONDAY_0930)
    })

    test('stops a run that passes its deadline and retries it later', async () => {
        linkGitLab('git.one.com')
        deps.scheduleDeadlineMs = 50
        deps.fetchImpl = (url, init) =>
            url.startsWith('https://git.one.com/api/v4/user')
                ? fakeFetch(url, init)
                : new Promise((_resolve, reject) => {
                      const abort = () =>
                          reject(new Error('aborted by the deadline'))

                      if (init?.signal?.aborted) {
                          abort()
                      }

                      init?.signal?.addEventListener('abort', abort)
                  })
        const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})
        const warned = vi.spyOn(logger, 'warn').mockImplementation(() => {})

        try {
            await runDueSchedules(deps)
            expect(warned.mock.calls.flat().join(' ')).toContain(
                `schedule ${connectionId} failed, retrying in 60 s`
            )
        } finally {
            logged.mockRestore()
            warned.mockRestore()
        }

        expect(posted).toHaveLength(0)
        expect(store.schedules.get(connectionId)).toMatchObject({
            lastError: 'The run took longer than 0.05 s and was stopped.',
            nextRunAt: MONDAY_0930 + RETRY_MIN_DELAY_MS,
        })
    })
})

describe('startScheduler', () => {
    test('stopping waits for the run in flight', async () => {
        store.connections.setWebhook(connectionId, {
            kind: 'slack',
            url: WEBHOOK,
        })
        store.schedules.set(connectionId, WEEKDAYS_0930, MONDAY_0930)
        linkGitLab('git.one.com')

        let release = () => {}

        let started = () => {}

        const running = new Promise<void>(resolve => (started = resolve))

        deps.fetchImpl = async (url, init) => {
            if (url === WEBHOOK) {
                started()
                await new Promise<void>(resolve => (release = resolve))
            }

            return fakeFetch(url, init)
        }

        const stop = startScheduler(deps, 5)

        await running

        let stopped = false
        const stopping = stop().then(() => (stopped = true))

        await Bun.sleep(20)
        expect(stopped).toBe(false)

        release()
        await stopping
        expect(posted).toHaveLength(1)
    })

    test('a failing tick is logged, not left as an unhandled rejection', async () => {
        const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})
        const listDue = vi
            .spyOn(store.schedules, 'listDue')
            .mockImplementation(() => {
                throw new Error('SQLITE_BUSY')
            })

        try {
            const stop = startScheduler(deps, 5)

            await Bun.sleep(30)
            await stop()
            expect(logged.mock.calls.flat().join(' ')).toContain(
                'scheduler tick failed: SQLITE_BUSY'
            )
        } finally {
            listDue.mockRestore()
            logged.mockRestore()
        }
    })

    test('stopping does not start the due schedules still waiting for a slot', async () => {
        const ids = [
            connectionId,
            ...['b', 'c', 'd', 'e'].map(
                pending => startConnection(store, 0, pending).connectionId
            ),
        ]

        for (const [index, id] of ids.entries()) {
            store.connections.setWebhook(id, { kind: 'slack', url: WEBHOOK })
            store.schedules.set(id, WEEKDAYS_0930, MONDAY_0930)
            store.accounts.add({
                accessToken: 'glpat',
                connectionId: id,
                expiresAt: null,
                host: `git.${String(index)}.com`,
                provider: 'gitlab',
                refreshToken: null,
                source: 'pat',
                username: 'ilker',
            })
        }

        let started = () => {}

        const running = new Promise<void>(resolve => (started = resolve))
        const hosts = new Set<string>()

        deps.fetchImpl = (url, init) => {
            if (url.includes('/merge_requests')) {
                hosts.add(new URL(url).host)
                started()

                return new Promise((_resolve, reject) => {
                    const abort = () => reject(new Error('stopped'))

                    if (init?.signal?.aborted) {
                        abort()
                    }

                    init?.signal?.addEventListener('abort', abort)
                })
            }

            return fakeFetch(url, init)
        }

        const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})

        try {
            const stop = startScheduler(deps, 5)

            await running
            await stop()
            expect(hosts.size).toBeLessThan(ids.length)
            expect(posted).toHaveLength(0)
        } finally {
            logged.mockRestore()
        }

        expect(posted).toHaveLength(0)
        const due = store.schedules.listDue(clock).map(s => s.connectionId)

        expect(due).toHaveLength(1)
    })
})
