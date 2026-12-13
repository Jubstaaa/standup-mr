import { randomBytes } from 'node:crypto'
import { beforeEach, describe, expect, test } from 'vitest'

import type { NewAccount } from '../accounts/accounts.types'

import { Store } from './store'
import { startConnection } from './store.fixtures'

let store: Store
let connectionId: string

beforeEach(() => {
    store = new Store(':memory:', randomBytes(32))
    connectionId = startConnection(store).connectionId
})

function account(overrides: Partial<NewAccount> = {}): NewAccount {
    return {
        accessToken: 'access',
        connectionId,
        expiresAt: 100,
        host: 'github.com',
        provider: 'github',
        refreshToken: 'refresh',
        source: 'oauth',
        username: 'ilker',
        ...overrides,
    }
}

describe('AccountRepository', () => {
    test('adds an account and lists it with its tokens', () => {
        const added = store.accounts.add(account())

        expect(store.accounts.list(connectionId)).toEqual([added])
        expect(added).toMatchObject({
            accessToken: 'access',
            refreshToken: 'refresh',
        })
    })

    test('replaces the account for the same host instead of adding one', () => {
        const first = store.accounts.add(account())
        const second = store.accounts.add(
            account({
                accessToken: 'pat',
                expiresAt: null,
                refreshToken: null,
                source: 'pat',
                username: 'other',
            })
        )

        expect(second.id).toBe(first.id)
        expect(store.accounts.list(connectionId)).toEqual([
            {
                ...first,
                accessToken: 'pat',
                expiresAt: null,
                refreshToken: null,
                source: 'pat',
                username: 'other',
            },
        ])
    })

    test('lists accounts by provider, then host', () => {
        store.accounts.add(account({ host: 'gitlab.com', provider: 'gitlab' }))
        store.accounts.add(account({ host: 'z.example.com' }))
        store.accounts.add(account())
        expect(
            store.accounts
                .list(connectionId)
                .map(a => `${a.provider}/${a.host}`)
        ).toEqual([
            'github/github.com',
            'github/z.example.com',
            'gitlab/gitlab.com',
        ])
    })

    test('keeps the refresh token when a refresh does not return one', () => {
        const { id } = store.accounts.add(account())

        store.accounts.updateTokens(id, {
            accessToken: 'new',
            expiresAt: 200,
            refreshToken: null,
        })
        expect(store.accounts.list(connectionId)[0]).toMatchObject({
            accessToken: 'new',
            expiresAt: 200,
            refreshToken: 'refresh',
        })
    })

    test('removes an account only from its own connection', () => {
        const { id } = store.accounts.add(account())

        store.accounts.remove('another-connection', id)
        expect(store.accounts.list(connectionId)).toHaveLength(1)
        store.accounts.remove(connectionId, id)
        expect(store.accounts.list(connectionId)).toEqual([])
    })

    test('refuses to update the tokens of an account that is gone', () => {
        expect(() =>
            store.accounts.updateTokens('missing', {
                accessToken: 'a',
                expiresAt: null,
                refreshToken: null,
            })
        ).toThrow(/missing/)
    })

    test('lets one caller claim a refresh until it ends or expires', () => {
        const { id } = store.accounts.add(account())

        expect(store.accounts.claimRefresh(id, 0, 1_000)).toBe(true)
        expect(store.accounts.claimRefresh(id, 500, 1_500)).toBe(false)
        expect(store.accounts.claimRefresh(id, 1_000, 2_000)).toBe(true)
        store.accounts.releaseRefresh(id)
        expect(store.accounts.claimRefresh(id, 1_100, 2_100)).toBe(true)
    })

    test('saving renewed tokens ends the refresh claim', () => {
        const { id } = store.accounts.add(account())

        store.accounts.claimRefresh(id, 0, 1_000)
        store.accounts.updateTokens(id, {
            accessToken: 'a',
            expiresAt: null,
            refreshToken: null,
        })
        expect(store.accounts.claimRefresh(id, 10, 1_010)).toBe(true)
    })
})
