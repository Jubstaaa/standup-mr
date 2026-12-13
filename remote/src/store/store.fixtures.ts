import { Database } from 'bun:sqlite'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { PendingConnect } from './store.types'

import { Store } from './store'

export const BROWSER_SECRET = 'browser-secret'
const OAUTH_QUERY =
    'client_id=claude&redirect_uri=https%3A%2F%2Fclaude.ai%2Fapi%2Fmcp%2Fauth_callback&state=xyz&sig=signed'

interface StoreOnDisk {
    cleanup: () => void
    db: Database
    key: Buffer
    path: string
    store: Store
}

export function startConnection(
    store: Store,
    now = 0,
    pendingId = 'pending'
): PendingConnect {
    const connectionId = `user-${pendingId}`

    store.connections.ensure(connectionId, now)

    return store.pending.create(
        {
            browserSecret: BROWSER_SECRET,
            connectionId,
            oauthQuery: OAUTH_QUERY,
            pendingId,
        },
        now
    )
}

const opened: StoreOnDisk[] = []

export function openStoreOnDisk(): StoreOnDisk {
    const dir = mkdtempSync(join(tmpdir(), 'standup-store-'))
    const path = join(dir, 'db')
    const key = randomBytes(32)
    const store = new Store(path, key)
    const db = new Database(path, { strict: true })

    const cleanup = () => {
        db.close()
        store.close()
        rmSync(dir, { force: true, recursive: true })
    }

    const onDisk = { cleanup, db, key, path, store }

    opened.push(onDisk)

    return onDisk
}

export function removeStoresOnDisk(): void {
    for (const onDisk of opened.splice(0)) {
        onDisk.cleanup()
    }
}
