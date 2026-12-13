import type { FetchLike } from '#standup.types'
import type { Options as RetryOptions } from 'p-retry'

import pRetry from 'p-retry'

type HeaderReader = (name: string) => null | string | undefined

export class ApiError extends Error {
    readonly status?: number | undefined

    constructor(message: string, status?: number) {
        super(message)
        this.name = 'ApiError'
        this.status = status
    }
}

export function apiFailure(
    host: string,
    status: number,
    header: HeaderReader
): ApiError {
    if (status === 403 || status === 429) {
        const limited = rateLimited(host, header)

        if (limited) {
            return new ApiError(limited, status)
        }
    }

    if (status === 401) {
        return new ApiError(
            `${host} rejected the token (401). Check the token and its scopes.`,
            401
        )
    }

    if (status === 403) {
        return new ApiError(
            `${host} refused the request (403). The token has no access to that resource.`,
            403
        )
    }

    return new ApiError(`${host} returned ${status}.`, status)
}

export function unreachable(host: string, cause: unknown): ApiError {
    const detail = cause instanceof Error ? cause.message : String(cause)

    return new ApiError(`Could not reach ${host}: ${detail}`)
}

function rateLimited(host: string, header: HeaderReader): null | string {
    const remaining =
        header('x-ratelimit-remaining') ?? header('ratelimit-remaining')

    if (remaining === '0') {
        return `${host} rate limit reached${resetAt(header)}.`
    }

    const retry = retryAfter(header)

    return retry ? `${host} rate limit reached${retry}.` : null
}

function resetAt(header: HeaderReader): string {
    const reset = header('x-ratelimit-reset') ?? header('ratelimit-reset')

    if (!reset) {
        return ''
    }

    const seconds = Number(reset)

    if (!Number.isFinite(seconds) || seconds <= 0) {
        return ''
    }

    return `; resets at ${new Date(seconds * 1000).toISOString()}`
}

function retryAfter(header: HeaderReader): string {
    const value = header('retry-after')

    if (!value) {
        return ''
    }

    const seconds = Number(value)

    if (!Number.isFinite(seconds) || seconds <= 0) {
        return `; retry after ${value}`
    }

    return `; retry after ${seconds}s`
}

export const REQUEST_CONCURRENCY = 4

const REQUEST_TIMEOUT_MS = 30_000

export function timedFetch(
    ms: number = REQUEST_TIMEOUT_MS,
    base: FetchLike = (url, init) => fetch(url, init)
): FetchLike {
    return (url, init) =>
        base(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(ms) })
}

export const LOG_BYTES_CAP = 2 * 1024 * 1024
export const JSON_BYTES_CAP = 8 * 1024 * 1024

const MIB = 1024 * 1024

export function cappedJsonFetch(
    fetchImpl: FetchLike,
    host: string,
    maxBytes: number = JSON_BYTES_CAP
): FetchLike {
    return async (url, init) => {
        const response = await reach(fetchImpl, host, url, init)

        if (response.status < 200) {
            return response
        }

        const path = new URL(url).pathname
        const text = await readCapped(response, maxBytes, host, path)
        const headers = new Headers(response.headers)

        if (response.ok && text) {
            assertJson(text, response, `${host} answered ${path}`)
            headers.set('content-type', 'application/json')
        }

        return rebuilt(response, text, headers, url)
    }
}

export async function readTail(
    response: Response,
    maxBytes: number = LOG_BYTES_CAP
): Promise<string> {
    const kept: Uint8Array[] = []
    let size = 0

    for await (const chunk of (response.body ??
        []) as AsyncIterable<Uint8Array>) {
        kept.push(chunk)
        size += chunk.byteLength
        let oldest = kept[0]

        while (
            kept.length > 1 &&
            oldest &&
            size - oldest.byteLength >= maxBytes
        ) {
            size -= oldest.byteLength
            kept.shift()
            oldest = kept[0]
        }
    }

    const bytes = Buffer.concat(kept)

    if (bytes.length <= maxBytes) {
        return bytes.toString('utf8')
    }

    const tail = bytes.subarray(bytes.length - maxBytes).toString('utf8')

    return `[log truncated to its last ${sizeLabel(maxBytes)}]\n${tail}`
}

export function tailTextFetch(fetchImpl: FetchLike, host: string): FetchLike {
    return async (url, init) => {
        const response = await reach(fetchImpl, host, url, init)

        if (!response.ok) {
            return response
        }

        const text = await readTail(response)

        return rebuilt(response, text, response.headers, url)
    }
}

function assertJson(text: string, response: Response, answer: string): void {
    try {
        JSON.parse(text)
    } catch {
        const type = response.headers.get('content-type') ?? 'none'

        throw new ApiError(
            `${answer} with something that is not JSON (content-type ${type}).`
        )
    }
}

function byteCap(
    maxBytes: number,
    tooLarge: () => Error
): TransformStream<Uint8Array, Uint8Array> {
    let size = 0

    return new TransformStream({
        transform(chunk, controller) {
            size += chunk.byteLength

            if (size > maxBytes) {
                controller.error(tooLarge())
            } else {
                controller.enqueue(chunk)
            }
        },
    })
}

async function reach(
    fetchImpl: FetchLike,
    host: string,
    url: string,
    init: RequestInit | undefined
): Promise<Response> {
    try {
        return await fetchImpl(url, init)
    } catch (cause) {
        throw unreachable(host, cause)
    }
}

async function readCapped(
    response: Response,
    maxBytes: number,
    host: string,
    path: string
): Promise<string> {
    const capped = response.body?.pipeThrough(
        byteCap(
            maxBytes,
            () =>
                new ApiError(
                    `${host} sent more than ${sizeLabel(maxBytes)} for ${path}.`
                )
        )
    )

    try {
        return await new Response(capped).text()
    } catch (cause) {
        if (cause instanceof ApiError) {
            throw cause
        }

        throw unreachable(host, cause)
    }
}

function rebuilt(
    response: Response,
    text: string,
    headers: Headers,
    url: string
): Response {
    const copy = new Response(text || null, {
        headers,
        status: response.status,
        statusText: response.statusText,
    })

    Object.defineProperty(copy, 'url', { value: response.url || url })

    return copy
}

function sizeLabel(bytes: number): string {
    return bytes % MIB === 0 ? `${bytes / MIB} MiB` : `${bytes} bytes`
}

export const RETRY_ATTEMPTS = 3

export const RETRY_DELAYS: RetryOptions = {
    factor: 3,
    minTimeout: 250,
    randomize: false,
}

class ServerFailure extends Error {}

export async function orNull<T>(request: Promise<T>): Promise<null | T> {
    try {
        return await request
    } catch (cause) {
        if (cause instanceof ApiError && cause.status === 404) {
            return null
        }

        throw cause
    }
}

export function retryingFetch(
    fetchImpl: FetchLike,
    delays: RetryOptions = RETRY_DELAYS
): FetchLike {
    return async (url, init) =>
        await pRetry(
            async attempt => {
                const response = await fetchImpl(url, init)

                if (response.status < 500 || attempt >= RETRY_ATTEMPTS) {
                    return response
                }

                await response.body?.cancel()
                throw new ServerFailure(`${url} returned ${response.status}`)
            },
            { ...delays, retries: RETRY_ATTEMPTS - 1 }
        )
}
