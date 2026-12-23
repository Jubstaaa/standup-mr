import type { sentry } from '@sentry/hono/bun'

import { sentryOptions as sharedSentryOptions } from '@jubstaa/sentry-config'

const SESSION_INTEGRATIONS = new Set(['Http.Server', 'ProcessSession'])

export const sentryOptions: Parameters<typeof sentry>[1] = {
    ...sharedSentryOptions,
    tracesSampleRate: 0.2,
    integrations: integrations =>
        integrations.filter(({ name }) => !SESSION_INTEGRATIONS.has(name)),
}
