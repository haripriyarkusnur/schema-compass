# Deploying Scheme Compass

The [Dockerfile](../Dockerfile) builds one container with the web app, the API and the MCP
server, so any host that runs a Dockerfile works. Measured locally with document search in
use, the Python processes took about 250 MB of memory.

## Render (free plan)

1. Push the repository to GitHub.
2. On [Render](https://dashboard.render.com/blueprints), choose **New Blueprint Instance** and
   pick the repository. It reads [render.yaml](../render.yaml).
3. When asked for `ANTHROPIC_API_KEY`, leave it empty to run without AI, or paste a key.
4. When the build finishes, open the URL, sign up, and try one of the examples.

A free instance sleeps when nobody uses it, so the first visit afterwards is slow. Its disk is
also temporary. That is handled: the browser keeps the answers and sends them back when the
server no longer knows the conversation.

**Accounts need a permanent disk.** They are kept in one SQLite file (`ACCOUNTS_DB`). On a free
instance that file is lost at every restart or deploy, so people would have to sign up again
before they can use the app; their answers stay in the browser they used. To keep accounts, use a plan with a disk mounted
at `/app/state`, or any host with a volume there.

## Settings

| Variable | Meaning | Default |
|---|---|---|
| `ANTHROPIC_API_KEY` | Turns on the AI features. Without it the app still works. | off |
| `LLM_DAILY_LIMIT` | Most model calls per UTC day, for each of the two processes (API and MCP server), reset on restart | no limit |
| `RATE_LIMIT_PER_MINUTE` | POST requests per visitor | no limit |
| `AI_RATE_LIMIT_PER_MINUTE` | `/ai/*` requests per visitor | no limit |
| `TRUST_PROXY` | `1` when a proxy sets `X-Forwarded-For`, as on Render | off |
| `CORS_ORIGINS` | Only needed when the web app is on another address | localhost |
| `ACCOUNTS_DB` | SQLite file for accounts | `/app/state/accounts.sqlite` in the container |
| `PORT` | Port to listen on | 8000 |

If you set an API key on a public site, also set a spending limit in the Anthropic Console.
A visitor can fake `X-Forwarded-For`, so the per-visitor limits are a courtesy, not a guarantee.

## Before you share the link

- The scheme rules are **unverified** and the app says so on every screen. Keep that notice.
- "Ask about a scheme" needs the official documents, fetched during the build. If the
  government sites refuse the build server, the build log shows `[fail]` lines and the app
  hides the feature.
- Accounts hold names, emails and personal answers. Back up and protect that file.
- `/docs` shows the interactive API documentation.
