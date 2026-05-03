# WolfBot Private AI Workspace

Private v1 scaffold for `https://wolf.discount/ai`.

## What It Does

- Serves a locked early-release web app at `/ai` and `/AI`.
- Creates a 25 GB app-enforced workspace at `C:\WolfBot\workspaces\anthony` by default.
- Keeps memory, tasks, uploads, logs, and task outputs inside that workspace.
- Rejects file paths that escape the workspace root.
- Runs a background worker every 5 minutes.
- Uses Ollama locally first, with OpenAI Responses API fallback when `OPENAI_API_KEY` is configured.
- Reuses a valid WOLF FD employee session when the browser sends `fd_session`.
- Accepts approved WOLF FD email/password credentials directly from the early-release login.
- Keeps PIN/access-token login as an internal backup while public signups are pending.
- Reports chat/task token usage to the WOLF-FD BotBot ledger when the service token is configured.
- Supports browser voice input/output through Web Speech APIs for the first usable pass.
- Supports image/file uploads and passes workspace images to Ollama vision-capable models.

## Run Locally

```powershell
npm start
```

Open:

```text
http://127.0.0.1:5062/AI
```

Default local development login token:

```text
wolfbot-dev-local
```

For real deployment, set these environment variables instead of using the development token:

```powershell
$env:WOLFBOT_ACCESS_TOKEN = "choose-a-private-token"
$env:WOLFBOT_SESSION_SECRET = "choose-a-long-random-secret"
$env:WOLFBOT_WORKSPACE_ROOT = "C:\WolfBot\workspaces\anthony"
$env:WOLFBOT_PORT = "5062"
$env:WOLFBOT_OLLAMA_URL = "http://192.168.4.80:11434"
$env:WOLF_FD_API_URL = "http://127.0.0.1:5057"
$env:WOLF_FD_LEDGER_TOKEN = "load-from-secure-env"
```

## Files Inside The Workspace

- `memory/core.md`
- `memory/projects.md`
- `memory/summaries/`
- `tasks/inbox.jsonl`
- `tasks/active.jsonl`
- `tasks/done.jsonl`
- `tasks/errors.jsonl`
- `uploads/`
- `outputs/tasks/`
- `logs/`

## Deploy Behind Nginx

Proxy `https://wolf.discount/ai/` to the Node service:

```nginx
location /ai/ {
    proxy_pass http://127.0.0.1:5062/ai/;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

## Test

```powershell
npm test
```

The smoke test starts the app on a temporary port, verifies auth, verifies workspace file writes,
checks path-escape rejection, and confirms task queue creation.
