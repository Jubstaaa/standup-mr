import type { ConnectErrorCode } from './connect.constants'

import { AccountError } from '../accounts/accounts'
import { errorDetail } from '../errors/errors'
import { logger } from '../logger/logger'
import { ScheduleError } from '../schedule/schedule'
import { HostError } from '../ssrf/ssrf'

export function digestErrorCode(error: unknown): ConnectErrorCode {
    if (error instanceof AccountError) {
        return 'account-expired'
    }

    if (error instanceof ScheduleError) {
        return error.code
    }

    logger.error(`test digest failed: ${errorDetail(error)}`)

    return 'test-failed'
}

export function hostErrorCode(
    error: unknown,
    otherwise: ConnectErrorCode = 'host-unreachable'
): ConnectErrorCode {
    if (error instanceof HostError) {
        return error.code
    }

    logger.error(`connect page: ${errorDetail(error)}`)

    return otherwise
}
