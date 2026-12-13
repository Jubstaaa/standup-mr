import type { FetchLike } from '#standup.types'
import type {
    RequestHandlerFn,
    RequestOptions,
} from '@gitbeaker/requester-utils'

import {
    Events,
    Jobs,
    MergeRequestApprovals,
    MergeRequestDiscussions,
    MergeRequests,
    Projects,
    Users,
} from '@gitbeaker/core'
import { createRequesterFn } from '@gitbeaker/requester-utils'

import { apiFailure, cappedJsonFetch, retryingFetch } from '../base/http'

export interface GitLabClient {
    approvals: MergeRequestApprovals
    discussions: MergeRequestDiscussions
    events: Events
    jobs: Jobs
    mergeRequests: MergeRequests
    projects: Projects
    users: Users
}

export function createGitLabClient(
    host: string,
    token: string,
    fetchImpl: FetchLike
): GitLabClient {
    const handler = jsonHandler(
        cappedJsonFetch(retryingFetch(fetchImpl), host),
        host
    )
    const options = {
        host: `https://${host}`,
        oauthToken: token,
        rateLimits: {},
        requesterFn: createRequesterFn(
            (_, request) => Promise.resolve(request),
            handler
        ),
    }

    return {
        approvals: new MergeRequestApprovals(options),
        discussions: new MergeRequestDiscussions(options),
        events: new Events(options),
        jobs: new Jobs(options),
        mergeRequests: new MergeRequests(options),
        projects: new Projects(options),
        users: new Users(options),
    }
}

function jsonHandler(fetchJson: FetchLike, host: string): RequestHandlerFn {
    return async (endpoint, raw) => {
        const options = (raw ?? {}) as RequestOptions
        const url = new URL(endpoint, options.prefixUrl)

        if (options.searchParams) {
            url.search = options.searchParams
        }

        const response = await fetchJson(url.href, {
            headers: options.headers ?? {},
            method: options.method ?? 'GET',
            signal: options.signal ?? null,
        })

        if (!response.ok) {
            await response.body?.cancel()
            throw apiFailure(host, response.status, name =>
                response.headers.get(name)
            )
        }

        const text = await response.text()

        return {
            body: text ? (JSON.parse(text) as Record<string, unknown>) : null,
            headers: Object.fromEntries(response.headers),
            status: response.status,
        }
    }
}
