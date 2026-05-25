# WOLF Admin Portal Rollout

## Goal
Build `wolf.discount/admin` into a private super-admin control center for WOLF projects, server health, project status, and bottleneck tracking.

## V1 Finish Scope
- Pulse: live server/app/project health with request, event, and performance signals.
- Command: owner ops overview for tasks, approvals, systems, and production guardrails.
- Projects: health cards plus safe owner deep links into owned WOLF surfaces.
- Errors: top failing routes/endpoints and recent warning/error drilldowns.
- Hermes: in-shell summary plus deep link to the existing `/admin/hermes` control plane.
- Settings: access/module/version/admin status without exposing secrets.
- Audit/safety: sensitive actions recorded and restart/deploy controls gated until Anthony explicitly approves live side effects.
- Mobile: usable from Anthony's phone without broken navigation or unreadable cards.

## Post-V1 / Explicit-Approval Items
- PM2-to-Docker production cutover.
- Real Hermes/Team Hub task dispatch from the Command task box.
- Heavy Office/3D runtime embedding on Alpha HS.
- Full Omi live-data dependency beyond setup/status and safe import queue.

## Phase 1: Owner Admin Portal
- [x] Serve the admin app from `/admin`.
- [x] Keep Google Workspace + owner approval access flow in place.
- [x] Add owner-only admin overview API.
- [x] Add performance history API for time-series graphing.
- [x] Add project registry + health probing.
- [x] Add request timing aggregation for route bottleneck visibility.
- [x] Add running event log for warnings, errors, and slow requests.
- [x] Add frontend admin shell with:
  - request volume graph
  - response time graph
  - event-loop lag graph
  - process memory graph
  - project health cards
  - slow-route table
  - activity/event log

## Phase 2: Super User Project Control
- [ ] Define a shared super-admin identity model across projects.
- [ ] Add project registry config that can be edited without code changes.
- [ ] Add one-click deep links into project dashboards.
- [ ] Add signed handoff / impersonation flow for dashboards that support shared auth.
- [ ] Add audit trail for super-user entry and impersonation actions.

## Phase 3: Performance & Bottleneck Analysis
- [x] Add per-project response-time checks beyond health endpoints.
- [x] Add container CPU/memory charts when services run in Docker.
- [ ] Add top-error endpoints view.
- [ ] Add daily/weekly retention windows for request metrics.
- [ ] Add export/download for logs and metrics.
- [x] Add page-level frontend performance beacons for apps that opt in.
- [x] Add a running performance event log with time-series charts for requests, app lag, and browser load timing.

## Phase 4: Dockerization
- [x] Keep a Dockerfile for the admin app.
- [x] Add `docker-compose.yml` for single-node local deployment.
- [x] Add `.dockerignore` to shrink build context.
- [x] Add nginx reverse-proxy example for `/admin`.
- [x] Move runtime secrets to env file / secret store.
- [ ] Run the admin portal behind Docker in production.

## Phase 5: Scale Readiness
- [ ] Move long-running ingest/parser work into background jobs.
- [ ] Add Postgres/DB monitoring from the admin portal.
- [ ] Add Redis/queue option for multi-node growth.
- [ ] Add Swarm-ready service map for splitting apps across multiple PCs.
- [ ] Add alerting thresholds and notifications.

## Immediate Next Build Steps
1. Stabilize the in-progress admin shell: version alignment, safe escaping, route-prefix sanity, and mobile polish.
2. Add top-error endpoint analytics and recent failing-route drilldowns.
3. Expand project registry to include safe deep-link destinations for each owned app.
4. Add audit trail and keep restart/deploy controls gated behind explicit owner approval.
5. Add longer retention and export support for logs, request metrics, and client beacons after V1 acceptance.
