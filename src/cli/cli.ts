import { realpathSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

import { ConfigError } from '../config/config'
import { postWebhook } from '../notify/notify'
import { WEBHOOK_KINDS } from '../notify/notify.constants'
import { connect } from '../providers/select'
import { toMarkdown } from '../render/render'
import { buildReport } from '../report/report'
import { readStandupSkillBody } from '../skill/skill'
import { USAGE } from './cli.constants'

export async function main(argv: string[]): Promise<number> {
    const [command, ...rest] = argv

    if (!command || command === '--help' || command === '-h') {
        process.stdout.write(`${USAGE}\n`)
        return command ? 0 : 1
    }

    try {
        if (command === 'fetch') {
            const { values } = parseArgs({
                args: rest,
                options: {
                    host: { type: 'string' },
                    lang: { default: 'en', type: 'string' },
                    markdown: { default: false, type: 'boolean' },
                    provider: { type: 'string' },
                    token: { type: 'string' },
                },
            })

            const report = await buildReport(
                connect(values),
                new Date(),
                values.lang
            )
            for (const warning of report.warnings) {
                process.stderr.write(`Warning: ${warning}\n`)
            }
            const output = values.markdown
                ? toMarkdown(report, values.lang)
                : JSON.stringify(report, null, 1)
            process.stdout.write(`${output}\n`)
            return 0
        }

        if (command === 'post') {
            const { values } = parseArgs({
                args: rest,
                options: {
                    ...Object.fromEntries(
                        WEBHOOK_KINDS.map(kind => [
                            kind,
                            { type: 'string' as const },
                        ])
                    ),
                    text: { default: '-', type: 'string' },
                },
            })

            const urls = values as Record<string, string | undefined>
            const kind = WEBHOOK_KINDS.find(candidate => urls[candidate])
            if (!kind) {
                const flags = WEBHOOK_KINDS.map(
                    candidate => `--${candidate} URL`
                ).join(' | ')
                process.stderr.write(`Pass one of: ${flags}.\n`)
                return 1
            }
            const url = urls[kind]
            if (!url) {
                process.stderr.write(`Pass --${kind} URL.\n`)
                return 1
            }

            const text = values.text === '-' ? await readStdin() : values.text
            if (!text.trim()) {
                process.stderr.write('Nothing to post: empty text.\n')
                return 1
            }

            await postWebhook(url, text, kind)
            return 0
        }

        if (command === 'mcp') {
            const { main: startMcpServer } = await import('../../mcp/server')
            await startMcpServer()
            return 0
        }

        if (command === 'instructions') {
            process.stdout.write(readStandupSkillBody())
            return 0
        }

        process.stderr.write(`Unknown command: ${command}\n\n${USAGE}\n`)
        return 1
    } catch (error) {
        const message =
            error instanceof ConfigError || error instanceof Error
                ? error.message
                : String(error)
        process.stderr.write(`${message}\n`)
        return 1
    }
}

async function readStdin(): Promise<string> {
    const chunks: Buffer[] = []
    for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
        chunks.push(chunk)
    }
    return Buffer.concat(chunks).toString('utf8')
}

const entry = process.argv[1]
let entryUrl: string | undefined
try {
    entryUrl = entry ? pathToFileURL(realpathSync(entry)).href : undefined
} catch {
    entryUrl = undefined
}
if (entryUrl && import.meta.url === entryUrl) {
    main(process.argv.slice(2)).then(
        code => {
            process.exitCode = code
        },
        (error: unknown) => {
            process.stderr.write(`${String(error)}\n`)
            process.exitCode = 1
        }
    )
}
