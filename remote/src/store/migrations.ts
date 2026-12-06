import type { Database } from 'bun:sqlite'

import { logger } from '../logger/logger'

export type Migration = ((db: Database) => void) | string

export const MIGRATIONS: readonly Migration[] = [
    `
CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY,
    info TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS connections (
    id TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    activated_at INTEGER,
    last_used_at INTEGER NOT NULL,
    webhook TEXT
);

CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    host TEXT NOT NULL,
    username TEXT NOT NULL,
    source TEXT NOT NULL,
    access_token TEXT NOT NULL,
    refresh_token TEXT,
    expires_at INTEGER,
    UNIQUE (connection_id, provider, host)
);

CREATE TABLE IF NOT EXISTS pending (
    id TEXT PRIMARY KEY,
    browser_hash TEXT NOT NULL,
    upstream_state TEXT,
    upstream_return TEXT,
    finished_redirect TEXT,
    connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    client_id TEXT NOT NULL,
    code_challenge TEXT NOT NULL,
    redirect_uri TEXT NOT NULL,
    resource TEXT,
    scopes TEXT NOT NULL,
    state TEXT,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS codes (
    id TEXT PRIMARY KEY,
    connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    client_id TEXT NOT NULL,
    code_challenge TEXT NOT NULL,
    redirect_uri TEXT NOT NULL,
    resource TEXT,
    scopes TEXT NOT NULL,
    expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tokens (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    client_id TEXT NOT NULL,
    family TEXT NOT NULL,
    resource TEXT,
    scopes TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER
);

CREATE TABLE IF NOT EXISTS instances (
    kind TEXT NOT NULL,
    host TEXT NOT NULL,
    client_id TEXT NOT NULL,
    client_secret TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    verified_at INTEGER,
    PRIMARY KEY (kind, host)
);

CREATE TABLE IF NOT EXISTS schedules (
    connection_id TEXT PRIMARY KEY REFERENCES connections(id) ON DELETE CASCADE,
    time TEXT NOT NULL,
    timezone TEXT NOT NULL,
    days TEXT NOT NULL,
    next_run_at INTEGER NOT NULL,
    last_sent_at INTEGER,
    last_error TEXT
);

CREATE INDEX IF NOT EXISTS tokens_family ON tokens (family);
CREATE INDEX IF NOT EXISTS tokens_connection ON tokens (connection_id);
CREATE INDEX IF NOT EXISTS pending_upstream_state ON pending (upstream_state);
CREATE INDEX IF NOT EXISTS schedules_next_run ON schedules (next_run_at);
`,

    db => {
        db.run(CONNECTION_INSTANCES)
        const skipped =
            db
                .query<{ n: number }, []>(
                    `SELECT COUNT(*) AS n FROM instances WHERE NOT EXISTS (
                 SELECT 1 FROM accounts WHERE accounts.provider = instances.kind
                 AND accounts.host = instances.host AND accounts.source = 'oauth')`
                )
                .get()?.n ?? 0
        if (skipped > 0) {
            logger.error(
                `schema migration 2: ${skipped} self-hosted OAuth app(s) nobody had signed in with were not carried over; they are set up again on the connect page`
            )
        }
    },

    'ALTER TABLE schedules ADD COLUMN last_warning TEXT',

    'ALTER TABLE accounts ADD COLUMN refresh_claimed_until INTEGER',

    `
DELETE FROM accounts;
DELETE FROM schedules;
DELETE FROM connection_instances;
DELETE FROM connections;
DROP TABLE tokens;
DROP TABLE codes;
DROP TABLE pending;
DROP TABLE clients;
CREATE TABLE pending (
    id TEXT PRIMARY KEY,
    browser_hash TEXT NOT NULL,
    connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    oauth_query TEXT NOT NULL,
    finished_redirect TEXT,
    upstream_state TEXT,
    upstream_return TEXT,
    created_at INTEGER NOT NULL
);
CREATE INDEX pending_upstream_state ON pending (upstream_state);
`,
]

const CONNECTION_INSTANCES = `
CREATE TABLE connection_instances (
    connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    host TEXT NOT NULL,
    client_id TEXT NOT NULL,
    client_secret TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    verified_at INTEGER,
    PRIMARY KEY (connection_id, kind, host)
);

INSERT INTO connection_instances
SELECT DISTINCT accounts.connection_id, instances.kind, instances.host,
    instances.client_id, instances.client_secret, instances.created_at,
    instances.verified_at
FROM instances
JOIN accounts ON accounts.provider = instances.kind
    AND accounts.host = instances.host AND accounts.source = 'oauth';
`

interface ForeignKeyViolation {
    parent: string
    rowid: number
    table: string
}

class MigrationError extends Error {}

export function migrate(db: Database, migrations: readonly Migration[]): void {
    const enforced = foreignKeysEnabled(db)
    db.run('PRAGMA foreign_keys = OFF')
    try {
        db.transaction(() => {
            const current = schemaVersion(db)
            const pending = migrations.slice(current)
            pending.forEach((migration, offset) => {
                const version = current + offset + 1
                try {
                    if (typeof migration === 'string') db.run(migration)
                    else migration(db)
                } catch (cause) {
                    throw new MigrationError(
                        `Schema migration ${version} failed`,
                        { cause }
                    )
                }
                db.run(`PRAGMA user_version = ${version}`)
            })
            if (pending.length > 0) assertNoDanglingReferences(db)
        }).immediate()
    } catch (error) {
        if (error instanceof MigrationError) throw error

        throw new Error('Could not lock the database to migrate it', {
            cause: error,
        })
    } finally {
        if (enforced) db.run('PRAGMA foreign_keys = ON')
    }
}

export function schemaVersion(db: Database): number {
    const row = db
        .query<{ user_version: number }, []>('PRAGMA user_version')
        .get()
    return row?.user_version ?? 0
}

function assertNoDanglingReferences(db: Database): void {
    const dangling = db
        .query<ForeignKeyViolation, []>('PRAGMA foreign_key_check')
        .all()
    if (dangling.length === 0) return
    const shown = dangling
        .slice(0, 10)
        .map(row => `${row.table} row ${row.rowid} -> ${row.parent}`)
        .join(', ')
    throw new MigrationError(
        `Schema migration left ${dangling.length} rows with a broken foreign key: ${shown}`
    )
}

function foreignKeysEnabled(db: Database): boolean {
    const row = db
        .query<{ foreign_keys: number }, []>('PRAGMA foreign_keys')
        .get()
    return row?.foreign_keys === 1
}
