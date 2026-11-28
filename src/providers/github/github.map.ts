import type { ActivityEvent } from '../../standup.types'
import type { RawEvent } from './github.types'

import { localAt } from '../../dates/dates'
import { EVENT_ACTIONS, EVENT_TARGET_TYPES } from './github.constants'

export function mapEvent(raw: RawEvent): ActivityEvent {
    const payload = raw.payload ?? {}
    const type = raw.type ?? ''
    const commits = payload.commits ?? []
    const last = commits[commits.length - 1]

    return {
        action:
            type === 'PullRequestEvent'
                ? (payload.action ?? 'updated')
                : (EVENT_ACTIONS[type] ??
                  type.replace(/Event$/, '').toLowerCase()),
        at: localAt(raw.created_at),
        branch: (payload.ref ?? '').replace(/^refs\/heads\//, ''),
        commits: payload.size ?? 0,
        commitTitle: last ? ((last.message ?? '').split('\n')[0] ?? '') : '',
        project: raw.repo?.name ?? '',
        targetType: EVENT_TARGET_TYPES[type] ?? '',
        title: payload.pull_request?.title ?? payload.issue?.title ?? '',
    }
}

export function repoFromUrl(repositoryUrl: string): string {
    const match = /\/repos\/([^/]+\/[^/]+)/.exec(repositoryUrl)
    return match?.[1] ?? ''
}
