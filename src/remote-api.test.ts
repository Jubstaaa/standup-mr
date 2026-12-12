import { expect, it } from 'vitest'

import * as api from './remote-api'

const EXPECTED = [
    'collect',
    'createStandupServer',
    'failure',
    'GitHubProvider',
    'GitLabProvider',
    'HOST_SCHEMA',
    'inferWebhookKind',
    'LANG_ARG_SCHEMA',
    'postWebhook',
    'POST_TEXT_ARG_SCHEMA',
    'text',
    'toChatDigest',
    'WEBHOOK_KINDS',
    'WebhookError',
]

it('exposes exactly the core surface the hosted server builds on', () => {
    expect(Object.keys(api).toSorted()).toEqual(EXPECTED.toSorted())
})
