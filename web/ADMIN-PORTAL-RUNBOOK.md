# WOLF Admin Portal Runbook

## Purpose
`wolf.discount/admin` is the private owner control center for:
- server health and specs
- project health checks
- request/route bottleneck tracking
- Docker container visibility
- browser page-performance telemetry

## Live Runtime
- App path: `/home/alphahs/web`
- Local port: `9999`
- Live URL: `https://wolf.discount/admin`
- PM2 process: `wolf-admin`

## Key Data Sources
- `performance_snapshots`: system and app metrics every 5 seconds
- `request_metrics`: request count, error count, slow-request count, and response-time rollups
- `performance_events`: warnings, errors, and slow-request log
- `container_snapshots`: Docker CPU, memory, network, and PID snapshots
- `client_performance`: browser navigation timing and web-vitals beacons

## Owner-Visible Dashboard Areas
- request volume and response time
- event-loop lag and process memory
- page load and LCP trend
- container CPU and memory trend
- slowest routes
- page experience table
- running containers table
- recent event log

## PM2 Commands
- Use production PM2 home explicitly: `PM2_HOME=/home/alphahs/.pm2`.
- Start: `PM2_HOME=/home/alphahs/.pm2 pm2 start /home/alphahs/web/server.js --name wolf-admin`
- Restart: `PM2_HOME=/home/alphahs/.pm2 pm2 restart wolf-admin`
- Describe: `PM2_HOME=/home/alphahs/.pm2 pm2 describe wolf-admin`
- Logs: `PM2_HOME=/home/alphahs/.pm2 pm2 logs wolf-admin --lines 100`

## Validation Commands
- Syntax + smoke tests: `cd /home/alphahs/web && npm test`
- Server syntax only: `cd /home/alphahs/web && node --check server.js`
- Local live route check: `curl -skS -H 'Host: wolf.discount' https://127.0.0.1/admin -o /tmp/admin.html -w '%{http_code} %{time_total}\n'`
- Health check: `curl -skS -H 'Host: wolf.discount' https://127.0.0.1/health`
- After next approved restart, `/admin/health` should also return the same health payload.

## Docker Commands
- Validate compose: `docker compose -f /home/alphahs/web/docker-compose.yml config`
- Build image: `docker compose -f /home/alphahs/web/docker-compose.yml build wolf-admin`
- Run containerized app: `docker compose -f /home/alphahs/web/docker-compose.yml up -d`

## Nginx Routing
- Config: `/etc/nginx/sites-available/wolf.discount`
- Routes:
  - `/admin`
  - `/admin/`
  - `/admin/socket.io`

After nginx changes:
- `sudo nginx -t`
- `sudo systemctl reload nginx`

## Notes
- The live service currently runs under PM2.
- Docker is verified and ready, but production cutover to Docker is still a deliberate next step.
- Browser page-performance rows appear after an approved owner actually loads `/admin`.
