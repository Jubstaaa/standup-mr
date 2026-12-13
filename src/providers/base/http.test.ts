import type { FetchLike } from '#standup.types'
import type { RetryContext } from 'p-retry'

import { describe, expect, it } from 'vitest'

import {
    ApiError,
    apiFailure,
    orNull,
    RETRY_ATTEMPTS,
    RETRY_DELAYS,
    retryingFetch,
    timedFetch,
    unreachable,
} from './http'

function failure(
    status: number,
    headers: Record<string, string> = {},
    host = 'h'
): ApiError {
    const read = new Headers(headers)

    return apiFailure(host, status, name => read.get(name))
}

function response(
    status: number,
    headers: Record<string, string> = {}
): Response {
    return new Response('', { headers, status })
}

describe('apiFailure', () => {
    it('names the host and the token on 401', () => {
        expect(failure(401, {}, 'gitlab.example.com').message).toMatch(
            /gitlab\.example\.com.*token/i
        )
    })

    it('says access is missing on a plain 403', () => {
        expect(failure(403).message).toMatch(/access/i)
    })

    it('reports a rate limit when the remaining header is zero', () => {
        expect(
            failure(403, { 'x-ratelimit-remaining': '0' }, 'api.github.com')
                .message
        ).toMatch(/rate limit/i)
    })

    it('reports a rate limit on 429 too', () => {
        expect(failure(429, { 'ratelimit-remaining': '0' }).message).toMatch(
            /rate limit/i
        )
    })

    it('includes the reset time when the header is present', () => {
        expect(
            failure(403, {
                'x-ratelimit-remaining': '0',
                'x-ratelimit-reset': '1787644800',
            }).message
        ).toMatch(/2026-08-2\dT/)
    })

    it('reports a secondary rate limit as a rate limit, not a permissions problem', () => {
        expect(
            failure(
                403,
                { 'retry-after': '60', 'x-ratelimit-remaining': '4998' },
                'api.github.com'
            ).message
        ).toMatch(/rate limit/i)
    })

    it('names the retry delay so the wait is knowable', () => {
        expect(failure(429, { 'retry-after': '60' }).message).toMatch(
            /retry after 60s/
        )
    })

    it('keeps the status of any other failure', () => {
        const error = failure(500)

        expect(error).toBeInstanceOf(ApiError)
        expect(error.status).toBe(500)
        expect(error.message).toMatch(/500/)
    })
})

describe('orNull', () => {
    it('reads a 404 as an absent resource', async () => {
        await expect(orNull(Promise.reject(failure(404)))).resolves.toBeNull()
    })

    it('rethrows every other failure', async () => {
        await expect(orNull(Promise.reject(failure(401)))).rejects.toThrow(
            /token/
        )
    })
})

describe('unreachable', () => {
    it('names the host and keeps the cause text', () => {
        const error = unreachable('gitlab.example.com', new Error('offline'))

        expect(error).toBeInstanceOf(ApiError)
        expect(error.message).toMatch(/gitlab\.example\.com/)
        expect(error.message).toMatch(/offline/)
    })
})

describe('retryingFetch', () => {
    function counter(responses: (Error | Response)[]): {
        calls: () => number
        fetchImpl: FetchLike
    } {
        let index = 0

        const fetchImpl: FetchLike = async () => {
            const next = responses[Math.min(index, responses.length - 1)]!

            index += 1

            if (next instanceof Error) {
                throw next
            }

            return new Response('', {
                headers: next.headers,
                status: next.status,
            })
        }

        return { calls: () => index, fetchImpl }
    }

    const NO_WAIT = { minTimeout: 0 }

    async function send(fetchImpl: FetchLike): Promise<Response> {
        return await retryingFetch(fetchImpl, NO_WAIT)('https://h/x')
    }

    it('returns a first-try success without retrying', async () => {
        const { calls, fetchImpl } = counter([response(200)])

        expect((await send(fetchImpl)).status).toBe(200)
        expect(calls()).toBe(1)
    })

    it('retries a 503 and returns the success that follows', async () => {
        const { calls, fetchImpl } = counter([response(503), response(200)])

        expect((await send(fetchImpl)).status).toBe(200)
        expect(calls()).toBe(2)
    })

    it('retries a thrown network error and returns the success that follows', async () => {
        const { calls, fetchImpl } = counter([
            new Error('socket hang up'),
            response(200),
        ])

        expect((await send(fetchImpl)).status).toBe(200)
        expect(calls()).toBe(2)
    })

    it('gives the 5xx back once the attempts run out, so the caller still fails', async () => {
        const { calls, fetchImpl } = counter([response(503)])

        expect((await send(fetchImpl)).status).toBe(503)
        expect(calls()).toBe(RETRY_ATTEMPTS)
    })

    it('rethrows once a thrown error survives every attempt', async () => {
        const { calls, fetchImpl } = counter([new Error('offline')])

        await expect(send(fetchImpl)).rejects.toThrow(/offline/)
        expect(calls()).toBe(RETRY_ATTEMPTS)
    })

    it('does not retry a 401, so a bad token still fails on the first call', async () => {
        const { calls, fetchImpl } = counter([response(401)])

        expect((await send(fetchImpl)).status).toBe(401)
        expect(calls()).toBe(1)
    })

    it('does not retry a 429, whose reset time is the real answer', async () => {
        const { calls, fetchImpl } = counter([
            response(429, { 'ratelimit-remaining': '0' }),
        ])

        expect((await send(fetchImpl)).status).toBe(429)
        expect(calls()).toBe(1)
    })

    it('does not retry a 404, which callers read as an absent resource', async () => {
        const { calls, fetchImpl } = counter([response(404)])

        expect((await send(fetchImpl)).status).toBe(404)
        expect(calls()).toBe(1)
    })

    it('backs off between attempts instead of hammering the host', async () => {
        const waits: number[] = []
        const { fetchImpl } = counter([response(503)])

        await retryingFetch(fetchImpl, {
            ...RETRY_DELAYS,
            onFailedAttempt: (context: RetryContext) => {
                waits.push(context.retryDelay)
            },
        })('https://h/x')
        expect(waits).toEqual([250, 750])
    })

    it('passes the init through on every attempt', async () => {
        const seen: (RequestInit | undefined)[] = []
        let index = 0

        const fetchImpl: FetchLike = async (_url, init) => {
            seen.push(init)
            index += 1

            return response(index === 1 ? 503 : 200)
        }

        const init = { headers: { authorization: 'Bearer t' } }

        await retryingFetch(fetchImpl, NO_WAIT)('https://h/x', init)
        expect(seen).toEqual([init, init])
    })
})

describe('timedFetch', () => {
    it('aborts a request the host never answers', async () => {
        const server = Bun.serve({
            fetch: () => new Promise<Response>(() => {}),
            port: 0,
        })

        try {
            await expect(
                timedFetch(50)(`http://127.0.0.1:${server.port}/`)
            ).rejects.toThrow(/timed? ?out|abort/i)
        } finally {
            await server.stop(true)
        }
    })

    it('keeps a signal the caller already passed', async () => {
        let seen: AbortSignal | null | undefined

        const base: FetchLike = async (_url, init) => {
            seen = init?.signal

            return response(200)
        }

        const controller = new AbortController()

        await timedFetch(50, base)('https://h/x', {
            signal: controller.signal,
        })
        expect(seen).toBe(controller.signal)
    })

    it('adds a timeout signal and keeps the rest of the init', async () => {
        let seen: RequestInit | undefined

        const base: FetchLike = async (_url, init) => {
            seen = init

            return response(200)
        }

        await timedFetch(50, base)('https://h/x', { method: 'POST' })
        expect(seen?.method).toBe('POST')
        expect(seen?.signal).toBeInstanceOf(AbortSignal)
    })
})
