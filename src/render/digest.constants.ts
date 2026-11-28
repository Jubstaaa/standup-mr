export const MAX_DAY_LINES = 8
export const TITLE_LIMIT = 80
export const ERROR_LIMIT = 120

export const MERGED_ACTIONS: readonly string[] = ['accepted', 'merged']
export const MERGE_COMMIT =
    /^Merge (branch|remote-tracking branch|pull request) /

export const DIGEST_STRINGS = {
    also: 'Also:',
    blocked: 'Blocked',
    daysAgo: 'days ago',
    drafts: 'drafts',
    merged: 'merged',
    more: 'more',
    pipelineFailed: 'pipeline failed',
    ready: 'Ready to merge',
    reviews: 'reviews waiting',
    stale: 'stale',
    standup: 'Standup',
    yesterday: 'Yesterday',
}
