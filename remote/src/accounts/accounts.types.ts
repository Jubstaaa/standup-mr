import type { ProviderKind } from '@standup/remote-api'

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
