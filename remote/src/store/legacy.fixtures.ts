import { Database } from 'bun:sqlite'

const CONNECTIONS = `CREATE TABLE connections (
    id TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    activated_at INTEGER,
    last_used_at INTEGER NOT NULL,
    webhook TEXT
);`

const INSTANCES = `CREATE TABLE instances (
    kind TEXT NOT NULL,
    host TEXT NOT NULL,
    client_id TEXT NOT NULL,
    client_secret TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    verified_at INTEGER,
    PRIMARY KEY (kind, host)
);`

const VERSION_1 = `${CONNECTIONS}
${INSTANCES}
CREATE TABLE clients (id TEXT PRIMARY KEY, info TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE accounts (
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
CREATE TABLE tokens (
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
CREATE TABLE pending (
    id TEXT PRIMARY KEY,
    browser_hash TEXT NOT NULL,
    connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    client_id TEXT NOT NULL,
    scopes TEXT NOT NULL,
    created_at INTEGER NOT NULL
);`

const VERSION_5 = `${CONNECTIONS}
${INSTANCES}
CREATE TABLE accounts (
    id TEXT PRIMARY KEY,
    connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    host TEXT NOT NULL,
    username TEXT NOT NULL,
    source TEXT NOT NULL,
    access_token TEXT NOT NULL,
    refresh_token TEXT,
    expires_at INTEGER, refresh_claimed_until INTEGER,
    UNIQUE (connection_id, provider, host)
);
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
CREATE TABLE schedules (
    connection_id TEXT PRIMARY KEY REFERENCES connections(id) ON DELETE CASCADE,
    time TEXT NOT NULL,
    timezone TEXT NOT NULL,
    days TEXT NOT NULL,
    next_run_at INTEGER NOT NULL,
    last_sent_at INTEGER,
    last_error TEXT
, last_warning TEXT);
CREATE INDEX pending_upstream_state ON pending (upstream_state);
CREATE INDEX schedules_next_run ON schedules (next_run_at);`

export function legacyDatabase(version: 0 | 1 | 3 | 5): Database {
    const db = new Database(':memory:')
    db.run(version === 5 ? VERSION_5 : VERSION_1)
    db.run(`PRAGMA user_version = ${version}`)
    return db
}
