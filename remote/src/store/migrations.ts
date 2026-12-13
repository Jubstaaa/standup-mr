import type { Database } from 'bun:sqlite'
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite'

import { migrate as runDrizzleMigrations } from 'drizzle-orm/bun-sqlite/migrator'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { join } from 'node:path'

const MIGRATIONS_FOLDER = join(import.meta.dirname, '../../drizzle')

const MIGRATIONS_TABLE = '__drizzle_migrations'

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

    if (!tableExists(sqlite, MIGRATIONS_TABLE)) {
        return latest === 0
    }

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
        runDrizzleMigrations(db, { migrationsFolder })
        assertNoDanglingReferences(sqlite)
    } finally {
        if (enforced) {
            sqlite.run('PRAGMA foreign_keys = ON')
        }
    }
}

function assertNoDanglingReferences(sqlite: Database): void {
    const dangling = sqlite
        .query<ForeignKeyViolation, []>('PRAGMA foreign_key_check')
        .all()

    if (dangling.length === 0) {
        return
    }

    const shown = dangling
        .slice(0, 10)
        .map(row => `${row.table} row ${row.rowid} -> ${row.parent}`)
        .join(', ')

    throw new Error(
        `Schema migration left ${dangling.length} rows with a broken foreign key: ${shown}`
    )
}

function pragma(sqlite: Database, name: 'foreign_keys') {
    const row = sqlite.query<Record<string, number>, []>(`PRAGMA ${name}`).get()

    return row?.[name] ?? 0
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
