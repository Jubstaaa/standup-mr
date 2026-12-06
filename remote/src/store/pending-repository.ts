import type { ProviderKind } from '@standup/remote-api'
import type { Database } from 'bun:sqlite'

import { z } from 'zod'

import type { NewPending, PendingConnect, UpstreamLogin } from './store.types'

import { hashToken, open, seal } from '../crypto/crypto'
import { PENDING_TTL_MS } from './store.constants'
import { parseStored } from './stored-json'

interface PendingRow {
    browser_hash: string
    connection_id: string
    created_at: number
    finished_redirect: null | string
    oauth_query: string
    upstream_return: null | string
}

const upstreamReturnSchema = z.object({
    codeVerifier: z.string(),
    host: z.string(),
    kind: z.enum(['github', 'gitlab']),
    pendingId: z.string(),
})

export class PendingRepository {
    constructor(
        private readonly db: Database,
        private readonly key: Buffer
    ) {}

    create(input: NewPending, now: number): PendingConnect {
        this.db
            .query(
                `INSERT INTO pending (id, browser_hash, connection_id, oauth_query, created_at)
                 VALUES (?, ?, ?, ?, ?)`
            )
            .run(
                hashToken(input.pendingId),
                hashToken(input.browserSecret),
                input.connectionId,
                input.oauthQuery,
                now
            )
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
            .query('UPDATE pending SET finished_redirect = ? WHERE id = ?')
            .run(seal(this.key, redirect), hashToken(pending.id))
    }

    get(
        pendingId: string,
        browserSecret: string | undefined,
        now: number
    ): PendingConnect | undefined {
        const row = this.db
            .query<PendingRow, [string]>('SELECT * FROM pending WHERE id = ?')
            .get(hashToken(pendingId))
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
            .query(
                'UPDATE pending SET upstream_state = ?, upstream_return = ? WHERE id = ?'
            )
            .run(hashToken(state), seal(this.key, login), hashToken(pending.id))
    }

    takeUpstreamLogin(
        state: string,
        browserSecret: string | undefined,
        now: number
    ): undefined | UpstreamLogin {
        const row = this.db
            .query<PendingRow & { id: string }, [string]>(
                'SELECT * FROM pending WHERE upstream_state = ?'
            )
            .get(hashToken(state))
        if (!row?.upstream_return) return undefined
        this.db
            .query(
                'UPDATE pending SET upstream_state = NULL, upstream_return = NULL WHERE id = ?'
            )
            .run(row.id)
        const login = parseStored(
            upstreamReturnSchema,
            open(this.key, row.upstream_return),
            'upstream login'
        )
        const pending = this.toPending(login.pendingId, row, browserSecret, now)
        if (!pending) return undefined
        return {
            codeVerifier: login.codeVerifier,
            host: login.host,
            kind: login.kind,
            pending,
        }
    }

    private toPending(
        pendingId: string,
        row: null | PendingRow,
        browserSecret: string | undefined,
        now: number
    ): PendingConnect | undefined {
        if (!row || !browserSecret) return undefined
        if (row.browser_hash !== hashToken(browserSecret)) return undefined
        if (row.created_at + PENDING_TTL_MS < now) return undefined
        return {
            connectionId: row.connection_id,
            createdAt: row.created_at,
            finishedRedirect: row.finished_redirect
                ? open(this.key, row.finished_redirect)
                : null,
            id: pendingId,
            oauthQuery: row.oauth_query,
        }
    }
}
