import type { Request, Response } from 'express'

import type { ProviderKind } from '../../../src/standup.types'
import type { PendingAuthorization } from '../store/store.types'
import type { ConnectErrorCode, ConnectNoticeCode } from './connect.constants'

import { renderMessagePage } from './connect-page'
import { CONNECT_ERRORS, CONNECT_NOTICES } from './connect.constants'
import {
    chosenHost,
    defaultHost,
    isProviderKind,
    query,
} from './connect.request'

export interface PageParams {
    error?: ConnectErrorCode
    host?: string
    notice?: ConnectNoticeCode
    provider?: ProviderKind
}

export function pageMessages(req: Request): {
    error?: string
    notice?: string
} {
    const error = query(req, 'error')
    const notice = query(req, 'notice')
    const provider = query(req, 'provider')
    const host =
        chosenHost(req)?.host ??
        (isProviderKind(provider) ? defaultHost(provider) : 'that host')
    return {
        ...(isKey(CONNECT_ERRORS, error)
            ? { error: CONNECT_ERRORS[error].replace('{host}', host) }
            : {}),
        ...(isKey(CONNECT_NOTICES, notice)
            ? { notice: CONNECT_NOTICES[notice] }
            : {}),
    }
}

export function pageUrl(pendingId: string, params: PageParams = {}): string {
    const base = `/connect/${encodeURIComponent(pendingId)}`
    const search = new URLSearchParams(
        Object.entries(params).filter(([, value]) => value) as [
            string,
            string,
        ][]
    ).toString()
    const anchor = params.host
        ? '#self-hosted'
        : params.notice
          ? '#schedule'
          : ''
    return `${search ? `${base}?${search}` : base}${anchor}`
}

export function redirectToClient(
    pending: PendingAuthorization,
    params: Record<string, string>
): string {
    const target = new URL(pending.redirectUri)
    for (const [name, value] of Object.entries(params)) {
        target.searchParams.set(name, value)
    }
    if (pending.state) target.searchParams.set('state', pending.state)
    return target.href
}

export function sendExpired(res: Response): void {
    res.status(410).send(
        renderMessagePage(
            'This link has expired',
            'Connect links work once, for 15 minutes, and only in the browser that started them. Go back to your app and connect again.'
        )
    )
}

export function setupUrl(kind: ProviderKind, host: string): string {
    return kind === 'github'
        ? `https://${host}/settings/applications/new`
        : `https://${host}/-/user_settings/applications`
}

function isKey<T extends object>(
    table: T,
    key: string
): key is Extract<keyof T, string> {
    return Object.hasOwn(table, key)
}
