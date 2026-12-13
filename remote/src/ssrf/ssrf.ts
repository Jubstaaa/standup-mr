import type { FetchLike } from '@standup/remote-api'
import type { AxiosRequestConfig, AxiosResponse } from 'axios'
import type { LookupAddress, LookupOptions } from 'node:dns'
import type { Readable } from 'node:stream'

import axios from 'axios'
import { isIP } from 'node:net'
import pLimit from 'p-limit'
import {
    RequestFilteringHttpAgent,
    RequestFilteringHttpsAgent,
} from 'request-filtering-agent'

import type { BodyLimits } from './streamed-body'

import {
    MAX_CONCURRENT_DOWNLOADS,
    MAX_REDIRECTS,
    MAX_REQUEST_BYTES,
    NULL_BODY_STATUSES,
    REQUEST_DEADLINE_MS,
    REQUEST_TIMEOUT_MS,
} from './ssrf.constants'
import { streamedBody } from './streamed-body'

export interface Guard {
    httpAgent: RequestFilteringHttpAgent
    httpsAgent: RequestFilteringHttpsAgent
    lookup?: Lookup | undefined
}

export type HostCheck = ReturnType<typeof createHostCheck>

export type HostErrorCode =
    | 'host-credentials'
    | 'host-invalid'
    | 'host-not-https'
    | 'host-port'
    | 'host-unreachable'

export type Lookup = (
    hostname: string,
    options: LookupOptions,
    callback: LookupCallback
) => void

type LookupCallback = (
    error: NodeJS.ErrnoException | null,
    address: LookupAddress[] | string,
    family?: number
) => void

export class HostError extends Error {
    constructor(
        message: string,
        readonly code: HostErrorCode = 'host-unreachable'
    ) {
        super(message)
    }
}

export function createGuard(blocked: string[] = [], lookup?: Lookup): Guard {
    const options = { denyIPAddressList: blocked.map(asCidr) }

    return {
        httpAgent: new RequestFilteringHttpAgent(options),
        httpsAgent: new RequestFilteringHttpsAgent(options),
        lookup,
    }
}

export function createHostCheck(fetchImpl: FetchLike) {
    return async (host: string): Promise<void> => {
        try {
            const response = await fetchImpl(`https://${host}/`, {
                method: 'HEAD',
                redirect: 'manual',
            })

            await response.body?.cancel()
        } catch {
            throw new HostError(
                `${host} could not be reached as a public host.`
            )
        }
    }
}

export function guardedRequestConfig(
    url: string,
    init: RequestInit | undefined,
    guard: Guard,
    deadlineMs: number = REQUEST_DEADLINE_MS
): AxiosRequestConfig {
    const deadline = AbortSignal.timeout(deadlineMs)

    return {
        adapter: 'http',
        beforeRedirect: redirectGuard,
        data: init?.body,
        headers: plainHeaders(init),
        httpAgent: guard.httpAgent,
        httpsAgent: guard.httpsAgent,
        ...(guard.lookup && {
            lookup: guard.lookup as NonNullable<AxiosRequestConfig['lookup']>,
        }),
        maxBodyLength: MAX_REQUEST_BYTES,
        maxRedirects: init?.redirect === 'manual' ? 0 : MAX_REDIRECTS,
        method: init?.method ?? 'GET',
        responseType: 'stream',
        signal: init?.signal
            ? AbortSignal.any([deadline, init.signal])
            : deadline,
        timeout: REQUEST_TIMEOUT_MS,
        url,
        validateStatus: () => true,
    }
}

export function normalizeHost(input: string): string {
    const trimmed = input.trim().toLowerCase()
    const withScheme = /^[a-z]+:\/\//.test(trimmed)
        ? trimmed
        : `https://${trimmed}`
    let url: URL

    try {
        url = new URL(withScheme)
    } catch {
        throw new HostError(`"${input}" is not a valid host.`, 'host-invalid')
    }

    if (url.protocol !== 'https:') {
        throw new HostError('Only https hosts are supported.', 'host-not-https')
    }

    if (url.username || url.password) {
        throw new HostError(
            'The host must not contain credentials.',
            'host-credentials'
        )
    }

    if (url.port) {
        throw new HostError(
            'Only the default https port (443) is supported.',
            'host-port'
        )
    }

    return url.hostname.replace(/\.$/, '')
}

export function redirectGuard(options: Record<string, unknown>): void {
    assertHttpsTarget({
        port:
            typeof options.port === 'string' || typeof options.port === 'number'
                ? String(options.port)
                : '',
        protocol: typeof options.protocol === 'string' ? options.protocol : '',
    })
}

export function toFetchResponse(
    response: AxiosResponse<Readable>,
    limits: BodyLimits
): Response {
    const headers = new Headers()

    for (const [name, value] of Object.entries(response.headers)) {
        if (value === undefined || value === null) {
            continue
        }

        for (const item of [value].flat()) {
            headers.append(name, String(item))
        }
    }

    if (NULL_BODY_STATUSES.has(response.status)) {
        response.data.destroy()

        return new Response(null, { headers, status: response.status })
    }

    return new Response(streamedBody(response.data, limits), {
        headers,
        status: response.status,
    })
}

function asCidr(address: string): string {
    const family = isIP(address)

    if (family === 0) {
        return address
    }

    return `${address}/${family === 4 ? 32 : 128}`
}

function assertHttpsTarget(target: { port: string; protocol: string }): void {
    if (target.protocol !== 'https:') {
        throw new HostError('Only https URLs are fetched.')
    }

    if (target.port && target.port !== '443') {
        throw new HostError('Only the default https port (443) is fetched.')
    }
}

function plainHeaders(init?: RequestInit): Record<string, string> {
    return Object.fromEntries(new Headers(init?.headers).entries())
}

const processDownloads = pLimit(MAX_CONCURRENT_DOWNLOADS)

export function createGuardedFetch(
    guard: Guard,
    limits: Partial<BodyLimits> = {}
): FetchLike {
    const body: BodyLimits = {
        downloads: limits.downloads ?? processDownloads,
        maxResponseBytes: limits.maxResponseBytes ?? Infinity,
    }

    return async (url, init) => {
        assertHttpsTarget(new URL(url))
        const response = await axios.request<Readable>(
            guardedRequestConfig(url, init, guard)
        )

        return toFetchResponse(response, body)
    }
}
