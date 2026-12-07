import type { Database } from 'bun:sqlite'
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite'

import { migrate as runDrizzleMigrations } from 'drizzle-orm/bun-sqlite/migrator'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { join } from 'node:path'

import { logger } from '../logger/logger'

const MIGRATIONS_FOLDER = join(import.meta.dir, '../../drizzle')

const MIGRATIONS_TABLE = '__drizzle_migrations'

const LAST_LEGACY_VERSION = 5

const LEGACY_TABLES = [
    'accounts',
    'clients',
    'codes',
    'connection_instances',
    'connections',
    'pending',
    'schedules',
    'tokens',
] as const

interface ForeignKeyViolation {
    parent: string
    rowid: number
    table: string
}

export function isCurrent(
    sqlite: Database,
    migrationsFolder: string = MIGRATIONS_FOLDER
): boolean {
    const latest =
        readMigrationFiles({ migrationsFolder }).at(-1)?.folderMillis ?? 0
    if (!tableExists(sqlite, MIGRATIONS_TABLE)) return latest === 0
    const row = sqlite
        .query<{ applied: null | number }, []>(
            `SELECT MAX(created_at) AS applied FROM ${MIGRATIONS_TABLE}`
        )
        .get()
    return (row?.applied ?? 0) >= latest
}

export function migrate(
    sqlite: Database,
    db: BunSQLiteDatabase,
    migrationsFolder: string = MIGRATIONS_FOLDER
): void {
    const enforced = pragma(sqlite, 'foreign_keys') === 1
    sqlite.run('PRAGMA foreign_keys = OFF')
    try {
        retireLegacyRunner(sqlite)
        runDrizzleMigrations(db, { migrationsFolder })
        assertNoDanglingReferences(sqlite)
    } finally {
        if (enforced) sqlite.run('PRAGMA foreign_keys = ON')
    }
}

function assertNoDanglingReferences(sqlite: Database): void {
    const dangling = sqlite
        .query<ForeignKeyViolation, []>('PRAGMA foreign_key_check')
        .all()
    if (dangling.length === 0) return
    const shown = dangling
        .slice(0, 10)
        .map(row => `${row.table} row ${row.rowid} -> ${row.parent}`)
        .join(', ')
    throw new Error(
        `Schema migration left ${dangling.length} rows with a broken foreign key: ${shown}`
    )
}

function pragma(sqlite: Database, name: 'foreign_keys' | 'user_version') {
    const row = sqlite.query<Record<string, number>, []>(`PRAGMA ${name}`).get()
    return row?.[name] ?? 0
}

function retireLegacyRunner(sqlite: Database): void {
    if (tableExists(sqlite, MIGRATIONS_TABLE)) return
    if (!LEGACY_TABLES.some(table => tableExists(sqlite, table))) return

    const version = pragma(sqlite, 'user_version')
    if (version >= LAST_LEGACY_VERSION) return

    sqlite
        .transaction(() => {
            for (const table of LEGACY_TABLES) {
                sqlite.run(`DROP TABLE IF EXISTS ${table}`)
            }
            sqlite.run(`PRAGMA user_version = ${LAST_LEGACY_VERSION}`)
        })
        .immediate()
    logger.warn(
        `schema version ${version} predates the clean start of version ${LAST_LEGACY_VERSION}; stored connections were removed and users connect again`
    )
}

function tableExists(sqlite: Database, name: string): boolean {
    return (
        sqlite
            .query<{ name: string }, [string]>(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?"
            )
            .get(name) !== null
    )
}
