import type { Database } from 'bun:sqlite'

import type { Schedule, ScheduleSettings } from './store.types'

interface ScheduleRow {
    connection_id: string
    days: string
    last_error: null | string
    last_sent_at: null | number
    last_warning: null | string
    next_run_at: number
    time: string
    timezone: string
}

export class ScheduleRepository {
    constructor(private readonly db: Database) {}

    claim(connectionId: string, due: number, nextRunAt: number): boolean {
        return (
            this.db
                .query(
                    'UPDATE schedules SET next_run_at = ? WHERE connection_id = ? AND next_run_at = ?'
                )
                .run(nextRunAt, connectionId, due).changes === 1
        )
    }

    delete(connectionId: string): void {
        this.db
            .query('DELETE FROM schedules WHERE connection_id = ?')
            .run(connectionId)
    }

    get(connectionId: string): Schedule | undefined {
        const row = this.db
            .query<ScheduleRow, [string]>(
                'SELECT * FROM schedules WHERE connection_id = ?'
            )
            .get(connectionId)
        return row ? toSchedule(row) : undefined
    }

    listDue(now: number): Schedule[] {
        return this.db
            .query<ScheduleRow, [number]>(
                'SELECT * FROM schedules WHERE next_run_at <= ? ORDER BY next_run_at'
            )
            .all(now)
            .map(toSchedule)
    }

    markFailed(connectionId: string, error: string, nextRunAt: number): void {
        this.db
            .query(
                'UPDATE schedules SET last_error = ?, next_run_at = ? WHERE connection_id = ?'
            )
            .run(error, nextRunAt, connectionId)
    }

    markSent(
        connectionId: string,
        sentAt: number,
        nextRunAt: number,
        warning: null | string
    ): void {
        this.db
            .query(
                `UPDATE schedules SET last_sent_at = ?, last_error = NULL,
                 last_warning = ?, next_run_at = ? WHERE connection_id = ?`
            )
            .run(sentAt, warning, nextRunAt, connectionId)
    }

    set(
        connectionId: string,
        settings: ScheduleSettings,
        nextRunAt: number
    ): void {
        this.db
            .query(
                `INSERT INTO schedules (connection_id, time, timezone, days, next_run_at)
                 VALUES (?, ?, ?, ?, ?)
                 ON CONFLICT (connection_id) DO UPDATE SET
                 time = excluded.time, timezone = excluded.timezone, days = excluded.days,
                 next_run_at = excluded.next_run_at, last_error = NULL`
            )
            .run(
                connectionId,
                settings.time,
                settings.timezone,
                settings.days,
                nextRunAt
            )
    }
}

function toSchedule(row: ScheduleRow): Schedule {
    return {
        connectionId: row.connection_id,
        days: row.days,
        lastError: row.last_error,
        lastSentAt: row.last_sent_at,
        lastWarning: row.last_warning,
        nextRunAt: row.next_run_at,
        time: row.time,
        timezone: row.timezone,
    }
}
