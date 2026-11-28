export const PAYLOAD_FIELD = {
    'discord': 'content',
    'google-chat': 'text',
    'slack': 'text',
} as const

export const WEBHOOK_KINDS = Object.keys(
    PAYLOAD_FIELD
) as (keyof typeof PAYLOAD_FIELD)[]
