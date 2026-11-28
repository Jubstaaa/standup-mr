import type { WebhookKind } from '../../../src/notify/notify.types'
import type { ProviderKind } from '../../../src/standup.types'

export interface AuthCode {
    clientId: string
    codeChallenge: string
    connectionId: string
    expiresAt: number
    redirectUri: string
    resource: null | string
    scopes: string[]
}

export interface Instance {
    clientId: string
    clientSecret: string
    host: string
    kind: ProviderKind
    verifiedAt: null | number
}

export interface NewPending {
    browserSecret: string
    clientId: string
    codeChallenge: string
    pendingId: string
    redirectUri: string
    resource: null | string
    scopes: string[]
    state: null | string
}

export interface PendingAuthorization {
    clientId: string
    codeChallenge: string
    connectionId: string
    createdAt: number
    finishedRedirect: null | string
    id: string
    redirectUri: string
    resource: null | string
    scopes: string[]
    state: null | string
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
    pending: PendingAuthorization
}

export interface Webhook {
    kind: WebhookKind
    url: string
}
