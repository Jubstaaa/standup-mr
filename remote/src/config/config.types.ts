export interface RemoteConfig {
    authSecret: string
    baseUrl: URL
    blockedAddresses: string[]
    databasePath: string
    encryptionKey: Buffer
    github?: AppCredentials | undefined
    githubAppSlug?: string | undefined
    gitlab?: AppCredentials | undefined
    port: number
    sentryDsn?: string | undefined
}

interface AppCredentials {
    clientId: string
    clientSecret: string
}
