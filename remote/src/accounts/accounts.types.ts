import type { ProviderKind } from '../../../src/standup.types'

export interface Account {
    accessToken: string
    connectionId: string
    expiresAt: null | number
    host: string
    id: string
    provider: ProviderKind
    refreshToken: null | string

    source: 'oauth' | 'pat'
    username: string
}

export type NewAccount = Omit<Account, 'id'>
