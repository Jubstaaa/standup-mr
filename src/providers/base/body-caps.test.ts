import { describe, expect, it } from 'vitest'

import { GitHubProvider } from '../github/github'
import { GitLabProvider } from '../gitlab/gitlab'
import {
    ApiError,
    cappedJsonFetch,
    JSON_BYTES_CAP,
    LOG_BYTES_CAP,
    readTail,
    tailTextFetch,
} from './http'

async function readJson(
    response: Response,
    maxBytes: number = JSON_BYTES_CAP
): Promise<unknown> {
    const fetchJson = cappedJsonFetch(async () => response, 'h', maxBytes)
    const capped = await fetchJson('https://h/api/v4/events')

    return capped.status === 200 ? await capped.json() : null
}

function streamed(text: string, init: ResponseInit = {}): Response {
    const bytes = new TextEncoder().encode(text)
    const body = new ReadableStream<Uint8Array>({
        start(controller) {
            for (let at = 0; at < bytes.length; at += 4096) {
                controller.enqueue(bytes.subarray(at, at + 4096))
            }

            controller.close()
        },
    })

    return new Response(body, { status: 200, ...init })
}

describe('readTail', () => {
    it('returns a small body whole', async () => {
        await expect(readTail(streamed('hello'), 100)).resolves.toBe('hello')
    })

    it('keeps only the last bytes of an oversized body', async () => {
        const text = `${'x'.repeat(50_000)}error: the end`
        const tail = await readTail(streamed(text), 1000)

        expect(tail).toMatch(/^\[log truncated to its last 1000 bytes\]\n/)
        expect(tail.endsWith(`${'x'.repeat(986)}error: the end`)).toBe(true)
    })
})

describe('cappedJsonFetch', () => {
    it('parses a body under the cap', async () => {
        await expect(readJson(streamed('{"a":1}'), 100)).resolves.toEqual({
            a: 1,
        })
    })

    it('refuses a body over the cap instead of buffering it', async () => {
        const body = JSON.stringify({ blob: 'x'.repeat(5000) })

        await expect(readJson(streamed(body), 1000)).rejects.toThrow(
            /h sent more than 1000 bytes for \/api\/v4\/events/
        )
    })

    it('stops pulling the stream once the cap is crossed', async () => {
        let pulled = 0
        const body = new ReadableStream<Uint8Array>({
            pull(controller) {
                pulled += 1
                controller.enqueue(new Uint8Array(400))
            },
        })

        await expect(readJson(new Response(body), 1000)).rejects.toThrow(
            /sent more than 1000 bytes/
        )
        expect(pulled).toBeLessThan(10)
    })

    it('names a non-JSON answer without echoing the parser error', async () => {
        const page = streamed('<html>sign in</html>', {
            headers: { 'content-type': 'text/html' },
        })
        const failure = readJson(page, 1000)

        await expect(failure).rejects.toBeInstanceOf(ApiError)
        await expect(failure).rejects.toThrow(
            'h answered /api/v4/events with something that is not JSON (content-type text/html).'
        )
    })

    it('keeps the status and body of a failed request for the caller', async () => {
        const fetchJson = cappedJsonFetch(
            async () => new Response('{"message":"404"}', { status: 404 }),
            'h'
        )
        const answer = await fetchJson('https://h/api/v4/user')

        expect(answer.status).toBe(404)
        expect(answer.url).toBe('https://h/api/v4/user')
    })

    it('reports a connection that drops mid-body as unreachable', async () => {
        const body = new ReadableStream<Uint8Array>({
            start(controller) {
                controller.enqueue(new TextEncoder().encode('{"a":'))
                controller.error(new Error('socket hang up'))
            },
        })
        const error = await readJson(new Response(body)).catch(
            (caught: unknown) => caught
        )

        expect(error).toBeInstanceOf(ApiError)
        expect(String(error)).toMatch(/Could not reach h: socket hang up/)
    })
})

describe('tailTextFetch', () => {
    it('keeps the last bytes of an oversized log', async () => {
        const huge = `${'x'.repeat(LOG_BYTES_CAP + 10_000)}\nerror: boom`
        const fetchLog = tailTextFetch(async () => streamed(huge), 'h')

        const log = await (await fetchLog('https://h/log')).text()

        expect(log).toMatch(/^\[log truncated to its last 2 MiB\]\n/)
        expect(log.endsWith('error: boom')).toBe(true)
    })

    it('passes a failed response through untouched', async () => {
        const fetchLog = tailTextFetch(
            async () => new Response(null, { status: 404 }),
            'h'
        )

        expect((await fetchLog('https://h/log')).status).toBe(404)
    })
})

describe('provider body caps', () => {
    it('caps a GitLab job trace', async () => {
        const huge = `${'x'.repeat(LOG_BYTES_CAP + 10_000)}\nerror: boom`
        const gl = new GitLabProvider('h', 't', async () => streamed(huge))

        const trace = await gl.getText(1, 2)

        expect(trace).toMatch(/^\[log truncated to its last 2 MiB\]\n/)
        expect(trace.endsWith('error: boom')).toBe(true)
    })

    it('refuses an oversized GitLab json response', async () => {
        const body = JSON.stringify(['x'.repeat(JSON_BYTES_CAP)])
        const gl = new GitLabProvider('h', 't', async () => streamed(body))

        await expect(gl.getIdentity()).rejects.toThrow(
            /sent more than 8 MiB for \/api\/v4\/user/
        )
    })

    it('refuses an oversized GitHub json response', async () => {
        const body = JSON.stringify(['x'.repeat(JSON_BYTES_CAP)])
        const gh = new GitHubProvider('github.com', 't', async () =>
            streamed(body)
        )

        await expect(gh.getIdentity()).rejects.toThrow(/sent more than/)
    })
})

function pulledOnDemand(total: number, chunk = 64 * 1024) {
    let produced = 0
    let cancelled = false
    const body = new ReadableStream<Uint8Array>(
        {
            cancel() {
                cancelled = true
            },
            pull(controller) {
                if (produced >= total) {
                    return controller.close()
                }

                produced += chunk
                controller.enqueue(new Uint8Array(chunk).fill(0x78))
            },
        },
        { highWaterMark: 0 }
    )

    return {
        cancelled: () => cancelled,
        produced: () => produced,
        response: new Response(body),
    }
}

describe('memory bound', () => {
    const MIB = 1024 * 1024

    it('stops pulling a JSON body once it passes the cap', async () => {
        const source = pulledOnDemand(100 * MIB)

        await expect(readJson(source.response, MIB)).rejects.toThrow(
            /more than 1 MiB/
        )
        expect(source.produced()).toBeLessThanOrEqual(MIB + 2 * 64 * 1024)
    })

    it('cancels the body after a capped read', async () => {
        const source = pulledOnDemand(100 * MIB)

        await expect(readJson(source.response, MIB)).rejects.toThrow()
        expect(source.cancelled()).toBe(true)
    })
})
