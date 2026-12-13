import type { ActivityEvent } from '#standup.types'

import { localAt } from '#dates/dates'

import type { RawCommit, RawEvent } from './github.types'

import { EVENT_ACTIONS, EVENT_TARGET_TYPES } from './github.constants'

export function mapEvent(raw: RawEvent): ActivityEvent {
    const payload = raw.payload ?? {}
    const type = raw.type ?? ''

    return {
        action: actionFor(type, payload),
        at: localAt(raw.created_at ?? ''),
        branch: (payload.ref ?? '').replace(/^refs\/heads\//, ''),
        commits: payload.size ?? 0,
        commitTitle: lastCommitTitle(payload.commits ?? []),
        project: raw.repo?.name ?? '',
        targetType: EVENT_TARGET_TYPES[type] ?? '',
        title: payload.pull_request?.title ?? payload.issue?.title ?? '',
    }
}

export function repoFromUrl(repositoryUrl: string): string {
    const match = /\/repos\/([^/]+\/[^/]+)/.exec(repositoryUrl)

    return match?.[1] ?? ''
}

function actionFor(type: string, payload: NonNullable<RawEvent['payload']>) {
    if (type === 'PullRequestEvent') {
        return payload.action ?? 'updated'
    }

    return EVENT_ACTIONS[type] ?? type.replace(/Event$/, '').toLowerCase()
}

function lastCommitTitle(commits: RawCommit[]): string {
    const message = commits.at(-1)?.message ?? ''

    return message.split('\n')[0] ?? ''
}
