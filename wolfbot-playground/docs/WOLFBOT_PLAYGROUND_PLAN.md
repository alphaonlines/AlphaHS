# WOLFbot Playground Plan

## Mission

Build `https://wolf.discount/ai` into WOLFbot Playground: a shared-account AI workspace where FD dashboard users can log in, create project files, use local models from MSILaptop, teach skills, edit code, and generate websites/projects/graphics.

## Boundary

- `alphahs`: public web route, FD auth/session reuse, project storage APIs, deployment, routing.
- `MSILaptop`: local model runtime, OpenCLAW/OpenCode skill execution, model health, local command-center telemetry.
- No hosted LLM fallback unless Anthony explicitly changes the architecture.

## Phase 0 - Current Foundation

- MSILaptop identity/personality guide: `C:\Users\antho\AGENTS.md`
- MSILaptop memory: `C:\Users\antho\MSILAPTOP_MEMORY.md`
- Heartbeat and daily summary scripts: `C:\Users\antho\WOLFbot\command-center\scripts`
- Local status logs: `C:\Users\antho\WOLFbot\command-center\logs`
- Static command-center UI draft: `C:\Users\antho\WOLFbot\command-center\public\index.html`
- Remotion launch-video source draft: `C:\Users\antho\WOLFbot\command-center\launch-video`

## Phase 1 - `/ai` Replacement Shell

- Back up current `/srv/www/wolf.discount/ai-guest/index.html`.
- Replace the current coming-soon chat page with WOLFbot Playground shell.
- Keep existing `/ai/api/*` routing to MSILaptop Ollama.
- Keep `/ai/sites/*` static project hosting route.
- Status: live on `wolf.discount/ai` through `wolfbot-ai` on port `5062`.

## Phase 2 - Shared FD Login

Reuse WOLF-FD auth endpoints:

- `GET /fd/api/api/auth/config`
- `POST /fd/api/api/auth/login`
- `POST /fd/api/api/auth/google/start`
- `GET /fd/api/api/auth/me`
- `POST /fd/api/api/auth/logout`

Current implementation:

- `wolfbot-ai` checks the incoming browser cookies for `fd_session`.
- Valid sessions are verified through `WOLF_FD_API_URL/api/auth/me`.
- PIN/access-token login remains as a backup path.
- Chat/task token usage is sent back to the WOLF-FD BotBot ledger with the authenticated employee key.

## Phase 3 - Per-User Project Files

Suggested root on `alphahs`:

```text
/home/alphahs/wolfbot-playground/workspaces/{userId}/{projectId}
```

Each project should include:

- `README.md`
- `memory.md`
- `skills.md`
- `src/`
- `assets/`
- `exports/`
- `runs/`

## Phase 4 - Skill System

- Inventory OpenCLAW path and runtime on MSILaptop.
- Define skill manifest format.
- Add commands for create/edit/test skills.
- Store skill usage in each project `runs/`.

## Phase 5 - Token and Model Operations

- Show local model inventory from MSILaptop.
- Track prompt/output tokens per user/project.
- Keep cost as local/free by default unless Anthony defines a billing policy.
- Surface model health and queue status in the Playground dashboard.

## Phase 6 - Launch Assets

- Render Remotion launch graphic after dependency install approval.
- Use it as `/ai` hero media, social preview, and internal launch clip.

## Immediate Gaps

- OpenCLAW is not currently on PATH on MSILaptop.
- The in-app browser plugin failed to start in this Codex session, so visual dashboard inspection needs a browser fallback or plugin repair.
- Replacing live `/ai` is a public website edit and should be confirmed right before deployment.
