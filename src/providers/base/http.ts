import type { FetchLike } from '../../standup.types'

export class ApiError extends Error {
    readonly status?: number | undefined

    constructor(message: string, status?: number) {
        super(message)
        this.name = 'ApiError'
        this.status = status
    }
}

export function assertUsable(response: Response, host: string): void {
    if (response.ok || response.status === 404) return

    if (response.status === 403 || response.status === 429) {
        if (remaining(response) === '0') {
            throw new ApiError(
                `${host} rate limit reached${resetAt(response)}.`,
                response.status
            )
        }
        const retry = retryAfter(response)
        if (retry)
            throw new ApiError(
                `${host} rate limit reached${retry}.`,
                response.status
            )
    }

    if (response.status === 401) {
        throw new ApiError(
            `${host} rejected the token (401). Check the token and its scopes.`,
            401
        )
    }

    if (response.status === 403) {
        throw new ApiError(
            `${host} refused the request (403). The token has no access to that resource.`,
            403
        )
    }

    throw new ApiError(`${host} returned ${response.status}.`, response.status)
}

export function buildUrl(
    api: string,
    path: string,
    params?: Record<string, number | string>
): string {
    const base = `${api}/${path}`
    const query = new URLSearchParams(
        Object.entries(params ?? {}).map(([key, value]): [string, string] => [
            key,
            String(value),
        ])
    ).toString()
    return query ? `${base}?${query}` : base
}

export function unreachable(host: string, cause: unknown): ApiError {
    const detail = cause instanceof Error ? cause.message : String(cause)
    return new ApiError(`Could not reach ${host}: ${detail}`)
}

function remaining(response: Response): null | string {
    return (
        response.headers.get('x-ratelimit-remaining') ??
        response.headers.get('ratelimit-remaining')
    )
}

function resetAt(response: Response): string {
    const reset =
        response.headers.get('x-ratelimit-reset') ??
        response.headers.get('ratelimit-reset')
    if (!reset) return ''
    const seconds = Number(reset)
    if (!Number.isFinite(seconds) || seconds <= 0) return ''
    return `; resets at ${new Date(seconds * 1000).toISOString()}`
}

function retryAfter(response: Response): string {
    const value = response.headers.get('retry-after')
    if (!value) return ''
    const seconds = Number(value)
    if (!Number.isFinite(seconds) || seconds <= 0)
        return `; retry after ${value}`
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

export async function readJsonCapped(
    response: Response,
    maxBytes: number,
    host: string,
    path: string
): Promise<unknown> {
    const capped = response.body?.pipeThrough(
        byteCap(
            maxBytes,
            () =>
                new ApiError(
                    `${host} sent more than ${sizeLabel(maxBytes)} for ${path}.`
                )
        )
    )
    const text = await new Response(capped).text()
    try {
        return JSON.parse(text)
    } catch {
        const type = response.headers.get('content-type') ?? 'none'
        throw new ApiError(
            `${host} answered ${path} with something that is not JSON (content-type ${type}).`
        )
    }
}

export async function readJsonResponse(
    response: Response,
    host: string,
    path: string
): Promise<unknown> {
    try {
        return await readJsonCapped(response, JSON_BYTES_CAP, host, path)
    } catch (cause) {
        if (cause instanceof ApiError) throw cause
        throw unreachable(host, cause)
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
    if (bytes.length <= maxBytes) return bytes.toString('utf8')
    const tail = bytes.subarray(bytes.length - maxBytes).toString('utf8')
    return `[log truncated to its last ${sizeLabel(maxBytes)}]\n${tail}`
}

function byteCap(
    maxBytes: number,
    tooLarge: () => Error
): TransformStream<Uint8Array, Uint8Array> {
    let size = 0
    return new TransformStream({
        transform(chunk, controller) {
            size += chunk.byteLength
            if (size > maxBytes) controller.error(tooLarge())
            else controller.enqueue(chunk)
        },
    })
}

function sizeLabel(bytes: number): string {
    return bytes % MIB === 0 ? `${bytes / MIB} MiB` : `${bytes} bytes`
}

export const RETRY_ATTEMPTS = 3
export const RETRY_BACKOFF_MS = [250, 750]

export type Sleep = (ms: number) => Promise<void>

const wait: Sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

export async function sendWithRetry(
    fetchImpl: FetchLike,
    url: string,
    init: RequestInit | undefined,
    host: string,
    sleep: Sleep = wait
): Promise<Response> {
    let last: unknown

    for (let attempt = 0; attempt < RETRY_ATTEMPTS; attempt += 1) {
        if (attempt > 0) await sleep(RETRY_BACKOFF_MS[attempt - 1] ?? 0)
        const final = attempt === RETRY_ATTEMPTS - 1

        try {
            const response = await fetchImpl(url, init)
            if (response.status >= 500 && !final) continue
            return response
        } catch (cause) {
            last = cause
            if (final) throw unreachable(host, cause)
        }
    }

    throw unreachable(host, last)
}
