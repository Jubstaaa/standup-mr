import type { ProviderKind } from '@standup/remote-api'
import type { Context } from 'hono'

import { normalizeHost } from '../ssrf/ssrf'
import { GITHUB_HOST, GITLAB_HOST } from '../upstream/upstream.constants'

export interface AppRoute {
    host: string
    kind: ProviderKind
}

export type Form = Record<string, unknown>

export function chosenHost(c: Context): AppRoute | undefined {
    const kind = query(c, 'provider')

    if (!isProviderKind(kind) || !query(c, 'host')) {
        return undefined
    }

    try {
        return { host: normalizeHost(query(c, 'host')), kind }
    } catch {
        return undefined
    }
}

export function defaultHost(kind: ProviderKind): string {
    return kind === 'github' ? GITHUB_HOST : GITLAB_HOST
}

export function field(form: Form, name: string): string {
    const value = form[name]

    return typeof value === 'string' ? value.trim() : ''
}

export function fieldList(form: Form, name: string): string[] {
    const value = form[name]
    const values = Array.isArray(value) ? value : [value]

    return values.filter((item): item is string => typeof item === 'string')
}

export function isProviderKind(value: unknown): value is ProviderKind {
    return value === 'github' || value === 'gitlab'
}

export function query(c: Context, name: string): string {
    return c.req.query(name) ?? ''
}

export async function readForm(c: Context): Promise<Form> {
    return c.req.method === 'POST' ? c.req.parseBody({ all: true }) : {}
}

export function routeApp(c: Context): AppRoute | undefined {
    const kind = c.req.param('kind')

    if (!isProviderKind(kind)) {
        return undefined
    }

    return { host: c.req.param('host') ?? defaultHost(kind), kind }
}
