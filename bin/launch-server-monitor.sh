#!/usr/bin/env bash
set -u

export DISPLAY="${DISPLAY:-:0}"
export XAUTHORITY="${XAUTHORITY:-$HOME/.Xauthority}"

DISPLAY_SCRIPT="$HOME/bin/prefer-jh207-display.sh"
APP_SCRIPT="$HOME/bin/server-monitor-kiosk.py"

sleep 8

if [ -x "$DISPLAY_SCRIPT" ]; then
  "$DISPLAY_SCRIPT" >/dev/null 2>&1 || true
fi

sleep 2

pkill -f google-chrome >/dev/null 2>&1 || true

if pgrep -f "$APP_SCRIPT" >/dev/null 2>&1; then
  exit 0
fi

exec /usr/bin/python3 "$APP_SCRIPT"
