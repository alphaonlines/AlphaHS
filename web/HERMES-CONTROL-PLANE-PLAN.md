# Hermes Control Plane MVP Plan

> **For Hermes:** Use subagent-driven-development skill to implement this plan task-by-task.

**Goal:** Make `https://wolf.discount/admin/hermes` the public rendezvous/control plane for AlphaHS/WOLF Hermes agents, starting with outbound HTTPS enrollment and task relay before WireGuard automation.

**Architecture:** AlphaHS hosts the admin dashboard and SQLite source of truth. Remote machines install a roster client that calls outbound to `/admin/api/hermes/...`, registers with a one-time pairing code, heartbeats, polls for tasks, and reports results. WireGuard starts as readiness/status reporting, then moves to admin-approved provisioning.

**Tech Stack:** Node/Express, better-sqlite3, PM2 `wolf-admin`, static admin UI in `index.html`, Python roster client, systemd user service, later WireGuard/wg-quick.

---

## Milestone 1 — Outbound enrollment and roster

- Admin generates a short-lived pairing code from `/admin/hermes`.
- Pairing code is stored hashed and returned only once.
- Remote Linux machine runs the generated command.
- Client enrolls with outbound HTTPS and stores only its assigned agent token locally at `~/.hermes/roster-client/config.json` mode `0600`.
- Dashboard shows status, last seen, last poll, local IP summary, server-observed IP, Hermes version, capabilities, and WireGuard readiness.

Verification:

```bash
node --check /home/alphahs/web/server.js
node --check /home/alphahs/web/hermes-dashboard.js
python3 -m py_compile /home/alphahs/web/public/hermes/hermes_roster_client.py
curl -k -i -sS https://wolf.discount/admin/api/admin/hermes/agents | sed -n '1,12p' # expect 401 unauthenticated
curl -k -sS https://wolf.discount/admin/api/hermes/bootstrap/install.sh | sed -n '1,40p'
```

## Milestone 2 — Durable task relay

- Admin queues tasks to a selected agent.
- Relay clients poll using bearer token auth.
- Claimed tasks transition through `queued -> claimed -> running -> completed|failed|cancelled`.
- Dashboard shows recent results and can cancel queued/claimed/running tasks.
- Client runs Hermes in non-interactive quiet mode and posts bounded output back.

Verification:

- Pair a test agent.
- Send the `Inventory` template.
- Confirm task transitions to completed and output appears in the dashboard.

## Milestone 3 — WireGuard readiness

- Client reports whether `wg`/`wg-quick` exist and which interfaces are active.
- Client never sends private keys.
- Dashboard displays VPN readiness for each agent.
- Next build step: add admin-approved WireGuard peer allocation and config delivery.

## Milestone 4 — WireGuard provisioning, later

- Agent generates private key locally.
- Server receives only public key.
- Admin approves VPN.
- Server assigns `10.44.0.x` address and updates hub peer config.
- Client pulls its own config and starts tunnel.
- If work network blocks WireGuard, agent remains in HTTPS relay mode.

## Security constraints

- Admin APIs stay behind Google session + `requireSuperUser`.
- Agent APIs use pairing code or bearer token only, not Google session auth.
- Browser JSON must not include token hashes, raw tokens after the pairing response, private keys, OAuth secrets, API keys, cookies, or `.env` contents.
- Do not add arbitrary shell execution as an MVP feature.
- WireGuard private keys must remain on the machine that owns them.

## v0.5.3.1953 remote-join streamlining

- The protected Hermes admin panel now shows both a one-time pairing command and a no-auth request-access command.
- Public remote-agent connect page: `https://wolf.discount/admin/hermes/connect`.
- Remote nodes can run `install.sh --request-access --name <agent>` to create a pending join request without Google auth.
- Admins approve/deny pending join requests from `/admin/hermes`; approval creates the relay agent from an agent-generated token hash, so the plaintext relay token remains only on the remote node.
- After approval, the client saves its config, heartbeats, polls tasks, executes them through `hermes chat -Q -q`, and posts redacted results.
