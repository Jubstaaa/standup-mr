import { errorMessage } from '../errors/errors'
import { logger } from '../logger/logger'

export interface ShutdownDeps {
    closeStore: () => void
    exit: (code: number) => void
    server: Stoppable
    stopScheduler: () => Promise<void>
    timeoutMs: number
}

export interface Stoppable {
    stop: (closeActiveConnections?: boolean) => Promise<void>
}

export function listen(
    fetch: (request: Request) => Promise<Response> | Response,
    port: number,
    exit: (code: number) => void
): Stoppable | undefined {
    try {
        const server = Bun.serve({ fetch, port })

        logger.info(`standup-mr remote listening on :${port}`)

        return server
    } catch (error) {
        logger.error(
            `standup-mr remote could not listen on :${port}: ${errorMessage(error)}`
        )
        exit(1)

        return undefined
    }
}

export async function shutdown(deps: ShutdownDeps): Promise<void> {
    const forced = setTimeout(() => {
        logger.error(
            `shutdown did not finish within ${deps.timeoutMs} ms; exiting`
        )
        deps.exit(1)
    }, deps.timeoutMs)

    forced.unref()

    try {
        await deps.stopScheduler()
        await deps.server.stop()
        deps.closeStore()
    } catch (error) {
        logger.error(`shutdown failed: ${errorMessage(error)}`)
        clearTimeout(forced)
        deps.exit(1)

        return
    }

    clearTimeout(forced)
    deps.exit(0)
}
