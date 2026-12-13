import { afterEach, describe, expect, it, vi } from 'vitest'

import { collect } from './tools'

afterEach(() => {
    vi.spyOn(globalThis, 'fetch').mockRestore()
})

describe('collect warnings', () => {
    it('returns an empty GitHub events feed warning in the report', async () => {
        vi.spyOn(globalThis, 'fetch').mockImplementation(
            async (url: unknown) => {
                const target = String(url)

                if (target.endsWith('/user')) {
                    return new Response(JSON.stringify({ id: 1, login: 'dev' }))
                }

                if (target.includes('search/issues')) {
                    return new Response(
                        JSON.stringify({ items: [], total_count: 0 })
                    )
                }

                return new Response('[]')
            }
        )

        const report = await collect({
            host: 'github.com',
            provider: 'github',
            token: 't',
        })

        expect(report.warnings.join('')).toMatch(/events feed/)
    })
})
