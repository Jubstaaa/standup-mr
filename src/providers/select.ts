import type { ProviderLabels } from '../config/config'
import type { Provider, ProviderKind } from './base/base.types'

import {
    ConfigError,
    ghHosts,
    ghToken,
    GITHUB_LABELS,
    GITLAB_LABELS,
    glabHosts,
    glabToken,
    resolveHost,
    resolveToken,
} from '../config/config'
import { GitHubProvider } from './github/github'
import { DOT_COM } from './github/github.constants'
import { GitLabProvider } from './gitlab/gitlab'

export interface SelectOptions {
    env?: Record<string, string | undefined> | undefined
    host?: string | undefined
    probe?: undefined | { github: () => string[]; gitlab: () => string[] }
    provider?: string | undefined
    token?: string | undefined
}

const DEFAULT_PROBE = { github: ghHosts, gitlab: glabHosts }

const GITLAB_DOT_COM = 'gitlab.com'

export function chooseKind(options: SelectOptions = {}): ProviderKind {
    const env = options.env ?? process.env
    const probe = options.probe ?? DEFAULT_PROBE

    if (options.provider) {
        return parseKind(options.provider, '--provider')
    }

    const fromHost = options.host ? kindFromHost(options.host) : undefined

    if (fromHost) {
        return fromHost
    }

    if (env.STANDUP_PROVIDER) {
        return parseKind(env.STANDUP_PROVIDER, 'STANDUP_PROVIDER')
    }

    const detected = kindFromEnv(env) ?? kindFromLogins(probe)

    if (detected) {
        return detected
    }

    throw new ConfigError(
        'No provider configured. Pass --provider with --host and --token, set ' +
            'GITHUB_* or GITLAB_* environment variables, or log in with gh or glab.'
    )
}

export function connect(options: SelectOptions = {}): Provider {
    const env = options.env ?? process.env
    const probe = options.probe ?? DEFAULT_PROBE

    if (chooseKind(options) === 'github') {
        const host = hostFrom(
            options.host,
            env.GITHUB_HOST,
            probe.github,
            [DOT_COM],
            GITHUB_LABELS
        )
        const token = resolveToken(
            host,
            options.token,
            env.GITHUB_TOKEN,
            ghToken,
            GITHUB_LABELS,
            env.GITHUB_HOST ?? DOT_COM
        )

        return new GitHubProvider(host, token)
    }

    const host = hostFrom(
        options.host,
        env.GITLAB_HOST,
        probe.gitlab,
        [],
        GITLAB_LABELS
    )
    const token = resolveToken(
        host,
        options.token,
        env.GITLAB_TOKEN,
        glabToken,
        GITLAB_LABELS,
        env.GITLAB_HOST ?? GITLAB_DOT_COM
    )

    return new GitLabProvider(host, token)
}

function hostFrom(
    cliHost: string | undefined,
    envHost: string | undefined,
    probe: () => string[],
    fallback: string[],
    labels: ProviderLabels
): string {
    if (cliHost) {
        return cliHost
    }

    if (envHost) {
        return envHost
    }

    const found = probe()

    return resolveHost(
        undefined,
        undefined,
        found.length > 0 ? found : fallback,
        labels
    )
}

function kindFromEnv(
    env: Record<string, string | undefined>
): ProviderKind | undefined {
    const hasGitHubEnv = Boolean(env.GITHUB_HOST || env.GITHUB_TOKEN)
    const hasGitLabEnv = Boolean(env.GITLAB_HOST || env.GITLAB_TOKEN)

    if (hasGitHubEnv !== hasGitLabEnv) {
        return hasGitHubEnv ? 'github' : 'gitlab'
    }

    if (!hasGitHubEnv) {
        return undefined
    }

    const hasGitHubHost = Boolean(env.GITHUB_HOST)
    const hasGitLabHost = Boolean(env.GITLAB_HOST)

    if (hasGitHubHost !== hasGitLabHost) {
        return hasGitHubHost ? 'github' : 'gitlab'
    }

    throw new ConfigError(
        'Both GITHUB_* and GITLAB_* are configured. ' +
            'Pass --provider github or --provider gitlab.'
    )
}

function kindFromHost(rawHost: string): ProviderKind | undefined {
    const host = rawHost.toLowerCase()

    if (host === DOT_COM || host.includes('github')) {
        return 'github'
    }

    if (host === GITLAB_DOT_COM || host.includes('gitlab')) {
        return 'gitlab'
    }

    return undefined
}

function kindFromLogins(probe: {
    github: () => string[]
    gitlab: () => string[]
}): ProviderKind | undefined {
    const ghLoggedIn = probe.github().length > 0
    const glabLoggedIn = probe.gitlab().length > 0

    if (ghLoggedIn !== glabLoggedIn) {
        return ghLoggedIn ? 'github' : 'gitlab'
    }

    if (!ghLoggedIn) {
        return undefined
    }

    throw new ConfigError(
        'Both gh and glab are authenticated. ' +
            'Pass --provider github or --provider gitlab.'
    )
}

function parseKind(value: string, source: string): ProviderKind {
    if (value === 'github' || value === 'gitlab') {
        return value
    }

    throw new ConfigError(
        `Unknown provider "${value}" for ${source}. Use github or gitlab.`
    )
}
