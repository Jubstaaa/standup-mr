import type { ProviderKind } from '@standup/remote-api'

import { eq } from 'drizzle-orm'
import { z } from 'zod'

import type {
    NewPending,
    PendingConnect,
    StoreDb,
    UpstreamLogin,
} from './store.types'

import { hashToken, open, seal } from '../crypto/crypto'
import { pending as pendingTable } from './schema'
import { PENDING_TTL_MS } from './store.constants'
import { parseStored } from './stored-json'

type PendingRow = typeof pendingTable.$inferSelect

const upstreamReturnSchema = z.object({
    codeVerifier: z.string(),
    host: z.string(),
    kind: z.enum(['github', 'gitlab']),
    pendingId: z.string(),
})

export class PendingRepository {
    constructor(
        private readonly db: StoreDb,
        private readonly key: Buffer
    ) {}

    create(input: NewPending, now: number): PendingConnect {
        this.db
            .insert(pendingTable)
            .values({
                browserHash: hashToken(input.browserSecret),
                connectionId: input.connectionId,
                createdAt: now,
                id: hashToken(input.pendingId),
                oauthQuery: input.oauthQuery,
            })
            .run()

        return {
            connectionId: input.connectionId,
            createdAt: now,
            finishedRedirect: null,
            id: input.pendingId,
            oauthQuery: input.oauthQuery,
        }
    }

    finish(pending: PendingConnect, redirect: string): void {
        this.db
            .update(pendingTable)
            .set({ finishedRedirect: seal(this.key, redirect) })
            .where(eq(pendingTable.id, hashToken(pending.id)))
            .run()
    }

    get(
        pendingId: string,
        browserSecret: string | undefined,
        now: number
    ): PendingConnect | undefined {
        const row = this.db
            .select()
            .from(pendingTable)
            .where(eq(pendingTable.id, hashToken(pendingId)))
            .get()

        return this.toPending(pendingId, row, browserSecret, now)
    }

    setUpstreamLogin(
        pending: PendingConnect,
        state: string,
        codeVerifier: string,
        app: { host: string; kind: ProviderKind }
    ): void {
        const login = JSON.stringify({
            codeVerifier,
            host: app.host,
            kind: app.kind,
            pendingId: pending.id,
        })

        this.db
            .update(pendingTable)
            .set({
                upstreamReturn: seal(this.key, login),
                upstreamState: hashToken(state),
            })
            .where(eq(pendingTable.id, hashToken(pending.id)))
            .run()
    }

    takeUpstreamLogin(
        state: string,
        browserSecret: string | undefined,
        now: number
    ): undefined | UpstreamLogin {
        const row = this.db
            .select()
            .from(pendingTable)
            .where(eq(pendingTable.upstreamState, hashToken(state)))
            .get()

        if (!row?.upstreamReturn) {
            return undefined
        }

        this.db
            .update(pendingTable)
            .set({ upstreamReturn: null, upstreamState: null })
            .where(eq(pendingTable.id, row.id))
            .run()
        const login = parseStored(
            upstreamReturnSchema,
            open(this.key, row.upstreamReturn),
            'upstream login'
        )
        const pending = this.toPending(login.pendingId, row, browserSecret, now)

        if (!pending) {
            return undefined
        }

        return {
            codeVerifier: login.codeVerifier,
            host: login.host,
            kind: login.kind,
            pending,
        }
    }

    private toPending(
        pendingId: string,
        row: PendingRow | undefined,
        browserSecret: string | undefined,
        now: number
    ): PendingConnect | undefined {
        if (!row || !browserSecret) {
            return undefined
        }

        if (row.browserHash !== hashToken(browserSecret)) {
            return undefined
        }

        if (row.createdAt + PENDING_TTL_MS < now) {
            return undefined
        }

        return {
            connectionId: row.connectionId,
            createdAt: row.createdAt,
            finishedRedirect: row.finishedRedirect
                ? open(this.key, row.finishedRedirect)
                : null,
            id: pendingId,
            oauthQuery: row.oauthQuery,
        }
    }
}
