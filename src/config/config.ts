import { execFileSync } from 'node:child_process'

import { CLI_TIMEOUT_MS } from './config.constants'

export interface ProviderLabels {
    cli: string
    envHost: string
    envToken: string
    login: (host: string) => string
    name: string
}

export class ConfigError extends Error {
    constructor(message: string) {
        super(message)
        this.name = 'ConfigError'
    }
}

export const GITLAB_LABELS: ProviderLabels = {
    cli: 'glab',
    envHost: 'GITLAB_HOST',
    envToken: 'GITLAB_TOKEN',
    login: host => `glab auth login --hostname ${host}`,
    name: 'GitLab',
}

export const GITHUB_LABELS: ProviderLabels = {
    cli: 'gh',
    envHost: 'GITHUB_HOST',
    envToken: 'GITHUB_TOKEN',
    login: host => `gh auth login --hostname ${host}`,
    name: 'GitHub',
}

interface ExecFailure {
    code?: string
    signal?: NodeJS.Signals | null
    status?: null | number
}

type ResolveTokenRest = [labels?: ProviderLabels, envHost?: string]

export function ghHosts(): string[] {
    return parseLoggedInHosts(cliStatus('gh'))
}

export function ghToken(host: string): string {
    return cliCapture('gh', ['auth', 'token', '--hostname', host])
}

export function glabHosts(): string[] {
    return parseLoggedInHosts(cliStatus('glab'))
}

export function glabToken(host: string): string {
    return cliCapture('glab', ['config', 'get', 'token', '--host', host])
}

export function parseGlabHosts(statusOutput: string): string[] {
    return parseLoggedInHosts(statusOutput)
}

export function parseLoggedInHosts(statusOutput: string): string[] {
    const hosts = [...statusOutput.matchAll(/Logged in to (\S+)/g)].flatMap(
        match => (match[1] ? [match[1]] : [])
    )

    return [...new Set(hosts)].sort()
}

export function resolveHost(
    cliHost?: string,
    envHost?: string,
    hostList?: string[],
    labels: ProviderLabels = GITLAB_LABELS
): string {
    if (cliHost) {
        return cliHost
    }

    if (envHost) {
        return envHost
    }

    const hosts = hostList ?? []
    const [only] = hosts

    if (hosts.length === 1 && only) {
        return only
    }

    if (hosts.length === 0) {
        throw new ConfigError(
            `No ${labels.name} host configured. Pass --host, set ${labels.envHost}, ` +
                `or log in with \`${labels.cli} auth login\`.`
        )
    }

    throw new ConfigError(
        `Multiple ${labels.name} hosts found (${[...hosts].sort().join(', ')}). ` +
            `Pick one with --host or ${labels.envHost}.`
    )
}

export function resolveToken(
    host: string,
    cliToken?: string,
    envToken?: string,
    lookup?: (host: string) => string,
    ...[labels = GITLAB_LABELS, envHost]: ResolveTokenRest
): string {
    if (cliToken) {
        return cliToken
    }

    if (envToken && (envHost === undefined || host === envHost)) {
        return envToken
    }

    if (lookup) {
        const token = lookup(host)

        if (token) {
            return token
        }
    }

    throw new ConfigError(
        `No token for ${host}. Pass --token, set ${labels.envToken}, ` +
            `or run \`${labels.login(host)}\`.`
    )
}

function cliCapture(cli: string, args: string[]): string {
    try {
        return execFileSync(cli, args, {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
            timeout: CLI_TIMEOUT_MS,
        }).trim()
    } catch (error) {
        if (meansNoToken(error)) {
            return ''
        }

        const { code, signal } = error as ExecFailure
        const reason =
            code === 'ETIMEDOUT'
                ? `timed out after ${CLI_TIMEOUT_MS / 1000}s`
                : `was stopped by ${signal ?? code ?? 'an unknown error'}`

        throw new ConfigError(
            `\`${cli} ${args.join(' ')}\` ${reason}. Run it yourself to see ` +
                'what is wrong, or pass the token directly.'
        )
    }
}

function cliStatus(cli: string): string {
    try {
        return execFileSync(cli, ['auth', 'status'], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
            timeout: CLI_TIMEOUT_MS,
        })
    } catch (error) {
        const result = error as { stderr?: string; stdout?: string }

        return `${result.stdout ?? ''}${result.stderr ?? ''}`
    }
}

function meansNoToken(error: unknown): boolean {
    const failure = error as ExecFailure

    if (failure.code === 'ENOENT') {
        return true
    }

    return typeof failure.status === 'number' && failure.status !== 0
}
