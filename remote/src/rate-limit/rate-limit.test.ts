import { describe, expect, test } from 'bun:test'

import { subnetKey } from './rate-limit'

describe('subnetKey', () => {
    test('keeps an IPv4 address, also when IPv6 wraps it', () => {
        expect(subnetKey('203.0.113.9')).toBe('203.0.113.9')
        expect(subnetKey('::ffff:203.0.113.9')).toBe('203.0.113.9')
    })

    test('folds an IPv6 address into its /56, so one network shares a limit', () => {
        expect(subnetKey('2001:db8:abcd:12ff:1::1')).toBe(
            '2001:db8:abcd:1200::/56'
        )
        expect(subnetKey('2001:db8:abcd:1201:ffff::9')).toBe(
            subnetKey('2001:db8:abcd:12ff:1::1')
        )
    })

    test('leaves an unparsable value as it is', () => {
        expect(subnetKey('')).toBe('')
    })
})
