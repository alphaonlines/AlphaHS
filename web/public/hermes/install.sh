#!/usr/bin/env bash
set -euo pipefail
SERVER_URL="https://wolf.discount/admin"
PAIR_CODE=""
DISPLAY_NAME=""
REQUEST_ACCESS="0"
REQUEST_TIMEOUT="1800"
SKIP_HERMES_INSTALL="0"
NO_SERVICE="0"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --server) SERVER_URL="${2:-}"; shift 2 ;;
    --pair-code) PAIR_CODE="${2:-}"; shift 2 ;;
    --name|--display-name) DISPLAY_NAME="${2:-}"; shift 2 ;;
    --request-access|--request) REQUEST_ACCESS="1"; shift ;;
    --request-timeout) REQUEST_TIMEOUT="${2:-1800}"; shift 2 ;;
    --skip-hermes-install) SKIP_HERMES_INSTALL="1"; shift ;;
    --no-service) NO_SERVICE="1"; shift ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done
if [[ -z "$PAIR_CODE" && "$REQUEST_ACCESS" != "1" ]]; then
  echo "Usage: install.sh --server https://wolf.discount/admin (--pair-code <PAIR_CODE> | --request-access) [--name AGENT_NAME]" >&2
  exit 2
fi
SERVER_URL="${SERVER_URL%/}"
case "$SERVER_URL" in
  https://*|http://127.0.0.1*|http://localhost*) ;;
  http://*)
    if [[ "${WOLF_HERMES_ALLOW_INSECURE_HTTP:-0}" != "1" ]]; then
      echo "Refusing non-HTTPS server URL. Set WOLF_HERMES_ALLOW_INSECURE_HTTP=1 only for trusted local development." >&2
      exit 2
    fi
    ;;
  *) echo "Server URL must start with https://" >&2; exit 2 ;;
esac
if ! command -v python3 >/dev/null 2>&1; then echo "python3 is required." >&2; exit 1; fi
find_hermes() {
  if command -v hermes >/dev/null 2>&1; then command -v hermes; return 0; fi
  if [[ -x "$HOME/.local/bin/hermes" ]]; then echo "$HOME/.local/bin/hermes"; return 0; fi
  if [[ -x "$HOME/.hermes/hermes-agent/venv/bin/hermes" ]]; then echo "$HOME/.hermes/hermes-agent/venv/bin/hermes"; return 0; fi
  return 1
}
if ! HERMES_BIN="$(find_hermes)"; then
  if [[ "$SKIP_HERMES_INSTALL" == "1" ]]; then
    echo "Hermes CLI was not found. Install Hermes first or rerun without --skip-hermes-install." >&2
    exit 1
  fi
  if ! command -v curl >/dev/null 2>&1; then
    echo "curl is required to install Hermes automatically." >&2
    exit 1
  fi
  echo "Hermes CLI not found; installing Hermes for this user..."
  curl -fsSL https://raw.githubusercontent.com/NousResearch/hermes-agent/main/scripts/install.sh | bash
  HERMES_BIN="$(find_hermes || true)"
  if [[ -z "$HERMES_BIN" ]]; then echo "Hermes install finished but hermes binary was not found." >&2; exit 1; fi
fi
BASE="$HOME/.hermes/roster-client"
mkdir -p "$BASE" "$HOME/.hermes/logs"
chmod 700 "$BASE"
CLIENT_URL="${SERVER_URL%/}/api/hermes/bootstrap/hermes_roster_client.py"
python3 - <<PY
import urllib.request
url = ${CLIENT_URL@Q}
out = ${BASE@Q} + '/hermes_roster_client.py'
with urllib.request.urlopen(url, timeout=30) as r:
    data = r.read()
open(out, 'wb').write(data)
PY
chmod 700 "$BASE/hermes_roster_client.py"
if [[ "$REQUEST_ACCESS" == "1" ]]; then
  REQUEST_ARGS=(request --server "$SERVER_URL" --wait --timeout "$REQUEST_TIMEOUT")
  if [[ -n "$DISPLAY_NAME" ]]; then REQUEST_ARGS+=(--name "$DISPLAY_NAME"); fi
  python3 "$BASE/hermes_roster_client.py" "${REQUEST_ARGS[@]}"
else
  PAIR_ARGS=(pair --server "$SERVER_URL" --pair-code "$PAIR_CODE")
  if [[ -n "$DISPLAY_NAME" ]]; then PAIR_ARGS+=(--name "$DISPLAY_NAME"); fi
  python3 "$BASE/hermes_roster_client.py" "${PAIR_ARGS[@]}"
fi
if [[ "$NO_SERVICE" != "1" ]] && command -v systemctl >/dev/null 2>&1; then
  mkdir -p "$HOME/.config/systemd/user"
  cat > "$HOME/.config/systemd/user/hermes-roster-client.service" <<SERVICE
[Unit]
Description=Hermes roster client
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
Environment=PATH=$HOME/.local/bin:$HOME/.hermes/hermes-agent/venv/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=$(command -v python3) $BASE/hermes_roster_client.py run
Restart=always
RestartSec=10

[Install]
WantedBy=default.target
SERVICE
  systemctl --user daemon-reload || true
  systemctl --user enable --now hermes-roster-client.service || echo "Could not start systemd user service; run: python3 $BASE/hermes_roster_client.py run"
else
  echo "Service install skipped. Run manually with: python3 $BASE/hermes_roster_client.py run"
fi
if [[ "$REQUEST_ACCESS" == "1" ]]; then
  echo "Hermes roster client installed from an approved join request."
else
  echo "Hermes roster client installed. Pairing code was used and is not stored."
fi
echo "Status: python3 $BASE/hermes_roster_client.py status"
