import { Database } from 'bun:sqlite'
import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { drizzle } from 'drizzle-orm/bun-sqlite'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { logger } from '../logger/logger'
import { legacyDatabase } from './legacy.fixtures'
import { isCurrent, migrate } from './migrations'

const APP_TABLES = [
    'accounts',
    'connection_instances',
    'connections',
    'pending',
    'schedules',
]

function count(sqlite: Database, table: string): number {
    return (
        sqlite
            .query<{ n: number }, []>(`SELECT COUNT(*) AS n FROM ${table}`)
            .get()?.n ?? 0
    )
}

function run(sqlite: Database, folder?: string): void {
    migrate(sqlite, drizzle({ client: sqlite }), folder)
}

function shape(sqlite: Database, table: string) {
    const columns = sqlite
        .query<{ name: string; notnull: number; pk: number; type: string }, []>(
            `PRAGMA table_info(${table})`
        )
        .all()
        .map(({ name, notnull, pk, type }) => ({
            name,
            notnull: pk > 0 ? 1 : notnull,
            pk,
            type: type.toUpperCase(),
        }))
        .sort((a, b) => a.name.localeCompare(b.name))
    const keys = sqlite
        .query<
            { from: string; on_delete: string; table: string; to: string },
            []
        >(`PRAGMA foreign_key_list(${table})`)
        .all()
        .map(({ from, on_delete, table: parent, to }) => ({
            from,
            on_delete,
            parent,
            to,
        }))
    const indexes = sqlite
        .query<{ name: string; unique: number }, []>(
            `PRAGMA index_list(${table})`
        )
        .all()
        .map(index => ({
            columns: sqlite
                .query<{ name: string }, []>(`PRAGMA index_info(${index.name})`)
                .all()
                .map(column => column.name)
                .join(','),
            unique: index.unique,
        }))
        .filter(
            (index, at, all) =>
                all.findIndex(
                    other =>
                        other.columns === index.columns &&
                        other.unique === index.unique
                ) === at
        )
        .sort((a, b) => a.columns.localeCompare(b.columns))
    return { columns, indexes, keys }
}

function tables(sqlite: Database): string[] {
    return sqlite
        .query<{ name: string }, []>(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_\\_%' ESCAPE '\\' ORDER BY name"
        )
        .all()
        .map(row => row.name)
}

const folders: string[] = []

function migrationsFolder(statements: string): string {
    const folder = mkdtempSync(join(tmpdir(), 'standup-migrations-'))
    folders.push(folder)
    mkdirSync(join(folder, 'meta'))
    writeFileSync(
        join(folder, 'meta', '_journal.json'),
        JSON.stringify({
            dialect: 'sqlite',
            entries: [
                {
                    breakpoints: true,
                    idx: 0,
                    tag: '0000_test',
                    version: '6',
                    when: Date.now() + 60_000,
                },
            ],
            version: '7',
        })
    )
    writeFileSync(join(folder, '0000_test.sql'), statements)
    return folder
}

afterEach(() => {
    for (const folder of folders.splice(0)) {
        rmSync(folder, { force: true, recursive: true })
    }
})

describe('migrate', () => {
    test('brings a fresh database to the latest schema', () => {
        const db = new Database(':memory:')
        run(db)
        expect(tables(db)).toEqual(APP_TABLES)
        expect(isCurrent(db)).toBe(true)
    })

    test('builds the same tables, keys and indexes as the last legacy version', () => {
        const fresh = new Database(':memory:')
        run(fresh)
        const legacy = legacyDatabase(5)
        for (const table of APP_TABLES) {
            expect(shape(fresh, table)).toEqual(shape(legacy, table))
        }
    })

    test('adopts a legacy version 5 database without losing rows', () => {
        const db = legacyDatabase(5)
        db.run(`
            INSERT INTO connections (id, created_at, last_used_at) VALUES ('live', 1, 2);
            INSERT INTO accounts (id, connection_id, provider, host, username, source, access_token)
            VALUES ('a', 'live', 'github', 'github.com', 'dev', 'pat', 'sealed');
            INSERT INTO schedules (connection_id, time, timezone, days, next_run_at)
            VALUES ('live', '09:00', 'UTC', '1-5', 3);
        `)

        run(db)

        expect(count(db, 'connections')).toBe(1)
        expect(count(db, 'accounts')).toBe(1)
        expect(count(db, 'schedules')).toBe(1)
        expect(isCurrent(db)).toBe(true)
    })

    test('keeps what the previous release reads, so it can still be rolled back to', () => {
        const db = legacyDatabase(5)
        run(db)
        expect(
            db.query<{ user_version: number }, []>('PRAGMA user_version').get()
        ).toEqual({ user_version: 5 })
        expect(tables(db)).toContain('instances')
    })

    for (const version of [0, 1, 3] as const) {
        test(`starts a legacy version ${version} database clean, as the last legacy migration did`, () => {
            const db = legacyDatabase(version)
            db.run(`
                INSERT INTO connections (id, created_at, last_used_at) VALUES ('old', 1, 1);
                INSERT INTO instances (kind, host, client_id, client_secret, created_at)
                VALUES ('gitlab', 'git.example.com', 'kept', 'sealed', 1);
            `)
            const warned = spyOn(logger, 'warn').mockImplementation(() => {})
            try {
                run(db)
                expect(String(warned.mock.calls[0])).toContain(
                    `schema version ${version}`
                )
            } finally {
                warned.mockRestore()
            }

            expect(tables(db)).toEqual([...APP_TABLES, 'instances'].sort())
            expect(count(db, 'connections')).toBe(0)
            expect(count(db, 'instances')).toBe(1)
            expect(shape(db, 'pending')).toEqual(
                shape(legacyDatabase(5), 'pending')
            )
        })
    }

    test('is a no-op when the database is already current', () => {
        const db = new Database(':memory:')
        run(db)
        db.query(
            'INSERT INTO connections (id, created_at, last_used_at) VALUES (?, ?, ?)'
        ).run('live', 1, 2)
        run(db)
        expect(count(db, 'connections')).toBe(1)
        expect(count(db, '__drizzle_migrations')).toBe(1)
    })

    test('rebuilds a parent table without cascading into its children', () => {
        const db = new Database(':memory:')
        run(db)
        db.run('PRAGMA foreign_keys = ON')
        db.run(`
            INSERT INTO connections (id, created_at, last_used_at) VALUES ('live', 1, 2);
            INSERT INTO accounts (id, connection_id, provider, host, username, source, access_token)
            VALUES ('a', 'live', 'github', 'github.com', 'dev', 'pat', 'sealed');
        `)

        run(
            db,
            migrationsFolder(`PRAGMA foreign_keys=OFF;
--> statement-breakpoint
CREATE TABLE __new_connections (
    id text PRIMARY KEY NOT NULL,
    created_at integer NOT NULL,
    activated_at integer,
    last_used_at integer NOT NULL,
    webhook text
);
--> statement-breakpoint
INSERT INTO __new_connections SELECT id, created_at, activated_at, last_used_at, webhook FROM connections;
--> statement-breakpoint
DROP TABLE connections;
--> statement-breakpoint
ALTER TABLE __new_connections RENAME TO connections;
--> statement-breakpoint
PRAGMA foreign_keys=ON;`)
        )

        expect(count(db, 'accounts')).toBe(1)
        expect(
            db.query<{ foreign_keys: number }, []>('PRAGMA foreign_keys').get()
        ).toEqual({ foreign_keys: 1 })
    })

    test('fails loudly when a migration leaves a broken reference', () => {
        const db = new Database(':memory:')
        run(db)
        expect(() =>
            run(
                db,
                migrationsFolder(
                    `INSERT INTO accounts (id, connection_id, provider, host, username, source, access_token)
                     VALUES ('a', 'missing', 'github', 'github.com', 'dev', 'pat', 'sealed');`
                )
            )
        ).toThrow(/broken foreign key/)
    })

    test('reports a database that is behind the latest migration', () => {
        const db = new Database(':memory:')
        run(db)
        db.run('DELETE FROM __drizzle_migrations')
        expect(isCurrent(db)).toBe(false)
    })
})
