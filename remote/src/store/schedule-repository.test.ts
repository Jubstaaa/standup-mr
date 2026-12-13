import { randomBytes } from 'node:crypto'
import { beforeEach, describe, expect, test } from 'vitest'

import type { ScheduleSettings } from './store.types'

import { Store } from './store'
import { startConnection } from './store.fixtures'

const SETTINGS: ScheduleSettings = {
    days: '1-5',
    time: '09:00',
    timezone: 'Europe/Istanbul',
}

let store: Store
let connectionId: string

beforeEach(() => {
    store = new Store(':memory:', randomBytes(32))
    connectionId = startConnection(store).connectionId
    store.schedules.set(connectionId, SETTINGS, 100)
})

describe('ScheduleRepository', () => {
    test('claims a due run once, then only for the run it now holds', () => {
        expect(store.schedules.claim(connectionId, 100, 200, 100)).toBe(true)
        expect(store.schedules.claim(connectionId, 100, 200, 100)).toBe(false)
        expect(store.schedules.get(connectionId)).toMatchObject({
            dueAt: 100,
            nextRunAt: 200,
        })
        expect(store.schedules.claim(connectionId, 200, 300, 100)).toBe(true)
    })

    test('stores the settings and the next run', () => {
        expect(store.schedules.get(connectionId)).toEqual({
            ...SETTINGS,
            connectionId,
            dueAt: null,
            lastError: null,
            lastSentAt: null,
            lastWarning: null,
            nextRunAt: 100,
        })
    })

    test('lists only the schedules that are due, soonest first', () => {
        const other = startConnection(store, 0, 'other').connectionId

        store.schedules.set(other, SETTINGS, 50)
        expect(store.schedules.listDue(100).map(s => s.connectionId)).toEqual([
            other,
            connectionId,
        ])
        expect(store.schedules.listDue(99).map(s => s.connectionId)).toEqual([
            other,
        ])
    })

    test('records a failure and clears it on success', () => {
        store.schedules.markFailed(connectionId, 'boom', 200)
        expect(store.schedules.get(connectionId)).toMatchObject({
            lastError: 'boom',
            nextRunAt: 200,
        })
        store.schedules.markSent(connectionId, 250, 300, null)
        expect(store.schedules.get(connectionId)).toMatchObject({
            lastError: null,
            lastSentAt: 250,
            nextRunAt: 300,
        })
    })

    test('keeps the original due time of a run waiting for a retry', () => {
        store.schedules.claim(connectionId, 100, 160, 100)
        store.schedules.markFailed(connectionId, 'busy', 130, 100)
        expect(store.schedules.get(connectionId)).toMatchObject({
            dueAt: 100,
            lastError: 'busy',
            nextRunAt: 130,
        })
        store.schedules.markSent(connectionId, 140, 300, null)
        expect(store.schedules.get(connectionId)!.dueAt).toBeNull()
    })

    test('changing the settings clears the last error', () => {
        store.schedules.markFailed(connectionId, 'boom', 200)
        store.schedules.set(connectionId, { ...SETTINGS, time: '10:00' }, 400)
        expect(store.schedules.get(connectionId)).toMatchObject({
            lastError: null,
            nextRunAt: 400,
            time: '10:00',
        })
    })

    test('deletes the schedule', () => {
        store.schedules.delete(connectionId)
        expect(store.schedules.get(connectionId)).toBeUndefined()
    })
})
