import type { RestEndpointMethodTypes } from '@octokit/rest'

export interface CheckRun {
    app?: null | { slug?: string }
    conclusion: null | string
    id: number
    name: string
    output?: null | { summary?: null | string; text?: null | string }
    status: string
}

export interface PullReview {
    state: string
    submitted_at?: string
    user?: null | { login?: string }
}

export interface RawCommit {
    message?: string
}

export interface RawEvent {
    created_at: null | string
    payload?: {
        action?: string
        commits?: RawCommit[]
        issue?: { title?: string }
        pull_request?: { title?: string }
        ref?: string
        size?: number
    }
    repo?: { name?: string }
    type?: null | string
}

export type SearchItem =
    RestEndpointMethodTypes['search']['issuesAndPullRequests']['response']['data']['items'][number]
