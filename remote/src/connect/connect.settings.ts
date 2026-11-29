import type { ConnectDeps, PendingHandler } from './connect.deps'

import { inferWebhookKind } from '../../../src/notify/notify'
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
    return (pending, req, res) => {
        deps.store.accounts.remove(
            pending.connectionId,
            String(req.params.accountId)
        )
        res.redirect(pageUrl(pending.id))
    }
}

export function saveSchedule(deps: ConnectDeps): PendingHandler {
    return (pending, req, res) => {
        if (field(req, 'enabled') !== 'on') {
            deps.store.schedules.delete(pending.connectionId)
            res.redirect(pageUrl(pending.id, { notice: 'schedule-off' }))
            return
        }
        try {
            const settings = parseSchedule({
                days: fieldList(req, 'day'),
                time: field(req, 'time'),
                timezone: field(req, 'timezone'),
            })
            deps.store.schedules.set(
                pending.connectionId,
                settings,
                nextRunAt(settings, deps.now())
            )
            res.redirect(pageUrl(pending.id, { notice: 'schedule-saved' }))
        } catch (error) {
            if (!(error instanceof ScheduleError)) throw error
            res.redirect(pageUrl(pending.id, { error: error.code }))
        }
    }
}

export function saveWebhook(deps: ConnectDeps): PendingHandler {
    return (pending, req, res) => {
        const url = field(req, 'url')
        if (!url) {
            deps.store.connections.setWebhook(pending.connectionId, undefined)
            res.redirect(pageUrl(pending.id))
            return
        }

        const kind = url.startsWith('https://') ? inferWebhookKind(url) : null
        if (!kind) {
            res.redirect(pageUrl(pending.id, { error: 'webhook-invalid' }))
            return
        }
        deps.store.connections.setWebhook(pending.connectionId, { kind, url })
        res.redirect(pageUrl(pending.id))
    }
}

export function sendTest(deps: ConnectDeps): PendingHandler {
    return async (pending, _req, res) => {
        try {
            await sendDigest(deps, pending.connectionId)
            res.redirect(pageUrl(pending.id, { notice: 'test-posted' }))
        } catch (error) {
            res.redirect(pageUrl(pending.id, { error: digestErrorCode(error) }))
        }
    }
}
