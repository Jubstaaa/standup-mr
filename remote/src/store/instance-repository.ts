import type { ProviderKind } from '@standup/remote-api'

import { and, eq, isNull } from 'drizzle-orm'

import type { Instance, StoreDb } from './store.types'

import { open, seal } from '../crypto/crypto'
import { connectionInstances } from './schema'

export class InstanceRepository {
    constructor(
        private readonly db: StoreDb,
        private readonly key: Buffer
    ) {}

    get(
        connectionId: string,
        kind: ProviderKind,
        host: string
    ): Instance | undefined {
        const row = this.db
            .select()
            .from(connectionInstances)
            .where(matching(connectionId, kind, host))
            .get()

        if (!row) {
            return undefined
        }

        return {
            clientId: row.clientId,
            clientSecret: open(this.key, row.clientSecret),
            host: row.host,
            kind: row.kind,
            verifiedAt: row.verifiedAt,
        }
    }

    markVerified(
        connectionId: string,
        kind: ProviderKind,
        host: string,
        now: number
    ): void {
        this.db
            .update(connectionInstances)
            .set({ verifiedAt: now })
            .where(
                and(
                    matching(connectionId, kind, host),
                    isNull(connectionInstances.verifiedAt)
                )
            )
            .run()
    }

    save(
        connectionId: string,
        instance: Omit<Instance, 'verifiedAt'>,
        now: number
    ): boolean {
        const app = {
            clientId: instance.clientId,
            clientSecret: seal(this.key, instance.clientSecret),
            createdAt: now,
        }
        const saved = this.db
            .insert(connectionInstances)
            .values({
                ...app,
                connectionId,
                host: instance.host,
                kind: instance.kind,
            })
            .onConflictDoUpdate({
                set: app,
                setWhere: isNull(connectionInstances.verifiedAt),
                target: [
                    connectionInstances.connectionId,
                    connectionInstances.kind,
                    connectionInstances.host,
                ],
            })
            .returning({ host: connectionInstances.host })
            .all()

        return saved.length > 0
    }
}

function matching(connectionId: string, kind: ProviderKind, host: string) {
    return and(
        eq(connectionInstances.connectionId, connectionId),
        eq(connectionInstances.kind, kind),
        eq(connectionInstances.host, host)
    )
}
