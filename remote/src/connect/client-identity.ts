import {
    DEFAULT_CLIENT_NAME,
    IMPERSONATED_NAMES,
    KNOWN_CLIENT_REDIRECTS,
    KNOWN_CLIENT_SCHEMES,
    LOOPBACK_HOSTS,
    UNKNOWN_CLIENT_NAME,
} from './connect.constants'

export interface ClientIdentity {
    isRecognized: boolean
    name: string
    redirectHost: string
}

export function identifyClient(
    clientName: string | undefined,
    redirectUri: string
): ClientIdentity {
    const url = new URL(redirectUri)
    const isRecognized = isRecognizedRedirect(url)
    const claimed = clientName?.trim() || DEFAULT_CLIENT_NAME
    const name =
        !isRecognized && IMPERSONATED_NAMES.test(claimed)
            ? UNKNOWN_CLIENT_NAME
            : claimed

    return { isRecognized, name, redirectHost: url.host || url.protocol }
}

function isRecognizedRedirect(url: URL): boolean {
    if (KNOWN_CLIENT_SCHEMES.includes(url.protocol)) {
        return true
    }

    if (LOOPBACK_HOSTS.includes(url.hostname)) {
        return true
    }

    return KNOWN_CLIENT_REDIRECTS.includes(`${url.origin}${url.pathname}`)
}
