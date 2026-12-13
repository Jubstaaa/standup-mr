import { describe, expect, test, vi } from 'vitest'

import { AccountError } from '../accounts/accounts'
import { logger } from '../logger/logger'
import { ScheduleError } from '../schedule/schedule'
import { HostError } from '../ssrf/ssrf'
import { digestErrorCode, hostErrorCode } from './connect-errors'

function logged(run: () => unknown): { lines: string; result: unknown } {
    const spy = vi.spyOn(logger, 'error').mockImplementation(() => {})

    try {
        const result = run()

        return { lines: spy.mock.calls.flat().join(' '), result }
    } finally {
        spy.mockRestore()
    }
}

describe('hostErrorCode', () => {
    test('uses the code a HostError carries, quietly', () => {
        const { lines, result } = logged(() =>
            hostErrorCode(new HostError('bad', 'host-port'))
        )

        expect(result).toBe('host-port')
        expect(lines).toBe('')
    })

    test('logs anything else before falling back', () => {
        const { lines, result } = logged(() =>
            hostErrorCode(new Error('EAI_AGAIN'), 'token-rejected')
        )

        expect(result).toBe('token-rejected')
        expect(lines).toContain('EAI_AGAIN')
    })
})

describe('digestErrorCode', () => {
    test.each([
        [new AccountError('expired'), 'account-expired'],
        [
            new ScheduleError('none', 'schedule-no-webhook'),
            'schedule-no-webhook',
        ],
        [
            new ScheduleError('none', 'schedule-accounts-unreadable'),
            'schedule-accounts-unreadable',
        ],
    ])('maps %p', (error, code) => {
        expect(logged(() => digestErrorCode(error)).result).toBe(code)
    })

    test('logs an unexpected failure and calls it a failed test', () => {
        const { lines, result } = logged(() =>
            digestErrorCode(new Error('HTTP 404 from hooks.slack.com'))
        )

        expect(result).toBe('test-failed')
        expect(lines).toContain('HTTP 404')
    })
})
