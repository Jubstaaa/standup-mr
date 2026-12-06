import type { WebhookKind } from '@standup/remote-api'
import type { ProviderKind } from '@standup/remote-api'

export interface Instance {
    clientId: string
    clientSecret: string
    host: string
    kind: ProviderKind
    verifiedAt: null | number
}

export interface NewPending {
    browserSecret: string
    connectionId: string
    oauthQuery: string
    pendingId: string
}

export interface PendingConnect {
    connectionId: string
    createdAt: number
    finishedRedirect: null | string
    id: string
    oauthQuery: string
}

export interface Schedule extends ScheduleSettings {
    connectionId: string
    lastError: null | string
    lastSentAt: null | number
    lastWarning: null | string
    nextRunAt: number
}

export interface ScheduleSettings {
    days: string
    time: string
    timezone: string
}

export interface StoredToken {
    clientId: string
    connectionId: string
    expiresAt: number
    family: string
    kind: 'access' | 'refresh'
    resource: null | string
    scopes: string[]
    usedAt: null | number
}

export interface UpstreamLogin {
    codeVerifier: string
    host: string
    kind: ProviderKind
    pending: PendingConnect
}

export interface Webhook {
    kind: WebhookKind
    url: string
}
