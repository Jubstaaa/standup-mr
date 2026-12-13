import type { ProviderKind } from '@standup/remote-api'

import { html, raw } from 'hono/html'

import type { Account } from '../accounts/accounts.types'
import type { Schedule, Webhook } from '../store/store.types'
import type { ClientIdentity } from './client-identity'

import { describeSchedule } from '../schedule/schedule'
import {
    DAY_NAMES,
    DEFAULT_TIME,
    DEFAULT_TIMEZONE,
    TIMEZONES,
    WEEKDAYS,
} from '../schedule/schedule.constants'
import { GITHUB_HOST } from '../upstream/upstream.constants'
import { PAGE_STYLE } from './connect-page.constants'
import {
    CHECK_ICON,
    CLAUDE_ICON,
    CROSS_ICON,
    LOCK_ICON,
    MERGE_LINE,
    PROVIDER_ICONS,
} from './connect-page.icons'

export interface ConnectPageModel {
    accounts: Account[]
    client: ClientIdentity
    error?: string | undefined
    githubInstallUrl?: string | undefined
    notice?: string | undefined
    pendingId: string
    providers: ProviderLink[]
    schedule?: Schedule | undefined
    selfHosted?: SelfHostedPanel | undefined
    webhook?: undefined | Webhook
}

export type Html = ReturnType<typeof html>

interface ProviderLink {
    host: string
    href: string
    kind: ProviderKind
}

interface SelfHostedPanel {
    callbackUrl: string
    canSetUp: boolean
    host: string
    kind: ProviderKind
    setupUrl: string
    signInHref?: string | undefined
}

export const SOURCE_URL = 'https://github.com/Jubstaaa/standup-mr'

const WEBHOOK_NAMES: Record<Webhook['kind'], string> = {
    'discord': 'Discord',
    'google-chat': 'Google Chat',
    'slack': 'Slack',
}

export function renderConnectPage(model: ConnectPageModel): Html {
    const base = `/connect/${encodeURIComponent(model.pendingId)}`
    const client = model.client.name
    const canFinish = model.accounts.length > 0

    return renderDocument(
        `Connect standup-mr to ${model.client.name}`,
        html`${lockup(model.client)}
        <h1>Connect standup-mr to ${client}</h1>
        <p class="lede">${client} will read your merge requests to write your standup.</p>
        ${
            model.client.isRecognized
                ? html`<p class="return">You'll return to <strong>${model.client.redirectHost}</strong>. Didn't start this there? Close this page.</p>`
                : html`<p class="warning" role="alert"><strong>standup-mr doesn't recognize this app.</strong> Anything you link here goes to <strong>${model.client.redirectHost}</strong>. Only continue if you set that app up yourself; if someone sent you this link, close this page.</p>`
        }
        ${model.error ? html`<p class="error" role="alert">${model.error}</p>` : ''}
        ${model.notice ? html`<p class="notice" role="status">${model.notice}</p>` : ''}
        ${scopeList()}
        <section class="block" aria-labelledby="accounts-title">
            <h2 id="accounts-title">Accounts</h2>
            ${accountRows(base, model.accounts)}
            ${providerButtons(model)}
            ${githubHint(model)}
            ${selfHostedSection(base, model.selfHosted)}
        </section>
        ${webhookForm(base, model.webhook, model.schedule)}
        <form method="post" action="${base}/finish" class="finish">
            <button class="primary" type="submit"${canFinish ? '' : ' disabled'}>Continue to ${client}</button>
        </form>
        <form method="post" action="${base}/cancel" class="cancel">
            <button class="quiet" type="submit">Cancel and delete what you entered</button>
        </form>
        <footer class="trust">
            ${LOCK_ICON}
            <p>Tokens and webhooks are encrypted at rest and deleted when you disconnect. Unused connections are deleted after 30 days. <a href="/privacy" target="_blank" rel="noopener">Privacy</a> · <a href="/support" target="_blank" rel="noopener">Support</a> · <a href="${SOURCE_URL}" target="_blank" rel="noopener">Source on GitHub</a></p>
        </footer>`
    )
}

export function renderConsentPage(
    client: ClientIdentity,
    oauthQuery: string
): Html {
    const name = client.name

    return renderDocument(
        `Allow ${client.name} to use standup-mr`,
        html`${lockup(client)}
        <h1>Allow ${name} to use standup-mr?</h1>
        <p class="lede">${name} will read your linked merge request accounts to write your standup.</p>
        ${
            client.isRecognized
                ? html`<p class="return">You'll return to <strong>${client.redirectHost}</strong>.</p>`
                : html`<p class="warning" role="alert"><strong>standup-mr doesn't recognize this app.</strong> It sends you to <strong>${client.redirectHost}</strong>. Only allow it if you set that app up yourself.</p>`
        }
        <form method="post" action="/connect/consent" class="finish">
            <input type="hidden" name="oauth_query" value="${oauthQuery}">
            <button class="primary" type="submit" name="accept" value="yes">Allow</button>
            <button class="quiet" type="submit" name="accept" value="no">Deny</button>
        </form>`
    )
}

export function renderDocument(title: string, body: Html): Html {
    return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex">
<title>${title}</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/icon.png" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<style>${raw(PAGE_STYLE)}</style>
</head>
<body>
<main class="sheet">${body}</main>
</body>
</html>`
}

export function renderLandingPage(mcpUrl: string): Html {
    return renderDocument(
        'standup-mr',
        html`<div class="lockup lockup-solo" aria-hidden="true"><span class="tile tile-standup"><img src="/icon.png" alt="" width="56" height="56"></span></div>
        <h1>standup-mr</h1>
        <p class="lede">Your standup from merge request state, in any AI assistant.</p>
        <p class="return">Add <strong>${mcpUrl}</strong> as a remote MCP server in Claude, ChatGPT, Cursor, VS Code, Gemini CLI or Codex, then sign in.</p>
        <footer class="trust"><p><a href="${SOURCE_URL}">Source and docs</a> · <a href="/privacy">Privacy</a> · <a href="/support">Support</a></p></footer>`
    )
}

export function renderMessagePage(title: string, body: string): Html {
    return renderDocument(
        title,
        html`<div class="lockup lockup-solo" aria-hidden="true"><span class="tile tile-standup"><img src="/icon.png" alt="" width="56" height="56"></span></div>
        <h1>${title}</h1>
        <p class="lede">${body}</p>`
    )
}

function accountRows(base: string, accounts: Account[]): Html {
    if (accounts.length === 0) {
        return html`<p class="empty">No account linked yet. Link at least one to continue.</p>`
    }

    const rows = accounts.map(
        account => html`<li class="account">
            <span class="account-mark">${PROVIDER_ICONS[account.provider]}</span>
            <span class="account-name"><strong>${account.username}</strong><span>${account.host}</span></span>
            <form method="post" action="${base}/accounts/${encodeURIComponent(account.id)}/remove">
                <button class="quiet" type="submit" aria-label="Remove ${account.username} on ${account.host}">Remove</button>
            </form>
        </li>`
    )

    return html`<ul class="accounts">${rows}</ul>`
}

function clientTile(client: ClientIdentity): Html {
    const clientName = client.name
    const mark =
        client.isRecognized && /claude/i.test(clientName)
            ? CLAUDE_ICON
            : html`<span class="monogram">${clientName.slice(0, 1).toUpperCase()}</span>`

    return html`<span class="tile tile-client" title="${clientName}">${mark}</span>`
}

function githubHint(model: ConnectPageModel): '' | Html {
    const hasGithub = model.providers.some(link => link.kind === 'github')

    if (!hasGithub || !model.githubInstallUrl) {
        return ''
    }

    return html`<p class="hint">Org repositories missing? <a href="${model.githubInstallUrl}" target="_blank" rel="noopener">Install the GitHub App on your org</a>, or add github.com as a host below with a fine-grained token.</p>`
}

function hiddenHost(panel: SelfHostedPanel): Html {
    return html`<input type="hidden" name="provider" value="${panel.kind}"><input type="hidden" name="host" value="${panel.host}">`
}

function hostFields(panel?: SelfHostedPanel): Html {
    const kind = panel?.kind ?? 'gitlab'

    return html`<label>Provider
        <select name="provider">
            <option value="gitlab"${kind === 'gitlab' ? ' selected' : ''}>GitLab</option>
            <option value="github"${kind === 'github' ? ' selected' : ''}>GitHub Enterprise</option>
        </select>
    </label>
    <label>Host <input name="host" value="${panel?.host ?? ''}" placeholder="gitlab.example.com" required autocomplete="off" autocapitalize="off" spellcheck="false"></label>`
}

function lockup(client: ClientIdentity): Html {
    return html`<div class="lockup" aria-hidden="true">
        ${clientTile(client)}
        ${MERGE_LINE}
        <span class="tile tile-standup"><img src="/icon.png" alt="" width="56" height="56"></span>
    </div>`
}

function providerButtons(model: ConnectPageModel): '' | Html {
    if (model.providers.length === 0) {
        return ''
    }

    const buttons = model.providers.map(link => {
        const label = link.host === GITHUB_HOST ? 'GitHub' : link.host

        return html`<a class="provider" href="${link.href}">${PROVIDER_ICONS[link.kind]}<span>Link a ${label} account</span></a>`
    })

    return html`<div class="providers">${buttons}</div>`
}

function scheduleForm(base: string, schedule?: Schedule): Html {
    const timezone = schedule?.timezone ?? DEFAULT_TIMEZONE
    const days = new Set((schedule?.days ?? WEEKDAYS).split(','))
    const zones = TIMEZONES.map(
        zone =>
            html`<option${zone === timezone ? ' selected' : ''}>${zone}</option>`
    )
    const dayBoxes = DAY_NAMES.map(
        ([value, name]) =>
            html`<label class="check"><input type="checkbox" name="day" value="${value}"${days.has(value) ? ' checked' : ''}>${name}</label>`
    )

    return html`<div class="setup" id="schedule">
        <h3>Post automatically</h3>
        ${scheduleStatus(schedule)}
        <form method="post" action="${base}/schedule" class="fields">
            <label class="check"><input type="checkbox" name="enabled"${schedule ? ' checked' : ''}>Post the digest on a schedule</label>
            <div class="split">
                <label>Time <input name="time" type="time" value="${schedule?.time ?? DEFAULT_TIME}" required></label>
                <label>Time zone <select name="timezone">${zones}</select></label>
            </div>
            <fieldset class="days"><legend>Days</legend>${dayBoxes}</fieldset>
            <button class="secondary" type="submit">Save schedule</button>
        </form>
        <form method="post" action="${base}/schedule/test">
            <button class="quiet" type="submit">Send a test now</button>
        </form>
    </div>`
}

function scheduleStatus(schedule?: Schedule): '' | Html {
    if (!schedule) {
        return ''
    }

    const warning = schedule.lastWarning ? ` ${schedule.lastWarning}` : ''
    const last = schedule.lastError
        ? html`<p class="hint">Last run failed: ${schedule.lastError}</p>`
        : schedule.lastSentAt
          ? html`<p class="hint">Last posted ${new Date(
                schedule.lastSentAt
            ).toLocaleString('en-GB', {
                dateStyle: 'medium',
                timeStyle: 'short',
                timeZone: schedule.timezone,
            })}.${warning}</p>`
          : ''

    return html`<p class="saved">${describeSchedule(schedule)}.</p>${last}`
}

function scopeList(): Html {
    return html`<ul class="scope" aria-label="What standup-mr can do">
        <li class="can">${CHECK_ICON}<span>Read your merge requests, reviews and pipeline logs</span></li>
        <li class="can">${CHECK_ICON}<span>Post your note to a chat channel when you ask, or on your schedule</span></li>
        <li class="cannot">${CROSS_ICON}<span>Push code, comment, approve or change anything</span></li>
    </ul>`
}

function selfHostedPanel(base: string, panel: SelfHostedPanel): Html {
    const host = panel.host
    const signIn = panel.signInHref
        ? html`<a class="provider" href="${panel.signInHref}">${PROVIDER_ICONS[panel.kind]}<span>Sign in with ${host}</span></a>`
        : html`<p class="hint">${host} isn't set up for sign-in yet.</p>`

    return html`<div class="panel">
        ${signIn}
        ${panel.canSetUp ? setupSteps(base, panel) : ''}
        ${tokenOption(base, panel)}
        <a class="quiet" href="${base}">Use a different host</a>
    </div>`
}

function selfHostedSection(base: string, panel?: SelfHostedPanel): Html {
    const body = panel
        ? selfHostedPanel(base, panel)
        : html`<form method="post" action="${base}/self-hosted" class="fields">
            <p class="hint">Your company's GitLab or GitHub Enterprise. Sign in through an OAuth application you register there, or paste a token.</p>
            ${hostFields()}
            <button class="secondary" type="submit">Continue</button>
        </form>`

    return html`<details class="disclosure" id="self-hosted"${panel ? ' open' : ''}>
        <summary>Your company's GitLab or GitHub Enterprise</summary>
        <div class="fields">${body}</div>
    </details>`
}

function setupSteps(base: string, panel: SelfHostedPanel): Html {
    const host = panel.host
    const scopes =
        panel.kind === 'github'
            ? html`<code>repo</code> and <code>read:user</code>. GitHub has no read-only scope for private pull requests, so <code>repo</code> is the narrowest that works.`
            : html`<code>read_api</code> and <code>read_user</code>, and tick Confidential.`

    return html`<div class="setup">
        <h3>Set up sign-in to ${host}</h3>
        <ol class="steps">
            <li><a href="${panel.setupUrl}" target="_blank" rel="noopener">Create an OAuth application on ${host}</a>. Anyone with an account can; an admin can make it trusted.</li>
            <li>Use this redirect URI: <code class="copy">${panel.callbackUrl}</code></li>
            <li>Scopes: ${scopes}</li>
            <li>Paste the application ID and secret here. Only this connection signs in with them, and they are locked once you do.</li>
        </ol>
        <form method="post" action="${base}/instances" class="fields">
            ${hiddenHost(panel)}
            <label>Application ID <input name="client_id" required autocomplete="off" spellcheck="false"></label>
            <label>Secret <input name="client_secret" type="password" required autocomplete="off"></label>
            <button class="secondary" type="submit">Save and sign in</button>
        </form>
    </div>`
}

function tokenOption(base: string, panel: SelfHostedPanel): Html {
    const scope =
        panel.kind === 'github'
            ? 'read access to pull requests, actions and checks'
            : html`<code>read_api</code>`

    return html`<details class="nested">
        <summary>Or paste a personal access token</summary>
        <form method="post" action="${base}/token" class="fields">
            ${hiddenHost(panel)}
            <p class="hint">A read-only token is enough: ${scope}.</p>
            <label>Token <input name="token" type="password" required autocomplete="off"></label>
            <button class="secondary" type="submit">Add account</button>
        </form>
    </details>`
}

function webhookForm(
    base: string,
    webhook?: Webhook,
    schedule?: Schedule
): Html {
    const saved = webhook
        ? html`<p class="saved">Notes go to a ${WEBHOOK_NAMES[webhook.kind]} channel (${new URL(webhook.url).host}).</p>`
        : ''
    const remove = webhook
        ? html`<form method="post" action="${base}/webhook"><input type="hidden" name="url" value=""><button class="quiet" type="submit">Stop posting to this channel</button></form>`
        : ''

    return html`<details class="disclosure disclosure-last"${webhook ? ' open' : ''}>
        <summary>Post notes to a chat channel <span class="optional">Optional</span></summary>
        <div class="fields">
            <p class="hint">Paste a Slack, Discord or Google Chat webhook. Your assistant posts there when you ask it to, or on a schedule you set.</p>
            ${saved}
            <form method="post" action="${base}/webhook" class="fields">
                <label>Webhook URL <input name="url" type="password" placeholder="https://hooks.slack.com/services/…" autocomplete="off"></label>
                <button class="secondary" type="submit">${webhook ? 'Replace webhook' : 'Save webhook'}</button>
            </form>
            ${remove}
            ${webhook ? scheduleForm(base, schedule) : ''}
        </div>
    </details>`
}
