import type { CookieOptions } from 'hono/utils/cookie'

import { CONNECT_COOKIE, SECURE_CONNECT_COOKIE } from './connect.constants'

export function connectCookie(siteUrl: URL): {
    name: string
    options: CookieOptions
} {
    const secure = siteUrl.protocol === 'https:'

    return {
        name: secure ? SECURE_CONNECT_COOKIE : CONNECT_COOKIE,
        options: {
            httpOnly: true,
            path: secure ? '/' : '/connect',
            sameSite: 'Lax',
            secure,
        },
    }
}
