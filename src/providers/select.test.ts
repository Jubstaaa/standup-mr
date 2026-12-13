import { describe, expect, it } from 'vitest'

import { chooseKind, connect } from './select'

const NONE = { github: () => [], gitlab: () => [] }

const EXPLODING = {
    github: (): string[] => {
        throw new Error('probed gh')
    },
    gitlab: (): string[] => {
        throw new Error('probed glab')
    },
}

describe('chooseKind', () => {
    it('obeys the explicit flag', () => {
        expect(chooseKind({ env: {}, probe: NONE, provider: 'github' })).toBe(
            'github'
        )
        expect(chooseKind({ env: {}, probe: NONE, provider: 'gitlab' })).toBe(
            'gitlab'
        )
    })

    it('obeys the environment variable when no flag is given', () => {
        expect(
            chooseKind({ env: { STANDUP_PROVIDER: 'github' }, probe: NONE })
        ).toBe('github')
    })

    it('rejects an unknown provider name', () => {
        expect(() =>
            chooseKind({ env: {}, probe: NONE, provider: 'bitbucket' })
        ).toThrow(/bitbucket/)
    })

    it('recognises the two public hosts', () => {
        expect(chooseKind({ env: {}, host: 'github.com', probe: NONE })).toBe(
            'github'
        )
        expect(chooseKind({ env: {}, host: 'GitLab.com', probe: NONE })).toBe(
            'gitlab'
        )
    })

    it('recognises a self-hosted host by name, so existing invocations keep working', () => {
        expect(
            chooseKind({ env: {}, host: 'gitlab.example.com', probe: NONE })
        ).toBe('gitlab')
        expect(
            chooseKind({ env: {}, host: 'github.acme.com', probe: NONE })
        ).toBe('github')
    })

    it('lets an explicit host win over ambient environment variables', () => {
        const env = { GITLAB_TOKEN: 'glpat-x' }

        expect(chooseKind({ env, host: 'github.com', probe: NONE })).toBe(
            'github'
        )
    })

    it('lets an explicit host win over STANDUP_PROVIDER', () => {
        const env = { STANDUP_PROVIDER: 'gitlab' }

        expect(chooseKind({ env, host: 'github.com', probe: NONE })).toBe(
            'github'
        )
    })

    it('asks for --provider when the host name says nothing', () => {
        expect(() =>
            chooseKind({ env: {}, host: 'git.acme.com', probe: NONE })
        ).toThrow(/--provider/)
    })

    it('still reads the environment when the host name says nothing', () => {
        expect(
            chooseKind({
                env: { GITLAB_TOKEN: 'glpat' },
                host: 'git.acme.com',
                probe: NONE,
            })
        ).toBe('gitlab')
    })

    it('uses whichever environment pair is configured', () => {
        expect(chooseKind({ env: { GITHUB_TOKEN: 'ghp' }, probe: NONE })).toBe(
            'github'
        )
        expect(chooseKind({ env: { GITLAB_HOST: 'h' }, probe: NONE })).toBe(
            'gitlab'
        )
    })

    it('refuses to guess when both environment pairs are configured', () => {
        const env = { GITHUB_TOKEN: 'ghp', GITLAB_TOKEN: 'glpat' }

        expect(() => chooseKind({ env, probe: NONE })).toThrow(
            /Both GITHUB_\* and GITLAB_\*/
        )
    })

    it('lets a configured GITLAB_HOST win over an ambient GITHUB_TOKEN', () => {
        const env = {
            GITHUB_TOKEN: 'ghp',
            GITLAB_HOST: 'gitlab.example.com',
            GITLAB_TOKEN: 'glpat',
        }

        expect(chooseKind({ env, probe: NONE })).toBe('gitlab')
    })

    it('lets a configured GITHUB_HOST win over an ambient GITLAB_TOKEN', () => {
        const env = { GITHUB_HOST: 'github.acme.com', GITLAB_TOKEN: 'glpat' }

        expect(chooseKind({ env, probe: NONE })).toBe('github')
    })

    it('still refuses to guess when both pairs name a host', () => {
        const env = {
            GITHUB_HOST: 'github.acme.com',
            GITLAB_HOST: 'gitlab.acme.com',
        }

        expect(() => chooseKind({ env, probe: NONE })).toThrow(
            /Both GITHUB_\* and GITLAB_\*/
        )
    })

    it('falls back to whichever cli is authenticated', () => {
        const onlyGh = { github: () => ['github.com'], gitlab: () => [] }
        const onlyGlab = {
            github: () => [],
            gitlab: () => ['gitlab.example.com'],
        }

        expect(chooseKind({ env: {}, probe: onlyGh })).toBe('github')
        expect(chooseKind({ env: {}, probe: onlyGlab })).toBe('gitlab')
    })

    it('refuses to guess when both clis are authenticated', () => {
        const both = {
            github: () => ['github.com'],
            gitlab: () => ['gitlab.com'],
        }

        expect(() => chooseKind({ env: {}, probe: both })).toThrow(
            /Both gh and glab are authenticated/
        )
    })

    it('explains itself when nothing at all is configured', () => {
        expect(() => chooseKind({ env: {}, probe: NONE })).toThrow(
            /No provider configured/
        )
    })

    it('rejects an unknown STANDUP_PROVIDER value and names the variable', () => {
        expect(() =>
            chooseKind({ env: { STANDUP_PROVIDER: 'bitbucket' }, probe: NONE })
        ).toThrow(/STANDUP_PROVIDER/)
    })
})

describe('connect', () => {
    it('builds a github provider on the public host by default', () => {
        const provider = connect({
            env: {},
            probe: NONE,
            provider: 'github',
            token: 'ghp',
        })

        expect(provider.kind).toBe('github')
    })

    it('builds a github provider for an enterprise host', () => {
        const provider = connect({
            env: {},
            host: 'git.acme.com',
            probe: NONE,
            provider: 'github',
            token: 'ghp',
        })

        expect(provider.kind).toBe('github')
    })

    it('builds a gitlab provider', () => {
        const provider = connect({
            env: {},
            host: 'gitlab.example.com',
            probe: NONE,
            provider: 'gitlab',
            token: 'glpat',
        })

        expect(provider.kind).toBe('gitlab')
    })

    it('reports a missing token instead of building a broken provider', () => {
        expect(() =>
            connect({
                env: {},
                host: 'gitlab.example.com',
                probe: NONE,
                provider: 'gitlab',
            })
        ).toThrow(/No token/)
    })

    it('does not probe gh when the github host is given explicitly', () => {
        expect(() =>
            connect({
                env: {},
                host: 'github.com',
                probe: EXPLODING,
                provider: 'github',
                token: 'ghp',
            })
        ).not.toThrow()
    })

    it('does not probe glab when the gitlab host is given explicitly', () => {
        expect(() =>
            connect({
                env: {},
                host: 'gitlab.example.com',
                probe: EXPLODING,
                provider: 'gitlab',
                token: 'glpat',
            })
        ).not.toThrow()
    })
})
