import type { Express } from 'express'
import type { Server } from 'node:http'

import { errorMessage } from '../errors/errors'

export interface ShutdownDeps {
    closeStore: () => void
    exit: (code: number) => void
    server: Server
    stopScheduler: () => Promise<void>
    timeoutMs: number
}

export function listen(
    app: Express,
    port: number,
    exit: (code: number) => void
): Server {
    const server = app.listen(port, error => {
        if (error) {
            console.error(
                `standup-mr remote could not listen on :${port}: ${errorMessage(error)}`
            )
            exit(1)
            return
        }
        console.error(`standup-mr remote listening on :${port}`)
    })
    return server
}

export async function shutdown(deps: ShutdownDeps): Promise<void> {
    const forced = setTimeout(() => {
        console.error(
            `shutdown did not finish within ${deps.timeoutMs} ms; exiting`
        )
        deps.exit(1)
    }, deps.timeoutMs)
    forced.unref()
    const serverClosed = new Promise<void>(resolve => {
        deps.server.close(() => {
            resolve()
        })
        deps.server.closeIdleConnections()
    })
    try {
        await deps.stopScheduler()
        await serverClosed
        deps.closeStore()
    } catch (error) {
        console.error(`shutdown failed: ${errorMessage(error)}`)
        clearTimeout(forced)
        deps.exit(1)
        return
    }
    clearTimeout(forced)
    deps.exit(0)
}
