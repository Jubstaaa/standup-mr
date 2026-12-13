import type { FetchLike } from '#standup.types'

import { RequestError } from '@octokit/request-error'
import { Octokit } from '@octokit/rest'

import {
    ApiError,
    apiFailure,
    cappedJsonFetch,
    retryingFetch,
} from '../base/http'
import { API_VERSION } from './github.constants'

export type GitHubClient = Octokit

const SILENT = {
    debug: () => undefined,
    error: () => undefined,
    info: () => undefined,
    warn: () => undefined,
}

export function createGitHubClient(
    api: string,
    host: string,
    token: string,
    fetchImpl: FetchLike
): GitHubClient {
    const client = new Octokit({
        auth: token,
        baseUrl: api,
        log: SILENT,
        request: { fetch: cappedJsonFetch(retryingFetch(fetchImpl), host) },
    })

    client.hook.before('request', options => {
        options.headers.accept = 'application/vnd.github+json'
        options.headers['x-github-api-version'] = API_VERSION
    })
    client.hook.error('request', error => {
        throw toApiError(error, host)
    })

    return client
}

function toApiError(error: unknown, host: string): unknown {
    if (!(error instanceof RequestError)) {
        return error
    }

    if (error.cause instanceof ApiError) {
        return error.cause
    }

    const headers = error.response?.headers ?? {}

    return apiFailure(host, error.status, name => {
        const value = headers[name]

        return value === undefined ? undefined : String(value)
    })
}
