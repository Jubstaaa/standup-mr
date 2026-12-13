import type { FetchLike } from '../standup.types'
import type { WebhookKind } from './notify.types'

import { retryingFetch, timedFetch } from '../providers/base/http'
import { toChatText } from '../render/chat'
import { PAYLOAD_FIELD } from './notify.constants'

interface WebhookEndpoint {
    host: string
    kind: WebhookKind
    path: RegExp
}

export class WebhookError extends Error {
    readonly retryable: boolean

    constructor(readonly status: number) {
        super(`Webhook rejected the message: HTTP ${status}.`)
        this.name = 'WebhookError'
        this.retryable = status === 429 || status >= 500
    }
}

export async function postWebhook(
    url: string,
    text: string,
    kind: WebhookKind = 'slack',
    fetchImpl: FetchLike = timedFetch()
): Promise<void> {
    const field = (PAYLOAD_FIELD as Record<string, string | undefined>)[kind]

    if (!field) {
        throw new Error(
            `Unknown webhook kind "${kind}". Use one of: ${Object.keys(PAYLOAD_FIELD).join(', ')}.`
        )
    }

    const response = await retryingFetch(fetchImpl)(url, {
        body: JSON.stringify({
            [field]: toChatText(text, kind),

            ...(kind === 'discord' && { allowed_mentions: { parse: [] } }),
        }),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',

        redirect: 'manual',
    })

    if (!response.ok) {
        throw new WebhookError(response.status)
    }
}

const SLACK_PATH = /^\/(services|workflows|triggers)\//

const DISCORD_PATH = /^\/api\/(v\d+\/)?webhooks\//

const WEBHOOK_ENDPOINTS: readonly WebhookEndpoint[] = [
    { host: 'hooks.slack.com', kind: 'slack', path: SLACK_PATH },
    {
        host: 'chat.googleapis.com',
        kind: 'google-chat',
        path: /^\/v1\/spaces\//,
    },
    ...[
        'discord.com',
        'discordapp.com',
        'ptb.discord.com',
        'canary.discord.com',
    ].map(host => ({ host, kind: 'discord' as const, path: DISCORD_PATH })),
]

export function inferWebhookKind(url: string): null | WebhookKind {
    let parsed: URL

    try {
        parsed = new URL(url)
    } catch {
        return null
    }

    if (parsed.protocol !== 'https:') {
        return null
    }

    if (parsed.port || parsed.username || parsed.password) {
        return null
    }

    const endpoint = WEBHOOK_ENDPOINTS.find(
        candidate =>
            candidate.host === parsed.hostname &&
            candidate.path.test(parsed.pathname)
    )

    return endpoint?.kind ?? null
}
