import { Database } from 'bun:sqlite'

import { AccountRepository } from './account-repository'
import { ConnectionRepository } from './connection-repository'
import { InstanceRepository } from './instance-repository'
import { migrate, MIGRATIONS, schemaVersion } from './migrations'
import { PendingRepository } from './pending-repository'
import { ScheduleRepository } from './schedule-repository'
import {
    CONNECTION_IDLE_MS,
    PENDING_TTL_MS,
    UNVERIFIED_INSTANCE_TTL_MS,
} from './store.constants'

const TABLES = [
    'accounts',
    'connection_instances',
    'connections',
    'instances',
    'pending',
    'schedules',
] as const

export class Store {
    readonly accounts: AccountRepository
    readonly connections: ConnectionRepository
    readonly db: Database
    readonly instances: InstanceRepository
    readonly pending: PendingRepository
    readonly schedules: ScheduleRepository

    constructor(path: string, key: Buffer) {
        this.db = new Database(path, { create: true, strict: true })

        this.db.run('PRAGMA busy_timeout = 5000')
        this.db.run('PRAGMA journal_mode = WAL')
        migrate(this.db, MIGRATIONS)
        this.db.run('PRAGMA foreign_keys = ON')
        this.accounts = new AccountRepository(this.db, key)
        this.connections = new ConnectionRepository(this.db, key)
        this.instances = new InstanceRepository(this.db, key)
        this.pending = new PendingRepository(this.db, key)
        this.schedules = new ScheduleRepository(this.db)
    }

    close(): void {
        this.db.close()
    }

    ping(): void {
        const version = schemaVersion(this.db)
        if (version < MIGRATIONS.length) {
            throw new Error(
                `Database schema version ${version} is behind ${MIGRATIONS.length}.`
            )
        }
        for (const table of TABLES) {
            this.db.query(`SELECT 1 FROM ${table} LIMIT 1`).get()
        }
    }

    purge(now: number): void {
        this.db.transaction(() => {
            this.db
                .query(
                    'DELETE FROM connections WHERE activated_at IS NULL AND created_at < ?'
                )
                .run(now - PENDING_TTL_MS)
            this.db
                .query(
                    'DELETE FROM connections WHERE activated_at IS NOT NULL AND last_used_at < ?'
                )
                .run(now - CONNECTION_IDLE_MS)
            this.db
                .query('DELETE FROM pending WHERE created_at < ?')
                .run(now - PENDING_TTL_MS)
            this.db
                .query(
                    'DELETE FROM connection_instances WHERE verified_at IS NULL AND created_at < ?'
                )
                .run(now - UNVERIFIED_INSTANCE_TTL_MS)
        })()
    }
}
