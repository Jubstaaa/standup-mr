import type { FetchLike } from '@standup/remote-api'
import type { AxiosRequestConfig, AxiosResponse } from 'axios'
import type { LookupAddress, LookupOptions } from 'node:dns'
import type { Readable } from 'node:stream'

import axios from 'axios'
import ipaddr from 'ipaddr.js'
import { lookup as dnsLookup } from 'node:dns'
import pLimit from 'p-limit'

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

const IPV6_GLOBAL_UNICAST = ipaddr.IPv6.parseCIDR('2000::/3')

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

export function blockedSet(addresses: string[]): ReadonlySet<string> {
    return new Set(
        addresses
            .filter(address => ipaddr.isValid(address))
            .map(address => ipaddr.process(address).toString())
    )
}

export function createGuardedLookup(
    blocked: ReadonlySet<string> = new Set(),
    lookup: Lookup = dnsLookup
): Lookup {
    return (hostname, options, callback) => {
        lookup(hostname, { ...options, all: true }, (error, result) => {
            if (error) {
                callback(error, [])

                return
            }

            const addresses = result as LookupAddress[]

            if (
                addresses.length === 0 ||
                addresses.some(
                    entry => !isPublicAddress(entry.address, blocked)
                )
            ) {
                callback(
                    new HostError(
                        `${hostname} points to a private or reserved address.`
                    ),
                    []
                )

                return
            }

            if (options.all) {
                callback(null, addresses)

                return
            }

            const [first] = addresses

            if (!first) {
                callback(
                    new HostError(`${hostname} did not resolve to an address.`),
                    []
                )

                return
            }

            callback(null, first.address, first.family)
        })
    }
}

export function createHostCheck(lookup: Lookup) {
    return (host: string) =>
        new Promise<void>((resolve, reject) => {
            lookup(host, {}, error => {
                if (!error) {
                    resolve()

                    return
                }

                reject(
                    new HostError(
                        `${host} could not be reached as a public host.`
                    )
                )
            })
        })
}

export function guardedRequestConfig(
    url: string,
    init: RequestInit | undefined,
    lookup: Lookup,
    blocked: ReadonlySet<string>,
    deadlineMs: number = REQUEST_DEADLINE_MS
): AxiosRequestConfig {
    const deadline = AbortSignal.timeout(deadlineMs)

    return {
        adapter: 'http',
        beforeRedirect: redirectGuard(blocked),
        data: init?.body,
        headers: plainHeaders(init),
        lookup: lookup as NonNullable<AxiosRequestConfig['lookup']>,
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

export function isPublicAddress(
    address: string,
    blocked: ReadonlySet<string> = new Set()
): boolean {
    if (!ipaddr.isValid(address)) {
        return false
    }

    const parsed = ipaddr.process(address)

    const isGlobalUnicast =
        parsed.kind() === 'ipv4' || parsed.match(...IPV6_GLOBAL_UNICAST)

    return (
        parsed.range() === 'unicast' &&
        isGlobalUnicast &&
        !blocked.has(parsed.toString())
    )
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

export function redirectGuard(blocked: ReadonlySet<string>) {
    return (options: Record<string, unknown>): void => {
        assertPublicTarget(
            {
                hostname:
                    typeof options.hostname === 'string'
                        ? options.hostname
                        : '',
                port:
                    typeof options.port === 'string' ||
                    typeof options.port === 'number'
                        ? String(options.port)
                        : '',
                protocol:
                    typeof options.protocol === 'string'
                        ? options.protocol
                        : '',
            },
            blocked
        )
    }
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

function assertPublicTarget(
    target: { hostname: string; port: string; protocol: string },
    blocked: ReadonlySet<string>
): void {
    if (target.protocol !== 'https:') {
        throw new HostError('Only https URLs are fetched.')
    }

    if (target.port && target.port !== '443') {
        throw new HostError('Only the default https port (443) is fetched.')
    }

    const hostname = target.hostname.replaceAll(/^\[|\]$/g, '')

    if (ipaddr.isValid(hostname) && !isPublicAddress(hostname, blocked)) {
        throw new HostError(`${hostname} is a private or reserved address.`)
    }
}

function plainHeaders(init?: RequestInit): Record<string, string> {
    return Object.fromEntries(new Headers(init?.headers).entries())
}

const processDownloads = pLimit(MAX_CONCURRENT_DOWNLOADS)

export function createGuardedFetch(
    lookup: Lookup,
    blocked: ReadonlySet<string> = new Set(),
    limits: Partial<BodyLimits> = {}
): FetchLike {
    const body: BodyLimits = {
        downloads: limits.downloads ?? processDownloads,
        maxResponseBytes: limits.maxResponseBytes ?? Infinity,
    }

    return async (url, init) => {
        assertPublicTarget(new URL(url), blocked)
        const response = await axios.request<Readable>(
            guardedRequestConfig(url, init, lookup, blocked)
        )

        return toFetchResponse(response, body)
    }
}
