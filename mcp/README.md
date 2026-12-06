# MCP server

Exposes three tools — `get_standup_data`, `get_note_instructions` and
`post_standup_note` — for either GitLab or GitHub. `get_standup_data` returns
the same JSON as `standup fetch`.

This is the local, stdio server: it runs on your machine and reads tokens from
its environment. On claude.ai (web or mobile), use the hosted connector instead
— see the [hosted connector](../README.md#hosted-connector-any-ai-assistant).

## Configure

GitLab:

```json
{
    "mcpServers": {
        "standup": {
            "command": "npx",
            "args": ["-y", "standup-mr", "mcp"],
            "env": {
                "GITLAB_HOST": "gitlab.example.com",
                "GITLAB_TOKEN": "glpat-..."
            }
        }
    }
}
```

GitHub:

```json
{
    "mcpServers": {
        "standup": {
            "command": "npx",
            "args": ["-y", "standup-mr", "mcp"],
            "env": {
                "GITHUB_HOST": "github.com",
                "GITHUB_TOKEN": "ghp_..."
            }
        }
    }
}
```

### Running from a clone

If you're working from a local clone instead of the published package, point
`command` at `node` and `args` at the absolute path to the built server:

```json
{
    "mcpServers": {
        "standup": {
            "command": "node",
            "args": ["/absolute/path/to/standup-mr/dist/mcp/server.js"],
            "env": {
                "GITHUB_HOST": "github.com",
                "GITHUB_TOKEN": "ghp_..."
            }
        }
    }
}
```

`GITLAB_HOST`/`GITLAB_TOKEN` and `GITHUB_HOST`/`GITHUB_TOKEN` are the supported
configuration for MCP use — set whichever pair matches the provider you want.
If `glab` or `gh` happens to be installed and authenticated it is used as a
fallback, but do not rely on that inside a container.

The tool returns data only. Ask your client to write the note, or install the
Claude Code plugin (`/plugin install standup@standup-mr`), which carries the
note-writing rules.

## Cursor, Codex and other clients

If you're not using Claude Code, wire up the MCP server for live data and
paste in the note-writing rules separately.

**Cursor** — add to `~/.cursor/mcp.json` (global) or `.cursor/mcp.json`
(project-local):

```json
{
    "mcpServers": {
        "standup": {
            "command": "npx",
            "args": ["-y", "standup-mr", "mcp"],
            "env": {
                "GITHUB_TOKEN": "ghp_..."
            }
        }
    }
}
```

**Codex** — add to `~/.codex/config.toml`:

```toml
[mcp_servers.standup]
command = "npx"
args = ["-y", "standup-mr", "mcp"]

[mcp_servers.standup.env]
GITHUB_TOKEN = "ghp_..."
```

The exact config key and file path are version-dependent for both clients —
if a snippet above doesn't work, check [Cursor's MCP
docs](https://docs.cursor.com/context/mcp) or Codex's own config
documentation for the current format rather than trusting this file blindly.

## Tools

| Tool                    | What it does                                                                                 |
| ----------------------- | -------------------------------------------------------------------------------------------- |
| `get_standup_data`      | Reads the provider and returns the report as JSON. Optional `provider`, `host`, `lang`.      |
| `get_note_instructions` | Returns the note-writing rules, so the assistant can write the note the way the skill would. |
| `post_standup_note`     | Posts a finished note to a Slack, Discord or Google Chat webhook.                            |

## Posting a note

`post_standup_note` reads the webhook URL from `STANDUP_WEBHOOK_URL` and never
takes it as an argument — anyone holding that URL can post to the channel, so
it belongs with the tokens, not in a transcript. The payload shape is inferred
from the URL: an https webhook path on hooks.slack.com, chat.googleapis.com or
discord.com, with no credentials or custom port. Any other URL needs `kind`.

Three shapes are implemented: `slack` and `google-chat` both post `{"text"}`,
`discord` posts `{"content"}`.

Slack and Google Chat do not render standard Markdown, so the note is rewritten
on the way out: `**bold**` becomes `*bold*` and a `##` heading becomes a bold
line. Inline code, fenced blocks and their contents are left alone. Discord
speaks Markdown natively and is sent untouched. Mentions are neutralised on
every kind, so a merge request title holding `<!channel>`, `<@U1>` or
`<users/all>` cannot ping anyone. Anything else that accepts a Slack-shaped body —
Mattermost, Rocket.Chat, an n8n or Zapier endpoint — works today by passing
`kind: "slack"`, or `--slack URL` on the CLI.
