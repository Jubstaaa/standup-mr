import type { ProviderKind } from '@standup/remote-api'

import {
    index,
    integer,
    primaryKey,
    sqliteTable,
    text,
    unique,
} from 'drizzle-orm/sqlite-core'

import type { Account } from '../accounts/accounts.types'

export const connections = sqliteTable('connections', {
    activatedAt: integer(),
    createdAt: integer().notNull(),
    id: text().primaryKey(),
    lastUsedAt: integer().notNull(),
    webhook: text(),
})

const connectionId = () =>
    text()
        .notNull()
        .references(() => connections.id, { onDelete: 'cascade' })

export const accounts = sqliteTable(
    'accounts',
    {
        accessToken: text().notNull(),
        connectionId: connectionId(),
        expiresAt: integer(),
        host: text().notNull(),
        id: text().primaryKey(),
        provider: text().$type<ProviderKind>().notNull(),
        refreshClaimedUntil: integer(),
        refreshToken: text(),
        source: text().$type<Account['source']>().notNull(),
        username: text().notNull(),
    },
    table => [unique().on(table.connectionId, table.provider, table.host)]
)

export const pending = sqliteTable(
    'pending',
    {
        browserHash: text().notNull(),
        connectionId: connectionId(),
        createdAt: integer().notNull(),
        finishedRedirect: text(),
        id: text().primaryKey(),
        oauthQuery: text().notNull(),
        upstreamReturn: text(),
        upstreamState: text(),
    },
    table => [index('pending_upstream_state').on(table.upstreamState)]
)

export const connectionInstances = sqliteTable(
    'connection_instances',
    {
        clientId: text().notNull(),
        clientSecret: text().notNull(),
        connectionId: connectionId(),
        createdAt: integer().notNull(),
        host: text().notNull(),
        kind: text().$type<ProviderKind>().notNull(),
        verifiedAt: integer(),
    },
    table => [
        primaryKey({ columns: [table.connectionId, table.kind, table.host] }),
    ]
)

export const schedules = sqliteTable(
    'schedules',
    {
        connectionId: connectionId().primaryKey(),
        days: text().notNull(),
        dueAt: integer(),
        lastError: text(),
        lastSentAt: integer(),
        lastWarning: text(),
        nextRunAt: integer().notNull(),
        time: text().notNull(),
        timezone: text().notNull(),
    },
    table => [index('schedules_next_run').on(table.nextRunAt)]
)
