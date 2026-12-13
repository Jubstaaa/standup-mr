import type { Context } from 'hono'

import { verifyOAuthQueryParams } from '@better-auth/oauth-provider'
import { z } from 'zod'

import type { Auth } from '../auth/auth'

const redirectSchema = z.object({ url: z.string() })
const clientSchema = z.object({ client_name: z.string().optional() })

export async function clientName(
    auth: Auth,
    c: Context,
    clientId: string
): Promise<string | undefined> {
    const response = await auth.api.getOAuthClientPublic({
        asResponse: true,
        headers: c.req.raw.headers,
        query: { client_id: clientId },
    })

    if (!response.ok) {
        return undefined
    }

    return clientSchema.parse(await response.json()).client_name
}

export async function completeAuthorization(
    auth: Auth,
    c: Context,
    oauthQuery: string,
    accept: boolean
): Promise<string> {
    const consentUrl = await redirectOf(
        auth.api.oauth2Continue({
            asResponse: true,
            body: { oauth_query: oauthQuery, postLogin: true },
            headers: c.req.raw.headers,
        })
    )

    return consent(auth, c, signedQueryOf(consentUrl), accept)
}

export async function consent(
    auth: Auth,
    c: Context,
    oauthQuery: string,
    accept: boolean
): Promise<string> {
    return redirectOf(
        auth.api.oauth2Consent({
            asResponse: true,
            body: { accept, oauth_query: oauthQuery },
            headers: c.req.raw.headers,
        })
    )
}

export async function sessionUserId(
    auth: Auth,
    c: Context
): Promise<string | undefined> {
    const session = await auth.api.getSession({ headers: c.req.raw.headers })

    return session?.user.id
}

export async function signInAnonymously(
    auth: Auth,
    c: Context,
    oauthQuery: string
): Promise<Response> {
    const { baseURL } = await auth.$context
    const response = await auth.handler(
        new Request(`${baseURL}/sign-in/anonymous`, {
            body: JSON.stringify({ oauth_query: oauthQuery }),
            headers: {
                'content-type': 'application/json',
                'origin': new URL(baseURL).origin,
            },
            method: 'POST',
        })
    )
    const target = await redirectOf(Promise.resolve(response))
    const redirect = c.redirect(target)

    for (const cookie of response.headers.getSetCookie()) {
        redirect.headers.append('set-cookie', cookie)
    }

    return redirect
}

export async function verifiedQuery(
    auth: Auth,
    query: string
): Promise<undefined | URLSearchParams> {
    const { secret } = await auth.$context

    return (await verifyOAuthQueryParams(query, secret))
        ? new URLSearchParams(query)
        : undefined
}

async function redirectOf(pending: Promise<Response>): Promise<string> {
    const response = await pending

    if (!response.ok) {
        throw new Error(
            `Better Auth answered ${response.status}: ${await response.text()}`
        )
    }

    return redirectSchema.parse(await response.json()).url
}

function signedQueryOf(url: string): string {
    return new URL(url, 'http://local.invalid').search.slice(1)
}
