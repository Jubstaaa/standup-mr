import { Database } from 'bun:sqlite'
import { and, isNotNull, isNull, lt } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/bun-sqlite'

import type { StoreDb } from './store.types'

import { AccountRepository } from './account-repository'
import { ConnectionRepository } from './connection-repository'
import { InstanceRepository } from './instance-repository'
import { isCurrent, migrate } from './migrations'
import { PendingRepository } from './pending-repository'
import { ScheduleRepository } from './schedule-repository'
import {
    accounts,
    connectionInstances,
    connections,
    pending,
    schedules,
} from './schema'
import {
    CONNECTION_IDLE_MS,
    PENDING_TTL_MS,
    UNVERIFIED_INSTANCE_TTL_MS,
} from './store.constants'

const TABLES = [
    accounts,
    connectionInstances,
    connections,
    pending,
    schedules,
] as const

export class Store {
    readonly accounts: AccountRepository
    readonly connections: ConnectionRepository
    readonly instances: InstanceRepository
    readonly pending: PendingRepository
    readonly schedules: ScheduleRepository
    private readonly db: StoreDb
    private readonly sqlite: Database

    constructor(path: string, key: Buffer) {
        this.sqlite = new Database(path, { create: true, strict: true })
        this.sqlite.run('PRAGMA busy_timeout = 5000')
        this.sqlite.run('PRAGMA journal_mode = WAL')
        this.db = drizzle({ casing: 'snake_case', client: this.sqlite })
        migrate(this.sqlite, this.db)
        this.sqlite.run('PRAGMA foreign_keys = ON')
        this.accounts = new AccountRepository(this.db, key)
        this.connections = new ConnectionRepository(this.db, key)
        this.instances = new InstanceRepository(this.db, key)
        this.pending = new PendingRepository(this.db, key)
        this.schedules = new ScheduleRepository(this.db)
    }

    close(): void {
        this.sqlite.close()
    }

    ping(): void {
        if (!isCurrent(this.sqlite)) {
            throw new Error(
                'Database schema version is behind the latest migration.'
            )
        }

        for (const table of TABLES) {
            this.db.select().from(table).limit(1).get()
        }
    }

    purge(now: number): void {
        this.db.transaction(tx => {
            tx.delete(connections)
                .where(
                    and(
                        isNull(connections.activatedAt),
                        lt(connections.createdAt, now - PENDING_TTL_MS)
                    )
                )
                .run()
            tx.delete(connections)
                .where(
                    and(
                        isNotNull(connections.activatedAt),
                        lt(connections.lastUsedAt, now - CONNECTION_IDLE_MS)
                    )
                )
                .run()
            tx.delete(pending)
                .where(lt(pending.createdAt, now - PENDING_TTL_MS))
                .run()
            tx.delete(connectionInstances)
                .where(
                    and(
                        isNull(connectionInstances.verifiedAt),
                        lt(
                            connectionInstances.createdAt,
                            now - UNVERIFIED_INSTANCE_TTL_MS
                        )
                    )
                )
                .run()
        })
    }
}
