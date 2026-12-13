import { inferWebhookKind } from '@standup/remote-api'

import type { ConnectDeps, PendingHandler } from './connect.deps'

import {
    nextRunAt,
    parseSchedule,
    ScheduleError,
    sendDigest,
} from '../schedule/schedule'
import { digestErrorCode } from './connect-errors'
import { field, fieldList } from './connect.request'
import { pageUrl } from './connect.urls'

export function removeAccount(deps: ConnectDeps): PendingHandler {
    return (pending, c) => {
        deps.store.accounts.remove(
            pending.connectionId,
            c.req.param('accountId') ?? ''
        )

        return c.redirect(pageUrl(pending.id))
    }
}

export function saveSchedule(deps: ConnectDeps): PendingHandler {
    return (pending, c, form) => {
        if (field(form, 'enabled') !== 'on') {
            deps.store.schedules.delete(pending.connectionId)

            return c.redirect(pageUrl(pending.id, { notice: 'schedule-off' }))
        }

        try {
            const settings = parseSchedule({
                days: fieldList(form, 'day'),
                time: field(form, 'time'),
                timezone: field(form, 'timezone'),
            })

            deps.store.schedules.set(
                pending.connectionId,
                settings,
                nextRunAt(settings, deps.now())
            )

            return c.redirect(pageUrl(pending.id, { notice: 'schedule-saved' }))
        } catch (error) {
            if (!(error instanceof ScheduleError)) {
                throw error
            }

            return c.redirect(pageUrl(pending.id, { error: error.code }))
        }
    }
}

export function saveWebhook(deps: ConnectDeps): PendingHandler {
    return (pending, c, form) => {
        const url = field(form, 'url')

        if (!url) {
            deps.store.connections.setWebhook(pending.connectionId, undefined)

            return c.redirect(pageUrl(pending.id))
        }

        const kind = url.startsWith('https://') ? inferWebhookKind(url) : null

        if (!kind) {
            return c.redirect(pageUrl(pending.id, { error: 'webhook-invalid' }))
        }

        deps.store.connections.setWebhook(pending.connectionId, { kind, url })

        return c.redirect(pageUrl(pending.id))
    }
}

export function sendTest(deps: ConnectDeps): PendingHandler {
    return async (pending, c) => {
        try {
            await sendDigest(deps, pending.connectionId)

            return c.redirect(pageUrl(pending.id, { notice: 'test-posted' }))
        } catch (error) {
            return c.redirect(
                pageUrl(pending.id, { error: digestErrorCode(error) })
            )
        }
    }
}
