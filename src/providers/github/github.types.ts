export interface CheckRun {
    app?: null | { slug?: string }
    conclusion: null | string
    id: number
    name: string
    output?: null | { summary?: null | string; text?: null | string }
    status: string
}

export interface PullDetail {
    base?: { ref?: string; repo?: { id?: number } }
    draft: boolean
    head?: { ref?: string; sha?: string }
    html_url: string
    mergeable_state?: null | string
    number: number
    title: string
    updated_at: string
    user?: { login?: string; name?: null | string }
}

export interface PullReview {
    state: string
    submitted_at?: string
    user?: { login?: string }
}

export interface RawCommit {
    message?: string
}

export interface RawEvent {
    created_at: string
    payload?: {
        action?: string
        commits?: RawCommit[]
        issue?: { title?: string }
        pull_request?: { title?: string }
        ref?: string
        size?: number
    }
    repo?: { name?: string }
    type?: string
}

export interface SearchItem {
    draft?: boolean
    html_url: string
    number: number
    repository_url: string
    title: string
    updated_at: string
    user?: { login?: string }
}

export interface WorkflowJob {
    conclusion: null | string
    id: number
    name: string
}

export interface WorkflowRun {
    conclusion: null | string
    id: number
    name?: null | string
}
