export const PAGE_SIZE = 100
export const FRESH_REVIEW_DAYS = 7
export const API_VERSION = '2022-11-28'
export const DOT_COM = 'github.com'
export const SEARCH_CAP = 3
export const REVIEW_PAGE_CAP = 2

const EVENT_FEED_CAP = 300

export const EVENTS_PAGE_CAP = EVENT_FEED_CAP / PAGE_SIZE

export const FAILED_CONCLUSIONS = new Set([
    'action_required',
    'failure',
    'startup_failure',
    'timed_out',
])

export const EVENT_ACTIONS: Record<string, string> = {
    CreateEvent: 'created',
    DeleteEvent: 'deleted',
    IssueCommentEvent: 'commented on',
    PullRequestReviewCommentEvent: 'commented on',
    PullRequestReviewEvent: 'reviewed',
    PushEvent: 'pushed to',
}

export const EVENT_TARGET_TYPES: Record<string, string> = {
    IssueCommentEvent: 'Note',
    PullRequestEvent: 'MergeRequest',
    PullRequestReviewCommentEvent: 'MergeRequest',
    PullRequestReviewEvent: 'MergeRequest',
}
