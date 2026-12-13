import { and, eq, isNull, lte, or } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import type { Account, NewAccount } from '../accounts/accounts.types'
import type { UpstreamTokens } from '../upstream/upstream.types'
import type { StoreDb } from './store.types'

import { open, seal } from '../crypto/crypto'
import { accounts } from './schema'

type AccountRow = typeof accounts.$inferSelect

export class AccountRepository {
    constructor(
        private readonly db: StoreDb,
        private readonly key: Buffer
    ) {}

    add(account: NewAccount): Account {
        const secrets = {
            accessToken: seal(this.key, account.accessToken),
            expiresAt: account.expiresAt,
            refreshToken: account.refreshToken
                ? seal(this.key, account.refreshToken)
                : null,
            source: account.source,
            username: account.username,
        }
        const [saved] = this.db
            .insert(accounts)
            .values({
                ...secrets,
                connectionId: account.connectionId,
                host: account.host,
                id: randomUUID(),
                provider: account.provider,
            })
            .onConflictDoUpdate({
                set: secrets,
                target: [
                    accounts.connectionId,
                    accounts.provider,
                    accounts.host,
                ],
            })
            .returning()
            .all()

        if (!saved) {
            throw new Error('The account was not saved.')
        }

        return this.toAccount(saved)
    }

    claimRefresh(accountId: string, now: number, until: number): boolean {
        const claimed = this.db
            .update(accounts)
            .set({ refreshClaimedUntil: until })
            .where(
                and(
                    eq(accounts.id, accountId),
                    or(
                        isNull(accounts.refreshClaimedUntil),
                        lte(accounts.refreshClaimedUntil, now)
                    )
                )
            )
            .returning({ id: accounts.id })
            .all()

        return claimed.length === 1
    }

    get(accountId: string): Account | undefined {
        const row = this.db
            .select()
            .from(accounts)
            .where(eq(accounts.id, accountId))
            .get()

        return row ? this.toAccount(row) : undefined
    }

    list(connectionId: string): Account[] {
        return this.db
            .select()
            .from(accounts)
            .where(eq(accounts.connectionId, connectionId))
            .orderBy(accounts.provider, accounts.host)
            .all()
            .map(row => this.toAccount(row))
    }

    releaseRefresh(accountId: string): void {
        this.db
            .update(accounts)
            .set({ refreshClaimedUntil: null })
            .where(eq(accounts.id, accountId))
            .run()
    }

    remove(connectionId: string, accountId: string): void {
        this.db
            .delete(accounts)
            .where(
                and(
                    eq(accounts.connectionId, connectionId),
                    eq(accounts.id, accountId)
                )
            )
            .run()
    }

    updateTokens(accountId: string, tokens: UpstreamTokens): void {
        const updated = this.db
            .update(accounts)
            .set({
                accessToken: seal(this.key, tokens.accessToken),
                expiresAt: tokens.expiresAt,
                refreshClaimedUntil: null,
                ...(tokens.refreshToken
                    ? { refreshToken: seal(this.key, tokens.refreshToken) }
                    : {}),
            })
            .where(eq(accounts.id, accountId))
            .returning({ id: accounts.id })
            .all()

        if (updated.length !== 1) {
            throw new Error(
                `Account ${accountId} is missing; tokens not saved.`
            )
        }
    }

    private toAccount(row: AccountRow): Account {
        return {
            accessToken: open(this.key, row.accessToken),
            connectionId: row.connectionId,
            expiresAt: row.expiresAt,
            host: row.host,
            id: row.id,
            provider: row.provider,
            refreshToken: row.refreshToken
                ? open(this.key, row.refreshToken)
                : null,
            source: row.source,
            username: row.username,
        }
    }
}
