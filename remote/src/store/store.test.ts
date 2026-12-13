import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'

import { Store } from './store'
import {
    CONNECTION_IDLE_MS,
    PENDING_TTL_MS,
    UNVERIFIED_INSTANCE_TTL_MS,
} from './store.constants'
import {
    BROWSER_SECRET,
    openStoreOnDisk,
    removeStoresOnDisk,
    startConnection,
} from './store.fixtures'

let store: Store

beforeEach(() => {
    store = new Store(':memory:', randomBytes(32))
})

afterEach(removeStoresOnDisk)

function activeConnection(now: number, id: string): string {
    const { connectionId } = startConnection(store, now, id)

    store.connections.activate(connectionId, now)
    linkAccount(connectionId)

    return connectionId
}

function linkAccount(connectionId: string) {
    store.accounts.add({
        accessToken: 'ghp',
        connectionId,
        expiresAt: null,
        host: 'github.com',
        provider: 'github',
        refreshToken: null,
        source: 'pat',
        username: 'ilker',
    })
}

describe('Store.purge', () => {
    test('keeps an active connection and everything it owns', () => {
        const connectionId = activeConnection(0, 'active')

        store.purge(PENDING_TTL_MS + 1)
        expect(store.accounts.list(connectionId)).toHaveLength(1)
        expect(store.connections.isActive(connectionId)).toBe(true)
    })

    test('drops a page nobody finished, with its connection', () => {
        const { connectionId } = startConnection(store, 0, 'abandoned')

        linkAccount(connectionId)
        store.purge(PENDING_TTL_MS + 1)
        expect(store.accounts.list(connectionId)).toEqual([])
        expect(
            store.pending.get('abandoned', BROWSER_SECRET, 0)
        ).toBeUndefined()
    })

    test('drops a connection idle past its lifetime', () => {
        const connectionId = activeConnection(0, 'idle')

        store.purge(CONNECTION_IDLE_MS + 1)
        expect(store.accounts.list(connectionId)).toEqual([])
        expect(store.connections.isActive(connectionId)).toBe(false)
    })

    test('drops instances nobody signed in with, keeps verified ones', () => {
        const connectionId = activeConnection(0, 'active')
        const instance = { clientId: 'id', clientSecret: 'secret' }
        const save = (host: string) =>
            store.instances.save(
                connectionId,
                { ...instance, host, kind: 'gitlab' },
                0
            )

        save('a')
        save('b')
        store.instances.markVerified(connectionId, 'gitlab', 'b', 0)
        store.purge(UNVERIFIED_INSTANCE_TTL_MS + 1)
        expect(store.instances.get(connectionId, 'gitlab', 'a')).toBeUndefined()
        expect(store.instances.get(connectionId, 'gitlab', 'b')).toBeDefined()
    })
})

describe('Store.ping', () => {
    test('passes on a database at the latest schema version', () => {
        expect(() => store.ping()).not.toThrow()
    })

    test('fails when the schema is behind the code', () => {
        const { db, store: onDisk } = openStoreOnDisk()

        db.run('DELETE FROM __drizzle_migrations')
        expect(() => onDisk.ping()).toThrow(/schema version/)
    })

    test('fails when a table the code reads is missing', () => {
        const { db, store: onDisk } = openStoreOnDisk()

        db.run('DROP TABLE schedules')
        expect(() => onDisk.ping()).toThrow(/schedules/)
    })

    test('passes on a database a newer release already migrated', () => {
        const { db, key, path } = openStoreOnDisk()

        db.run(
            `INSERT INTO __drizzle_migrations (hash, created_at) VALUES ('newer', ${Date.now() + 60_000})`
        )
        const rolledBack = new Store(path, key)

        try {
            expect(() => rolledBack.ping()).not.toThrow()
        } finally {
            rolledBack.close()
        }
    })

    test('fails once the database is closed', () => {
        store.close()
        expect(() => store.ping()).toThrow()
    })
})
