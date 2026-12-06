export interface RemoteConfig {
    authSecret: string
    baseUrl: URL
    blockedAddresses: string[]
    databasePath: string
    encryptionKey: Buffer
    github?: AppCredentials | undefined
    githubAppSlug?: string | undefined
    gitlab?: AppCredentials | undefined
    glitchtipDsn?: string | undefined
    port: number
}

interface AppCredentials {
    clientId: string
    clientSecret: string
}
