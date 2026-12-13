export function bodyText(init?: RequestInit): string {
    const body = init?.body

    if (typeof body === 'string') {
        return body
    }

    if (body instanceof URLSearchParams) {
        return body.toString()
    }

    return ''
}
