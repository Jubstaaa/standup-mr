import { WEBHOOK_KINDS } from '@standup/remote-api'
import { eq } from 'drizzle-orm'
import { z } from 'zod'

import type { StoreDb, Webhook } from './store.types'

import { open, seal } from '../crypto/crypto'
import { connections } from './schema'
import { parseStored } from './stored-json'

const webhookSchema = z.object({
    kind: z.enum(WEBHOOK_KINDS),
    url: z.string(),
})

export class ConnectionRepository {
    constructor(
        private readonly db: StoreDb,
        private readonly key: Buffer
    ) {}

    activate(connectionId: string, now: number): void {
        this.db
            .update(connections)
            .set({ activatedAt: now, lastUsedAt: now })
            .where(eq(connections.id, connectionId))
            .run()
    }

    delete(connectionId: string): void {
        this.db
            .delete(connections)
            .where(eq(connections.id, connectionId))
            .run()
    }

    ensure(connectionId: string, now: number): void {
        this.db
            .insert(connections)
            .values({ createdAt: now, id: connectionId, lastUsedAt: now })
            .onConflictDoNothing()
            .run()
    }

    getWebhook(connectionId: string): undefined | Webhook {
        const row = this.db
            .select({ webhook: connections.webhook })
            .from(connections)
            .where(eq(connections.id, connectionId))
            .get()

        return row?.webhook
            ? parseStored(webhookSchema, open(this.key, row.webhook), 'webhook')
            : undefined
    }

    isActive(connectionId: string): boolean {
        const row = this.db
            .select({ activatedAt: connections.activatedAt })
            .from(connections)
            .where(eq(connections.id, connectionId))
            .get()

        return row?.activatedAt != null
    }

    setWebhook(connectionId: string, webhook: undefined | Webhook): void {
        this.db
            .update(connections)
            .set({
                webhook: webhook
                    ? seal(this.key, JSON.stringify(webhook))
                    : null,
            })
            .where(eq(connections.id, connectionId))
            .run()
    }

    touch(connectionId: string, now: number): void {
        this.db
            .update(connections)
            .set({ lastUsedAt: now })
            .where(eq(connections.id, connectionId))
            .run()
    }
}
