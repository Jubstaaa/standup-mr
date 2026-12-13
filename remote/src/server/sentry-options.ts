import type { ErrorEvent } from '@sentry/bun'
import type { sentry } from '@sentry/hono/bun'

const SESSION_INTEGRATIONS = new Set(['Http.Server', 'ProcessSession'])

export const sentryOptions: Parameters<typeof sentry>[1] = {
    beforeSend: withoutServerName,
    dataCollection: {
        cookies: false,
        databaseQueryData: false,
        genAI: { inputs: false, outputs: false },
        graphQL: { document: false, variables: false },
        httpBodies: [],
        httpHeaders: false,
        queues: false,
        stackFrameVariables: false,
        urlQueryParams: false,
        userInfo: false,
    },
    ignoreErrors: [
        'AbortError',
        'The operation was aborted',
        'The user aborted a request',
        'Non-Error promise rejection captured',
    ],
    integrations: integrations =>
        integrations.filter(({ name }) => !SESSION_INTEGRATIONS.has(name)),
    maxBreadcrumbs: 0,
    sendClientReports: false,
}

function withoutServerName(event: ErrorEvent): ErrorEvent {
    delete event.server_name

    return event
}
