import { and, asc, eq, lte } from 'drizzle-orm'

import type { Schedule, ScheduleSettings, StoreDb } from './store.types'

import { schedules } from './schema'

export class ScheduleRepository {
    constructor(private readonly db: StoreDb) {}

    claim(
        connectionId: string,
        due: number,
        leaseUntil: number,
        dueAt: number
    ): boolean {
        const claimed = this.db
            .update(schedules)
            .set({ dueAt, nextRunAt: leaseUntil })
            .where(
                and(
                    eq(schedules.connectionId, connectionId),
                    eq(schedules.nextRunAt, due)
                )
            )
            .returning({ connectionId: schedules.connectionId })
            .all()

        return claimed.length === 1
    }

    delete(connectionId: string): void {
        this.db
            .delete(schedules)
            .where(eq(schedules.connectionId, connectionId))
            .run()
    }

    get(connectionId: string): Schedule | undefined {
        return this.db
            .select()
            .from(schedules)
            .where(eq(schedules.connectionId, connectionId))
            .get()
    }

    listDue(now: number): Schedule[] {
        return this.db
            .select()
            .from(schedules)
            .where(lte(schedules.nextRunAt, now))
            .orderBy(asc(schedules.nextRunAt))
            .all()
    }

    markFailed(
        connectionId: string,
        error: string,
        nextRunAt: number,
        retryOf: null | number = null
    ): void {
        this.db
            .update(schedules)
            .set({ dueAt: retryOf, lastError: error, nextRunAt })
            .where(eq(schedules.connectionId, connectionId))
            .run()
    }

    markSent(
        connectionId: string,
        sentAt: number,
        nextRunAt: number,
        warning: null | string
    ): void {
        this.db
            .update(schedules)
            .set({
                dueAt: null,
                lastError: null,
                lastSentAt: sentAt,
                lastWarning: warning,
                nextRunAt,
            })
            .where(eq(schedules.connectionId, connectionId))
            .run()
    }

    set(
        connectionId: string,
        settings: ScheduleSettings,
        nextRunAt: number
    ): void {
        const values = {
            days: settings.days,
            dueAt: null,
            lastError: null,
            nextRunAt,
            time: settings.time,
            timezone: settings.timezone,
        }

        this.db
            .insert(schedules)
            .values({ ...values, connectionId })
            .onConflictDoUpdate({ set: values, target: schedules.connectionId })
            .run()
    }
}
