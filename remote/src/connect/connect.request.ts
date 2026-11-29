import type { Request } from 'express'

import type { ProviderKind } from '../../../src/standup.types'

import { normalizeHost } from '../ssrf/ssrf'
import { GITHUB_HOST, GITLAB_HOST } from '../upstream/upstream.constants'

export interface AppRoute {
    host: string
    kind: ProviderKind
}

export function chosenHost(req: Request): AppRoute | undefined {
    const kind = query(req, 'provider')
    if (!isProviderKind(kind) || !query(req, 'host')) return undefined
    try {
        return { host: normalizeHost(query(req, 'host')), kind }
    } catch {
        return undefined
    }
}

export function defaultHost(kind: ProviderKind): string {
    return kind === 'github' ? GITHUB_HOST : GITLAB_HOST
}

export function field(req: Request, name: string): string {
    const value = bodyOf(req)?.[name]
    return typeof value === 'string' ? value.trim() : ''
}

export function fieldList(req: Request, name: string): string[] {
    const value = bodyOf(req)?.[name]
    const values = Array.isArray(value) ? value : [value]
    return values.filter((item): item is string => typeof item === 'string')
}

export function isProviderKind(value: unknown): value is ProviderKind {
    return value === 'github' || value === 'gitlab'
}

export function query(req: Request, name: string): string {
    const value = req.query[name]
    return typeof value === 'string' ? value : ''
}

export function routeApp(req: Request): AppRoute | undefined {
    const { host, kind } = req.params
    if (!isProviderKind(kind)) return undefined
    return {
        host: typeof host === 'string' ? host : defaultHost(kind),
        kind,
    }
}

function bodyOf(req: Request): Record<string, unknown> | undefined {
    return req.body as Record<string, unknown> | undefined
}
