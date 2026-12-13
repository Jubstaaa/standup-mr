import { postWebhook } from '#notify/notify'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { GitHubProvider } from '../github/github'
import { GitLabProvider } from '../gitlab/gitlab'

function captureSignals() {
    const signals: (AbortSignal | null | undefined)[] = []
    const spy = vi
        .spyOn(globalThis, 'fetch')
        .mockImplementation(
            async (_url: Request | string | URL, init?: RequestInit) => {
                signals.push(init?.signal)

                return new Response(
                    JSON.stringify({ id: 1, login: 'me', username: 'me' }),
                    {
                        status: 200,
                    }
                )
            }
        )

    return { signals, spy }
}

describe('default transport', () => {
    let restore: (() => void) | undefined

    afterEach(() => restore?.())

    it('times out GitHub API calls', async () => {
        const { signals, spy } = captureSignals()

        restore = () => spy.mockRestore()
        await new GitHubProvider('github.com', 'tok').getIdentity()
        expect(signals[0]).toBeInstanceOf(AbortSignal)
    })

    it('times out GitLab API calls', async () => {
        const { signals, spy } = captureSignals()

        restore = () => spy.mockRestore()
        await new GitLabProvider('gitlab.com', 'tok').getIdentity()
        expect(signals[0]).toBeInstanceOf(AbortSignal)
    })

    it('times out webhook posts', async () => {
        const { signals, spy } = captureSignals()

        restore = () => spy.mockRestore()
        await postWebhook('https://hooks.slack.com/services/x', 'hi')
        expect(signals[0]).toBeInstanceOf(AbortSignal)
    })
})
