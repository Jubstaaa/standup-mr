import { afterEach, describe, expect, test, vi } from 'vitest'

import { logger } from '../logger/logger'
import { listen, shutdown } from './lifecycle'

const servers: ReturnType<typeof Bun.serve>[] = []

afterEach(async () => {
    for (const server of servers.splice(0)) {
        await server.stop(true)
    }
})

function started() {
    const server = Bun.serve({ fetch: () => new Response('ok'), port: 0 })

    servers.push(server)

    return server
}

describe('listen', () => {
    test('exits with 1 when the port cannot be bound', () => {
        const { port } = started()
        const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})

        try {
            let code: number | undefined
            const server = listen(
                () => new Response('ok'),
                Number(port),
                exit => {
                    code = exit
                }
            )

            expect(server).toBeUndefined()
            expect(code).toBe(1)
            expect(String(logged.mock.calls[0])).toContain(String(port))
        } finally {
            logged.mockRestore()
        }
    })
})

describe('shutdown', () => {
    test('stops the scheduler, closes the server and the store, exits 0', async () => {
        const server = started()
        const order: string[] = []
        const code = await new Promise<number>(resolve => {
            void shutdown({
                closeStore: () => order.push('store'),
                exit: resolve,
                server,
                stopScheduler: async () => {
                    order.push('scheduler')
                },
                timeoutMs: 1_000,
            })
        })

        expect(code).toBe(0)
        expect(order).toEqual(['scheduler', 'store'])
        expect(
            await fetch(`http://127.0.0.1:${server.port}/`).catch(() => null)
        ).toBeNull()
    })

    test('forces the exit when closing hangs', async () => {
        const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})

        try {
            const code = await new Promise<number>(resolve => {
                void shutdown({
                    closeStore: () => {},
                    exit: resolve,
                    server: started(),
                    stopScheduler: () => new Promise<void>(() => {}),
                    timeoutMs: 50,
                })
            })

            expect(code).toBe(1)
        } finally {
            logged.mockRestore()
        }
    })

    test('exits 1 and logs when a step of the shutdown throws', async () => {
        const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})

        try {
            const code = await new Promise<number>(resolve => {
                void shutdown({
                    closeStore: () => {
                        throw new Error('database is locked')
                    },
                    exit: resolve,
                    server: started(),
                    stopScheduler: async () => {},
                    timeoutMs: 1_000,
                })
            })

            expect(code).toBe(1)
            expect(logged.mock.calls.flat().join(' ')).toContain(
                'database is locked'
            )
        } finally {
            logged.mockRestore()
        }
    })
})
