import type { Blocker, MergeRequest } from '../../standup.types'

import { ApiError } from './http'

export const DIAGNOSIS_UNAVAILABLE = 'diagnosis unavailable'

const UNKNOWN = 'unknown'

export function degradable(cause: unknown): cause is ApiError {
    return cause instanceof ApiError && cause.status !== 401
}

export function undiagnosed(mr: MergeRequest, cause: ApiError): Blocker {
    return {
        errors: [`${DIAGNOSIS_UNAVAILABLE}: ${cause.message}`],
        job: UNKNOWN,
        mr: mr.iid,
        project: mr.project,
        provider: mr.provider,
        stage: UNKNOWN,
        title: mr.title,
        url: mr.url,
    }
}
