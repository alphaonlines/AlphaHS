#!/usr/bin/env bash
set -u

export DISPLAY="${DISPLAY:-:0}"
export XAUTHORITY="${XAUTHORITY:-$HOME/.Xauthority}"

WALLBOARD_URL="http://127.0.0.1:9999/wallboard.html"
DISPLAY_SCRIPT="$HOME/bin/prefer-jh207-display.sh"
PROFILE_DIR="$HOME/.config/google-chrome-wallboard"

sleep 8

if [ -x "$DISPLAY_SCRIPT" ]; then
  "$DISPLAY_SCRIPT" >/dev/null 2>&1 || true
fi

sleep 2

mkdir -p "$PROFILE_DIR"
pkill -f "$WALLBOARD_URL" >/dev/null 2>&1 || true

exec /usr/bin/google-chrome \
  --user-data-dir="$PROFILE_DIR" \
  --no-first-run \
  --disable-session-crashed-bubble \
  --disable-infobars \
  --check-for-update-interval=31536000 \
  --kiosk \
  "$WALLBOARD_URL"
