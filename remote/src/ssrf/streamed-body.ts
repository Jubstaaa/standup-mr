import type { Readable } from 'node:stream'
import type { LimitFunction } from 'p-limit'

export interface BodyLimits {
    downloads: LimitFunction
    maxResponseBytes: number
}

export function streamedBody(
    source: Readable,
    limits: BodyLimits
): ReadableStream<Uint8Array> {
    const chunks = source[Symbol.asyncIterator]() as AsyncIterator<Buffer>
    let release: (() => void) | undefined
    let seen = 0

    const finish = () => {
        release?.()
        release = () => undefined
        source.destroy()
    }

    return new ReadableStream<Uint8Array>(
        {
            cancel: finish,
            async pull(controller) {
                release ??= await takeSlot(limits.downloads)

                try {
                    const result = await chunks.next()

                    if (result.done) {
                        finish()
                        controller.close()

                        return
                    }

                    const value = result.value

                    seen += value.byteLength

                    if (seen > limits.maxResponseBytes) {
                        finish()
                        controller.error(
                            new Error(
                                `The host sent more than ${limits.maxResponseBytes} bytes.`
                            )
                        )

                        return
                    }

                    controller.enqueue(new Uint8Array(value))
                } catch (error) {
                    finish()
                    controller.error(error)
                }
            },
        },
        { highWaterMark: 0 }
    )
}

function takeSlot(downloads: LimitFunction): Promise<() => void> {
    return new Promise(granted => {
        void downloads(
            () =>
                new Promise<void>(release => {
                    granted(release)
                })
        )
    })
}
