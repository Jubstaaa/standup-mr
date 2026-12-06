import type { Database } from 'bun:sqlite'

import { mcp } from '@better-auth/mcp'
import { betterAuth } from 'better-auth'
import { getMigrations } from 'better-auth/db/migration'
import { anonymous, jwt } from 'better-auth/plugins'

import {
    ACCESS_TOKEN_TTL_SECONDS,
    AUTH_BASE_PATH,
    CONNECT_SIGN_IN_PATH,
    CONNECT_START_PATH,
    CONSENT_PATH,
    REFRESH_TOKEN_TTL_SECONDS,
} from './auth.constants'

export interface AuthOptions {
    baseUrl: URL
    database: Database
    mcpUrl: URL
    secret: string
}

export type Auth = ReturnType<typeof createAuth>

export function createAuth({ baseUrl, database, mcpUrl, secret }: AuthOptions) {
    return betterAuth({
        basePath: AUTH_BASE_PATH,
        baseURL: baseUrl.origin,
        database,
        plugins: [
            jwt(),
            anonymous(),
            mcp({
                accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS,
                allowDynamicClientRegistration: true,
                allowUnauthenticatedClientRegistration: true,
                clientRegistrationDefaultApplicationType: 'infer',
                consentPage: CONSENT_PATH,
                loginPage: CONNECT_SIGN_IN_PATH,
                postLogin: {
                    consentReferenceId: () => undefined,
                    page: CONNECT_START_PATH,
                    shouldRedirect: ({ isContinuation }) => !isContinuation,
                },
                refreshTokenExpiresIn: REFRESH_TOKEN_TTL_SECONDS,
                resource: mcpUrl.href,
                validateRedirectUri: (redirectUri, _registered, accepted) =>
                    accepted && URL.parse(redirectUri)?.protocol !== 'file:',
            }),
        ],
        secret,
    })
}

export async function migrateAuth(auth: Auth): Promise<void> {
    const { runMigrations } = await getMigrations(auth.options)
    await runMigrations()
}

export function connectionIdFor(userId: string, clientId: string): string {
    return `${userId}:${clientId}`
}
