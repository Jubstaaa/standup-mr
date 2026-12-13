import type { AxiosRequestConfig } from 'axios'
import type { LookupAddress } from 'node:dns'
import type { RequestListener, Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import axios from 'axios'
import { createServer } from 'node:http'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import type { Lookup } from './ssrf'

import {
    blockedSet,
    createGuardedFetch,
    createGuardedLookup,
    createHostCheck,
    guardedRequestConfig,
} from './ssrf'
import { MAX_REDIRECTS } from './ssrf.constants'

interface Probe {
    close: () => Promise<void>
    connections: () => number
    port: number
    requests: () => number
    reset: () => void
}

const NO_BLOCKED = blockedSet([])
const GUARD_MESSAGE = /private or reserved address/

function countingLookup(resolve: (call: number) => string) {
    let calls = 0

    const lookup: Lookup = (_host, options, callback) => {
        calls += 1
        const address = resolve(calls)
        const family = address.includes(':') ? 6 : 4

        if (options.all) {
            callback(null, [{ address, family }] satisfies LookupAddress[])

            return
        }

        callback(null, address, family)
    }

    return { calls: () => calls, lookup }
}

async function listen(handler: RequestListener): Promise<Probe> {
    let connections = 0
    let requests = 0
    const server: Server = createServer((incoming, response) => {
        requests += 1
        handler(incoming, response)
    })

    server.on('connection', () => {
        connections += 1
    })
    await new Promise<void>(resolve => {
        server.listen(0, '127.0.0.1', resolve)
    })

    return {
        close: () =>
            new Promise<void>(resolve => {
                server.closeAllConnections()
                server.close(() => resolve())
            }),
        connections: () => connections,
        port: (server.address() as AddressInfo).port,
        requests: () => requests,
        reset: () => {
            connections = 0
            requests = 0
        },
    }
}

function request(
    url: string,
    lookup: Lookup,
    overrides: Partial<AxiosRequestConfig> = {}
) {
    return axios.request({
        ...guardedRequestConfig(url, undefined, lookup, NO_BLOCKED),
        ...overrides,
    })
}

describe('the SSRF guard hooks in the real runtime', () => {
    let target: Probe
    let redirector: Probe
    let loop: Probe
    let redirectTo = ''

    beforeAll(async () => {
        target = await listen((_request, response) => {
            response.end('reached')
        })
        redirector = await listen((_incoming, response) => {
            response.statusCode = 302
            response.setHeader('location', redirectTo)
            response.end()
        })
        loop = await listen((_incoming, response) => {
            response.statusCode = 302
            response.setHeader('location', `http://hop.test:${loop.port}/`)
            response.end()
        })
    })

    afterAll(async () => {
        await Promise.all([target.close(), redirector.close(), loop.close()])
    })

    describe('guarded lookup', () => {
        test('rejects a hostname that really resolves to loopback and never connects', async () => {
            target.reset()
            const lookup = createGuardedLookup(NO_BLOCKED)

            await expect(
                request(`http://localhost:${target.port}/`, lookup)
            ).rejects.toThrow(GUARD_MESSAGE)
            expect(target.connections()).toBe(0)
        })

        test.each(['127.0.0.1', '10.0.0.5', '192.168.1.10', '169.254.169.254'])(
            'rejects a hostname resolving to %s and never connects',
            async address => {
                target.reset()
                const lookup = createGuardedLookup(
                    NO_BLOCKED,
                    countingLookup(() => address).lookup
                )

                await expect(
                    request(`http://rebind.test:${target.port}/`, lookup)
                ).rejects.toThrow(GUARD_MESSAGE)
                expect(target.connections()).toBe(0)
            }
        )

        test('rejects a mixed public and private answer and never connects', async () => {
            target.reset()

            const mixed: Lookup = (_host, _options, callback) => {
                callback(null, [
                    { address: '8.8.8.8', family: 4 },
                    { address: '127.0.0.1', family: 4 },
                ])
            }

            const lookup = createGuardedLookup(NO_BLOCKED, mixed)

            await expect(
                request(`http://mixed.test:${target.port}/`, lookup)
            ).rejects.toThrow(GUARD_MESSAGE)
            expect(target.connections()).toBe(0)
        })

        test('rejects an address in the blocked set even when it is public', async () => {
            target.reset()
            const lookup = createGuardedLookup(
                blockedSet(['127.0.0.1']),
                countingLookup(() => '127.0.0.1').lookup
            )

            await expect(
                request(`http://blocked.test:${target.port}/`, lookup)
            ).rejects.toThrow(GUARD_MESSAGE)
            expect(target.connections()).toBe(0)
        })

        test('literal private addresses are refused before any socket is opened', async () => {
            target.reset()
            const fetchImpl = createGuardedFetch(createGuardedLookup())

            await expect(
                fetchImpl(`https://127.0.0.1/`, undefined)
            ).rejects.toThrow(GUARD_MESSAGE)
            await expect(
                fetchImpl(`http://127.0.0.1:${target.port}/`, undefined)
            ).rejects.toThrow(/Only https/)
            expect(target.connections()).toBe(0)
        })

        test('the production fetch rejects a loopback hostname with the guard error', async () => {
            const { calls, lookup } = countingLookup(() => '127.0.0.1')
            const fetchImpl = createGuardedFetch(
                createGuardedLookup(NO_BLOCKED, lookup)
            )

            await expect(
                fetchImpl('https://internal.test/', undefined)
            ).rejects.toThrow(GUARD_MESSAGE)
            expect(calls()).toBeGreaterThan(0)
        })
    })

    describe('lookup pinning', () => {
        test('a host check that saw a public answer does not vouch for a later loopback answer', async () => {
            target.reset()
            const flipping = countingLookup(call =>
                call === 1 ? '8.8.8.8' : '127.0.0.1'
            )
            const lookup = createGuardedLookup(NO_BLOCKED, flipping.lookup)

            await createHostCheck(lookup)('pin.test')
            expect(flipping.calls()).toBe(1)

            await expect(
                request(`http://pin.test:${target.port}/`, lookup)
            ).rejects.toThrow(GUARD_MESSAGE)
            expect(flipping.calls()).toBe(2)
            expect(target.connections()).toBe(0)
        })
    })

    describe('redirects', () => {
        const toLoopback = countingLookup(() => '127.0.0.1').lookup

        test.each([
            [
                'a private literal',
                () => 'https://127.0.0.1/',
                /private or reserved/,
            ],
            [
                'a link-local literal',
                () => 'https://169.254.169.254/',
                /private or reserved/,
            ],
            [
                'a plain http target',
                () => `http://127.0.0.1:${target.port}/`,
                /Only https/,
            ],
            [
                'a non-default port',
                () => `https://127.0.0.1:${target.port}/`,
                /default https port/,
            ],
        ])(
            'beforeRedirect stops a hop to %s',
            async (_name, location, message) => {
                target.reset()
                redirector.reset()
                redirectTo = location()

                await expect(
                    request(
                        `http://allowed.test:${redirector.port}/`,
                        toLoopback
                    )
                ).rejects.toThrow(message)
                expect(redirector.requests()).toBe(1)
                expect(target.connections()).toBe(0)
            }
        )

        test('refuses a redirect to a non-https scheme', async () => {
            target.reset()
            redirectTo = `ftp://127.0.0.1:${target.port}/`

            await expect(
                request(`http://allowed.test:${redirector.port}/`, toLoopback)
            ).rejects.toThrow(/Only https|Unsupported protocol/)
            expect(target.connections()).toBe(0)
        })

        test('fails a redirect chain longer than MAX_REDIRECTS', async () => {
            loop.reset()

            await expect(
                request(`http://hop.test:${loop.port}/`, toLoopback, {
                    beforeRedirect: () => undefined,
                })
            ).rejects.toThrow(/redirects exceeded/i)
            expect(loop.requests()).toBe(MAX_REDIRECTS + 1)
        })
    })

    describe('runtime self-check', () => {
        test('the runtime invokes the lookup hook for the real connection', async () => {
            target.reset()
            const counting = countingLookup(() => '127.0.0.1')

            const response = await request(
                `http://selfcheck.test:${target.port}/`,
                counting.lookup,
                { responseType: 'text' }
            )

            expect(counting.calls()).toBeGreaterThan(0)
            expect(response.data).toBe('reached')
            expect(target.connections()).toBe(1)
        })

        test('the guarded lookup is invoked by the runtime and decides the outcome', async () => {
            target.reset()
            const counting = countingLookup(() => '127.0.0.1')
            const lookup = createGuardedLookup(NO_BLOCKED, counting.lookup)

            await expect(
                request(`http://guarded-selfcheck.test:${target.port}/`, lookup)
            ).rejects.toThrow(GUARD_MESSAGE)

            expect(counting.calls()).toBeGreaterThan(0)
            expect(target.connections()).toBe(0)
        })
    })
})
