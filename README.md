# standup-mr

Standup notes from **merge request state**, not commit logs.

Most standup tools read your local `git log`. That answers "what did I type",
which is not what anyone asks in a standup. This one reads GitLab or GitHub:
what is ready to merge, what is blocked, what is waiting on you — and when a
pipeline is red, it opens the job log and tells you **why**.

![standup-mr reading a GitLab project: ready, blocked, draft, and the error line from a failed job](assets/demo.gif)

## Features

|                                               | commit-log tools | standup-mr                                            |
| --------------------------------------------- | ---------------- | ----------------------------------------------------- |
| Source                                        | local `git log`  | GitLab or GitHub API                                  |
| Merge request state                           | ✗                | ready / blocked / draft / stale                       |
| Review queue                                  | ✗                | pending only, approvals filtered out                  |
| Failed pipeline                               | ✗                | error lines from the job trace or the Actions job log |
| Self-hosted (GitLab CE/EE, GitHub Enterprise) | varies           | first class                                           |

## Architecture

```mermaid
flowchart LR
    cli[CLI core: fetch, post, instructions] --> providers[GitLab and GitHub APIs]
    providers --> trace[Failed job logs]
    mcp[Local MCP server, stdio] --> cli
    remote[Hosted MCP server remote/] --> cli
    remote --> auth[Better Auth OAuth]
    remote --> db[(Encrypted connections)]
    skill[Claude Code plugin skill] --> mcp
    cli --> chat[Slack, Discord, Google Chat webhooks]
```

One core in `src/` reads merge request state and failed job logs and returns JSON; every surface is a thin layer over it. The CLI talks to the APIs through `@octokit/rest` and `@gitbeaker/core`, with `p-retry` and `p-map` around them; the local MCP server adds the MCP SDK and `zod`; the hosted server in `remote/` adds sign-in and encrypted storage of each user's provider tokens. Writing the note itself is the model's job, in the MCP prompt or the Claude Code skill.

## Getting started

Node 22 or newer. The CLI core (`fetch`, `post`, `instructions`) loads
`@octokit/rest`, `@gitbeaker/core`, `p-retry` and `p-map`. The MCP server
(`mcp` command) also loads `@modelcontextprotocol/server` and `zod`. All of
them are installed with the package.

```bash
npx standup-mr fetch                            # JSON, provider auto-detected
npx standup-mr fetch --provider github          # GitHub
npx standup-mr fetch --provider gitlab          # GitLab
npx standup-mr fetch --markdown                 # structured digest
npx standup-mr fetch --lang tr                  # Turkish date labels
```

```bash
npx standup-mr fetch --markdown | npx standup-mr post --google-chat "$URL"
```

### Identity

|             | GitHub                                      | GitLab                                                  |
| ----------- | ------------------------------------------- | ------------------------------------------------------- |
| Flags       | `--host` / `--token`                        | `--host` / `--token`                                    |
| Env         | `GITHUB_HOST` / `GITHUB_TOKEN`              | `GITLAB_HOST` / `GITLAB_TOKEN`                          |
| CLI session | [`gh`](https://cli.github.com/) auth config | [`glab`](https://gitlab.com/gitlab-org/cli) auth config |

GitHub defaults to `github.com` when no host is given. GitLab has no default —
self-hosted is the norm there, so a host must come from a flag, env var, or
`glab`'s own config.

The provider itself is picked in this order:

1. `--provider github` / `--provider gitlab`, if passed
2. a recognizable `--host` (`github.com`, `gitlab.com`, or a hostname
   containing `github`/`gitlab`)
3. `STANDUP_PROVIDER`, or whichever of the `GITHUB_*` / `GITLAB_*` env pairs
   is set
4. whichever of `gh` / `glab` is logged in

If none of these resolve — or both do, ambiguously — the command fails with a
clear error instead of guessing.

So if you already use `gh` or `glab`, there is nothing to configure.

### Post it to chat

```bash
npx standup-mr fetch --markdown | npx standup-mr post --slack "$SLACK_WEBHOOK_URL"
```

## Usage

### Hosted connector

No token, no config file — sign in instead. The hosted server speaks the
standard MCP OAuth flow, so any assistant that supports remote MCP servers can
use it: add the URL, and a browser page opens where you sign in.

```
https://standup.ilkerbalcilar.com/mcp
```

[![Add to Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](https://cursor.com/en/install-mcp?name=standup&config=eyJ1cmwiOiJodHRwczovL3N0YW5kdXAuaWxrZXJiYWxjaWxhci5jb20vbWNwIn0%3D)
[![Install in VS Code](https://img.shields.io/badge/VS_Code-Install_standup-0098FF?logo=visualstudiocode&logoColor=white)](https://insiders.vscode.dev/redirect/mcp/install?name=standup&config=%7B%22type%22%3A%22http%22%2C%22url%22%3A%22https%3A%2F%2Fstandup.ilkerbalcilar.com%2Fmcp%22%7D)

| Assistant                            | How                                                                                                                  |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| **claude.ai** (web, mobile, Desktop) | Settings → Connectors → Add custom connector → paste the URL → Connect                                               |
| **Claude Code**                      | `claude mcp add --scope user --transport http standup https://standup.ilkerbalcilar.com/mcp`, then `/mcp` to sign in |
| **Cursor**                           | The button above, or `"standup": { "url": "https://standup.ilkerbalcilar.com/mcp" }` in `~/.cursor/mcp.json`         |
| **VS Code** (Copilot)                | The button above, or `"standup": { "type": "http", "url": "https://standup.ilkerbalcilar.com/mcp" }` in `mcp.json`   |
| **Gemini CLI**                       | `gemini extensions install https://github.com/Jubstaaa/standup-mr`, then `/mcp auth standup`                         |
| **Codex CLI**                        | `codex mcp add standup --url https://standup.ilkerbalcilar.com/mcp`, then `codex mcp login standup`                  |
| **ChatGPT**                          | With developer mode on: Settings → Apps → Create → paste the URL, OAuth                                              |

claude.ai and Claude Code are tested end to end; the others use the same
standard flow. If one of them doesn't sign in, please
[open an issue](https://github.com/Jubstaaa/standup-mr/issues).

On the sign-in page you link the accounts the note should read:

- **GitHub** — sign in through the standup-mr GitHub App. It only sees the
  repositories it is installed on, so install it on your org too; if the org
  won't approve it, add github.com with a fine-grained token instead.
- **gitlab.com** — sign in with GitLab.
- **Your company's GitLab or GitHub Enterprise** — type the host. The page
  shows the exact redirect URI and scopes for an OAuth application on your
  host; you paste its ID and secret and sign in with it. The application is
  kept for your connection only, so register your own rather than sharing a
  colleague's. A read-only token works too.
- **Chat webhook** _(optional)_ — Slack, Discord or Google Chat, so your assistant
  can post the finished note when you ask it to.

Link as many as you like — say, GitHub for side projects and your company's
GitLab for work — then ask for "my standup" or "my work standup". With
several accounts linked, the assistant asks which one you mean.

Added in an assistant with a mobile app — Claude or ChatGPT — it works from
your phone too: ask for your standup on the way to the meeting.

**What is stored.** Your provider tokens, webhook URL and, for a self-hosted
host, your OAuth application's ID and secret, encrypted with AES-256-GCM, and
only to read your merge requests and post your note. The access tokens your
assistant holds are stored as hashes. Disconnecting deletes all of it;
connections unused for 30 days are deleted. One exception for now: self-hosted
OAuth applications registered before per-connection apps were introduced are
also kept in the old shared table, so a rollback still works, until the next
release removes it. The server is
the code in [`remote/`](remote/).

**When to use the local server instead.** A GitLab behind a VPN or on a
private network is out of reach of a hosted server. Run the stdio server
below on your own machine — the token never leaves it.

### Local MCP server and Claude Code plugin

The Claude Code plugin ships the note-writing playbook as the `standup` skill:

```
/plugin marketplace add Jubstaaa/standup-mr
/plugin install standup@standup-mr
```

Then type `/standup`. Updates come with `/plugin marketplace update standup-mr`.

The local MCP server serves the same tools to Claude Desktop, Cursor, Codex and any client that runs a local process; its configuration, the three tools and how `post_standup_note` sends a note are in [`mcp/README.md`](mcp/README.md). Outside MCP, the note-writing rules are on stdout:

```bash
npx standup-mr instructions >> AGENTS.md
```

### The digest

`--markdown` organizes the raw material into readable sections. It does **not**
group events into themes or diagnose blockers — that is the model's work, and it
lives in the MCP client's prompt or in the Claude Code skill.

- Without AI: a structured digest.
- With AI: a note you can read out.

Anonymised output from a real Monday run — note that Friday and Saturday each
get their own section, and that a merge request GitLab has not evaluated is not
called ready:

```markdown
# Monday, 31 August — dev

_Structured digest — not a written note._

## Previous working day: Friday, 28 August

- `acme/ui` pushed to — fix(keyboard): scale keys to viewport (4 commits)
- `acme/ui` accepted — chore(deps): bump @acme/ui to 0.5.18
- `acme/api` opened — feat: package subscription sales

## Previous working day: Saturday, 29 August

- `acme/ui` pushed to — fix(keyboard): close the autofill bar (1 commit)

## Ready to merge (2)

- `acme/api` !196 fix: normalise the +90 trunk prefix
- `acme/web` !194 refactor: loading state — **no pipeline ran**

## Blocked (1)

- `acme/terminal` !49 fix: relative date chips — **1 unresolved comment(s)**

## Reviews (2 pending)

- `acme/mobile` !501 chore: upgrade to RN 0.87 — Teammate

## Blockers

- `acme/mobile` !6 — job `quality`
    - `npm ERR! code E404`
    - `npm ERR! 404 Not Found - GET https://registry.example.com/@acme%2fui`
```

The last section is the point of the tool. Every other standup tool can tell you
that pipeline is red; this one opens the failed job's log and shows you the
404 — and a 404 rather than a 403 usually means the token's scope is wrong, not
that the package is missing.

### Stability

Since 1.0.0 the CLI commands and flags, the JSON that `fetch` and
`get_standup_data` return, the MCP tool names and arguments, and the
environment variables follow [semantic versioning](https://semver.org/): a
change that would break an existing setup waits for a major release. New
fields in the JSON may appear in minor releases, so read it by name rather
than by position. The hosted server at `standup.ilkerbalcilar.com` is
updated continuously and is not tied to the npm version.

### Known limits

- **GitHub's events feed is shallow.** It is capped at roughly 300 events over
  the last 90 days, so a very active account or an old gap can silently lose
  the earliest events. GitLab has no comparable documented cap.
- **GitHub activity is only visible to a token belonging to that same
  account**, and private-repository events do not show up for anyone else's
  token, even with otherwise sufficient scopes.
- **On GitHub, CI that reports only through the legacy commit-statuses API**
  — still how some vendors integrate — shows up as `pipelineMissing`. Check
  state is read from check-runs only.
- **A blocker whose diagnosis could not be fetched is still reported**, as
  `job: "unknown"` with a `diagnosis unavailable: …`,
  `job log unavailable: HTTP N` or `no failed job found …` error line. The merge
  request is blocked either way; only the explanation is missing. Server
  errors are retried twice first, and a rejected token still fails the run.

## Development

Requires Docker only. The hosted server needs two local secrets to boot; generate them once:

```bash
cp remote/.env.example remote/.env
# in remote/.env: PUBLIC_URL=http://localhost:3007, and ENCRYPTION_KEY and BETTER_AUTH_SECRET from `openssl rand -base64 32`
docker compose up --watch
```

This installs the dependencies inside the container and runs the hosted server from `remote/` with `bun --watch` on http://localhost:3007; saving a file restarts it, and changing `package.json`, `remote/package.json` or `bun.lock` restarts the container. The SQLite database lives in the `data` volume. Signing in needs the GitHub or GitLab OAuth application entries in `remote/.env`. The first run also installs the lefthook hooks of [`@jubstaa/config`](https://github.com/Jubstaaa/configs), which run in the container: ESLint and Prettier on the staged files before each commit, and `verify`, `audit` and alint before each push. If they are missing, install them with `docker compose run --rm dev bunx lefthook install`. CI runs the same checks plus actionlint, zizmor, hadolint and Trivy; run the `verify` script by hand before a large change with:

```bash
docker compose run --rm dev bun run verify
```

The hosted server's tables are declared in `remote/src/store/schema.ts`. After changing it, run `docker compose run --rm dev bun run --cwd remote db:generate` and commit the new file in `remote/drizzle/`; the server applies pending migrations when it starts.

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Deployment

release-please opens the release pull request; merging it publishes the package to npm. A push to `main` that touches `remote/`, `src/`, `skills/`, `config/` or the lockfile runs `deploy.yml`: CI runs again for that commit and reuses the image the pull request built and tested (the build-once tag of the commit's tree, verified by its provenance attestation), or builds, smoke-tests and pushes it when the merged tree is new; then the reusable `kamal-deploy` workflow of [deploy-actions](https://github.com/Jubstaaa/deploy-actions) releases it on the droplet with [Kamal](https://kamal-deploy.org) (`config/deploy.yml`), snapshotting the SQLite database first and restoring it if the release fails; to roll back, run it with an older commit SHA as `version`, adding `restore-snapshot` across a migration.

To run your own hosted server, copy `remote/.env.example` to `remote/.env` and fill it in before `docker compose -f remote/docker-compose.yml up -d`: `PUBLIC_URL` is the origin your assistant sees, `ENCRYPTION_KEY` is 32 random bytes in base64 (`openssl rand -base64 32`) that encrypts every stored token (losing it means every user reconnects), `BETTER_AUTH_SECRET` is another random value of at least 32 characters that signs the sign-in flow ([Better Auth](https://www.better-auth.com) is the OAuth server), `SENTRY_DSN` optionally sends server errors to Sentry or a Sentry-compatible tracker, `BLOCKED_ADDRESSES` lists extra comma-separated addresses or CIDR ranges a self-hosted host must not resolve to, the GitHub and GitLab entries are your OAuth applications, and `IMAGE_TAG` is the full SHA of a `main` commit that deployed (its image is tagged with it).

The server limits only token form attempts itself; the request rate of `POST /mcp` is limited in front of it. The hosted instance does that at Cloudflare (20 POST requests per 10 seconds per address), so give your own server a rate limit in its proxy.

## License

[MIT](LICENSE)
