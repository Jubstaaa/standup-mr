import { Database } from 'bun:sqlite'

import { createAuth, migrateAuth } from './auth/auth'
import { loadConfig } from './config/config'
import { startScheduler } from './schedule/schedule'
import { listen, shutdown } from './server/lifecycle'
import { createApp, createServices } from './server/server'
import { Store } from './store/store'

const PURGE_INTERVAL_MS = 60 * 60_000

const SHUTDOWN_TIMEOUT_MS = 8_000

const config = loadConfig()
const store = new Store(config.databasePath, config.encryptionKey)
const auth = createAuth({
    baseUrl: config.baseUrl,
    database: new Database(config.databasePath),
    mcpUrl: new URL('/mcp', config.baseUrl),
    secret: config.authSecret,
})

await migrateAuth(auth)
const services = createServices(config, store)
const app = createApp(config, store, auth, services)

store.purge(Date.now())
setInterval(() => {
    store.purge(Date.now())
}, PURGE_INTERVAL_MS).unref()
const stopScheduler = startScheduler({ ...services, store })

const exit = (code: number) => process.exit(code)
const server = listen(app.fetch, config.port, exit)

let stopping = false

function stop() {
    if (stopping || !server) {
        return
    }

    stopping = true
    void shutdown({
        closeStore: () => {
            store.close()
        },
        exit,
        server,
        stopScheduler,
        timeoutMs: SHUTDOWN_TIMEOUT_MS,
    })
}

process.on('SIGTERM', stop)
process.on('SIGINT', stop)
