import { z } from 'zod'

import type { RemoteConfig } from './config.types'

const optional = z
    .string()
    .optional()
    .transform(value => value || undefined)

const envSchema = z.object({
    BETTER_AUTH_SECRET: z.string().min(32, {
        error: 'must be at least 32 characters (openssl rand -base64 32)',
    }),
    BLOCKED_ADDRESSES: z.string().default(''),
    DATABASE_PATH: z.string().default('/data/standup.db'),
    ENCRYPTION_KEY: z
        .base64()
        .refine(value => Buffer.from(value, 'base64').length === 32, {
            error: 'must be 32 bytes, base64 encoded (openssl rand -base64 32)',
        }),
    GITHUB_APP_SLUG: optional,
    GITHUB_CLIENT_ID: optional,
    GITHUB_CLIENT_SECRET: optional,
    GITLAB_CLIENT_ID: optional,
    GITLAB_CLIENT_SECRET: optional,
    GLITCHTIP_DSN: optional,
    PORT: z.coerce.number().int().positive().default(3000),
    PUBLIC_URL: z.url(),
})

export function loadConfig(
    env: Record<string, string | undefined> = process.env
): RemoteConfig {
    const parsed = envSchema.safeParse(env)

    if (!parsed.success) {
        throw new Error(
            `Invalid environment:\n${z.prettifyError(parsed.error)}`
        )
    }

    const values = parsed.data

    return {
        authSecret: values.BETTER_AUTH_SECRET,
        baseUrl: new URL(values.PUBLIC_URL),
        blockedAddresses: values.BLOCKED_ADDRESSES.split(',')
            .map(address => address.trim())
            .filter(Boolean),
        databasePath: values.DATABASE_PATH,
        encryptionKey: Buffer.from(values.ENCRYPTION_KEY, 'base64'),
        github: credentials(
            values.GITHUB_CLIENT_ID,
            values.GITHUB_CLIENT_SECRET
        ),
        githubAppSlug: values.GITHUB_APP_SLUG,
        gitlab: credentials(
            values.GITLAB_CLIENT_ID,
            values.GITLAB_CLIENT_SECRET
        ),
        glitchtipDsn: values.GLITCHTIP_DSN,
        port: values.PORT,
    }
}

function credentials(clientId?: string, clientSecret?: string) {
    return clientId && clientSecret ? { clientId, clientSecret } : undefined
}
