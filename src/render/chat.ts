import type { WebhookKind } from '../notify/notify.types'

const MARKDOWN_NATIVE: ReadonlySet<WebhookKind> = new Set(['discord'])

const SLACK_ESCAPES: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
}

const WORD_JOINER = '\u2060'

export function toChatText(markdown: string, kind: WebhookKind): string {
    if (MARKDOWN_NATIVE.has(kind)) {
        return markdown
    }

    let fenced = false

    return neutralise(markdown, kind)
        .split('\n')
        .map(line => {
            if (line.startsWith('```')) {
                fenced = !fenced

                return line
            }

            return fenced ? line : convertLine(line)
        })
        .join('\n')
}

function convertLine(line: string): string {
    const heading = /^#{1,6}\s+(\S.*)?$/.exec(line)

    if (heading) {
        return `*${heading[1] ?? ''}*`
    }

    return line.replaceAll(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '*$1*')
}

function neutralise(text: string, kind: WebhookKind): string {
    if (kind === 'slack') {
        return text.replaceAll(/[&<>]/g, char => SLACK_ESCAPES[char] ?? char)
    }

    return text.replaceAll('<', `<${WORD_JOINER}`)
}
