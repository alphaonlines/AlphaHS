# System Inventory Snapshot

Captured: 2026-01-21T15:06:14-05:00

## Overview
- Host serves `wolf.discounts` through nginx reverse proxy.
- Primary local IP referenced in configs: `192.168.4.129`.
- Key services:
  - `wolf-api` (Node/Express) on `:5056`
  - `alphapulse-pos` (Node/Express) on `:5055`
  - Owner dashboard static UI under `/srv/www/wolf/owner`

## nginx routing (from `AGENTS.md`)
- `/` -> `/srv/www/wolf.discount` (SSL only)
- `/owner/*` -> `/srv/www/wolf/owner/`
- `/agents/*` -> `/srv/www/wolf/agents/` (basic auth)
- `/showcase/*` -> `/srv/www/upcoming-showcase/`
- `/tf11/*` -> `/srv/www/tf11/`
- `/160th/*` -> redirect to `/tf11/`
- `/assets/*` -> `/srv/www/wolf.discount/assets/`
- `/api/*` -> `127.0.0.1:5055` (alphapulse-pos)
- `/api/server/*` -> `127.0.0.1:5056` (wolf-api)
- `/health` -> `127.0.0.1:5055`

## Listening ports (non-sudo `ss -ltn`)
```
State  Recv-Q Send-Q Local Address:Port  Peer Address:Port
LISTEN 0      0            0.0.0.0:5901       0.0.0.0:*
LISTEN 0      0          127.0.0.1:61209      0.0.0.0:*
LISTEN 0      0            0.0.0.0:5056       0.0.0.0:*
LISTEN 0      0          127.0.0.1:631        0.0.0.0:*
LISTEN 0      0            0.0.0.0:22         0.0.0.0:*
LISTEN 0      0            0.0.0.0:80         0.0.0.0:*
LISTEN 0      0            0.0.0.0:443        0.0.0.0:*
LISTEN 0      0          127.0.0.1:5432       0.0.0.0:*
LISTEN 0      0                  *:5901             *:*
LISTEN 0      0                  *:5055             *:*
LISTEN 0      0              [::1]:631              *:*
LISTEN 0      0                  *:22               *:*
LISTEN 0      0                  *:80               *:*
LISTEN 0      0                  *:3389             *:*
LISTEN 0      0              [::1]:5432             *:*
```

## Directory sizes (home)
```
12K	/home/alphahs/.vnc
956K	/home/alphahs/tf11/assets
19M	/home/alphahs/tf11/media
4.0K	/home/alphahs/tf11/docs
20M	/home/alphahs/tf11
4.0K	/home/alphahs/.gnupg/private-keys-v1.d
8.0K	/home/alphahs/.gnupg
32K	/home/alphahs/160th/assets
4.0K	/home/alphahs/160th/docs
64K	/home/alphahs/160th
64M	/home/alphahs/Downloads
11M	/home/alphahs/web/node_modules
12M	/home/alphahs/web
1.3M	/home/alphahs/.nvm/.git
60K	/home/alphahs/.nvm/alias
1.7M	/home/alphahs/.nvm/test
1.3G	/home/alphahs/.nvm/versions
30M	/home/alphahs/.nvm/.cache
264K	/home/alphahs/.nvm/.github
1.3G	/home/alphahs/.nvm
1.1M	/home/alphahs/upcoming-posts-showcase/dist
152K	/home/alphahs/upcoming-posts-showcase/pos-dashboard-backend
436K	/home/alphahs/upcoming-posts-showcase/functions
9.1M	/home/alphahs/upcoming-posts-showcase/incoming
1.6M	/home/alphahs/upcoming-posts-showcase/.git
335M	/home/alphahs/upcoming-posts-showcase/node_modules
44K	/home/alphahs/upcoming-posts-showcase/services
112K	/home/alphahs/upcoming-posts-showcase/components
348M	/home/alphahs/upcoming-posts-showcase
120K	/home/alphahs/AlphaHS/.git
124K	/home/alphahs/AlphaHS
72K	/home/alphahs/.pki/nssdb
76K	/home/alphahs/.pki
5.6M	/home/alphahs/.gemini/tmp
5.6M	/home/alphahs/.gemini
4.8G	/home/alphahs/.ollama/models
4.8G	/home/alphahs/.ollama
12K	/home/alphahs/usb_setup
12K	/home/alphahs/.dbus/session-bus
16K	/home/alphahs/.dbus
816K	/home/alphahs/.npm/_logs
32K	/home/alphahs/.npm/_prebuilds
1.4G	/home/alphahs/.npm/_cacache
1.4G	/home/alphahs/.npm
8.0K	/home/alphahs/Desktop
94M	/home/alphahs/.bun/install
94M	/home/alphahs/.bun
8.0K	/home/alphahs/.codex/rules
912K	/home/alphahs/.codex/log
7.4M	/home/alphahs/.codex/sessions
120K	/home/alphahs/.codex/skills
40K	/home/alphahs/.codex/tmp
8.7M	/home/alphahs/.codex
8.1M	/home/alphahs/.config/chromium
44K	/home/alphahs/.config/pulse
20K	/home/alphahs/.config/Thunar
5.8M	/home/alphahs/.config/opencode
8.0K	/home/alphahs/.config/dconf
1.9M	/home/alphahs/.config/libreoffice
919M	/home/alphahs/.config/google-chrome
12K	/home/alphahs/.config/Mousepad
16K	/home/alphahs/.config/systemd
4.0K	/home/alphahs/.config/gtk-3.0
144K	/home/alphahs/.config/xfce4
48K	/home/alphahs/.config/tigervnc
935M	/home/alphahs/.config
44K	/home/alphahs/alphapulse-rollback-20251215-035407/srv
48K	/home/alphahs/alphapulse-rollback-20251215-035407
8.0K	/home/alphahs/.mozilla/firefox-esr
4.0K	/home/alphahs/.mozilla/extensions
140M	/home/alphahs/.mozilla/firefox
140M	/home/alphahs/.mozilla
4.0K	/home/alphahs/Documents
4.0K	/home/alphahs/Music
1.2M	/home/alphahs/Pictures/new years posts
1.2M	/home/alphahs/Pictures
4.0K	/home/alphahs/.gvfs
139M	/home/alphahs/.opencode/bin
172K	/home/alphahs/.opencode/node_modules
139M	/home/alphahs/.opencode
96M	/home/alphahs/.local/share
32K	/home/alphahs/.local/state
96M	/home/alphahs/.local
240K	/home/alphahs/Agent/.git
252K	/home/alphahs/Agent
4.0K	/home/alphahs/Videos
4.0K	/home/alphahs/Templates
4.0K	/home/alphahs/thinclient_drives
4.0K	/home/alphahs/.cache/keyring-R9LYI3
1.3M	/home/alphahs/.cache/radv_builtin_shaders
3.7M	/home/alphahs/.cache/opencode
360K	/home/alphahs/.cache/fontconfig
8.0K	/home/alphahs/.cache/dconf
164K	/home/alphahs/.cache/thumbnails
4.0M	/home/alphahs/.cache/speech-dispatcher
127M	/home/alphahs/.cache/google-chrome
1.3G	/home/alphahs/.cache/mozilla
12K	/home/alphahs/.cache/sessions
2.7M	/home/alphahs/.cache/bun
25M	/home/alphahs/.cache/.bun
4.0K	/home/alphahs/.cache/keyring-AI7LI3
2.0M	/home/alphahs/.cache/mesa_shader_cache_db
4.0K	/home/alphahs/.cache/gvfsd
4.0K	/home/alphahs/.cache/at-spi
4.0K	/home/alphahs/.cache/doc
4.0K	/home/alphahs/.cache/mesa_shader_cache
28K	/home/alphahs/.cache/xfce4
1.4M	/home/alphahs/.cache/gstreamer-1.0
2.0M	/home/alphahs/.cache/vscode-ripgrep
41M	/home/alphahs/.cache/pip
67M	/home/alphahs/.cache/node-gyp
1.5G	/home/alphahs/.cache
34M	/home/alphahs/local/bin
3.4G	/home/alphahs/local/lib
3.4G	/home/alphahs/local
12K	/home/alphahs/.cloudflared
4.0K	/home/alphahs/Public
24K	/home/alphahs/.ssh
12K	/home/alphahs/wolf-ssh/keys
20K	/home/alphahs/wolf-ssh/scripts
16K	/home/alphahs/wolf-ssh/tools
36K	/home/alphahs/wolf-ssh/docs
8.0K	/home/alphahs/wolf-ssh/config
100K	/home/alphahs/wolf-ssh
8.0K	/home/alphahs/.pm2/pids
64K	/home/alphahs/.pm2/logs
4.0K	/home/alphahs/.pm2/modules
376K	/home/alphahs/.pm2
944K	/home/alphahs/AlphaPulsefdowner/dist
24K	/home/alphahs/AlphaPulsefdowner/functions
204K	/home/alphahs/AlphaPulsefdowner/.git
335M	/home/alphahs/AlphaPulsefdowner/node_modules
16K	/home/alphahs/AlphaPulsefdowner/services
32K	/home/alphahs/AlphaPulsefdowner/components
336M	/home/alphahs/AlphaPulsefdowner
15G	/home/alphahs
```

## Directory sizes (system)
```
576M	/srv/alphapulse/app
576M	/srv/alphapulse
13M	/srv/wolf-dashboard/node_modules
13M	/srv/wolf-dashboard
4.2M	/srv/wolf-api/node_modules
4.2M	/srv/wolf-api
20M	/srv/www/tf11
64K	/srv/www/160th
2.8M	/srv/www/upcoming-showcase
292K	/srv/www/wolf.discount
18M	/srv/www/wolf
41M	/srv/www
36K	/srv/docker/stacks
16K	/srv/docker/appdata
4.0K	/srv/docker/backups
60K	/srv/docker
4.0K	/srv/caddy
633M	/srv
1.1M	/var/log/nginx
2.7G	/var/log
4.0K	/etc/nginx/modules-enabled
12K	/etc/nginx/conf.d
12K	/etc/nginx/snippets
32K	/etc/nginx/sites-available
4.0K	/etc/nginx/modules-available
4.0K	/etc/nginx/sites-enabled
120K	/etc/nginx
```

Notes:
- `du` on `/var/log` reported permission errors for some subdirs (needs `sudo` to fully enumerate).
- To capture process names for ports, use `sudo ss -ltnup`.
