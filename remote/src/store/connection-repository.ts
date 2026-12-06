import type { Database } from 'bun:sqlite'

import { WEBHOOK_KINDS } from '@standup/remote-api'
import { z } from 'zod'

import type { Webhook } from './store.types'

import { open, seal } from '../crypto/crypto'
import { parseStored } from './stored-json'

const webhookSchema = z.object({
    kind: z.enum(WEBHOOK_KINDS),
    url: z.string(),
})

export class ConnectionRepository {
    constructor(
        private readonly db: Database,
        private readonly key: Buffer
    ) {}

    activate(connectionId: string, now: number): void {
        this.db
            .query(
                'UPDATE connections SET activated_at = ?, last_used_at = ? WHERE id = ?'
            )
            .run(now, now, connectionId)
    }

    delete(connectionId: string): void {
        this.db.query('DELETE FROM connections WHERE id = ?').run(connectionId)
    }

    ensure(connectionId: string, now: number): void {
        this.db
            .query(
                'INSERT OR IGNORE INTO connections (id, created_at, last_used_at) VALUES (?, ?, ?)'
            )
            .run(connectionId, now, now)
    }

    getWebhook(connectionId: string): undefined | Webhook {
        const row = this.db
            .query<{ webhook: null | string }, [string]>(
                'SELECT webhook FROM connections WHERE id = ?'
            )
            .get(connectionId)
        return row?.webhook
            ? parseStored(webhookSchema, open(this.key, row.webhook), 'webhook')
            : undefined
    }

    isActive(connectionId: string): boolean {
        const row = this.db
            .query<{ activated_at: null | number }, [string]>(
                'SELECT activated_at FROM connections WHERE id = ?'
            )
            .get(connectionId)
        return row?.activated_at != null
    }

    setWebhook(connectionId: string, webhook: undefined | Webhook): void {
        this.db
            .query('UPDATE connections SET webhook = ? WHERE id = ?')
            .run(
                webhook ? seal(this.key, JSON.stringify(webhook)) : null,
                connectionId
            )
    }

    touch(connectionId: string, now: number): void {
        this.db
            .query('UPDATE connections SET last_used_at = ? WHERE id = ?')
            .run(now, connectionId)
    }
}
