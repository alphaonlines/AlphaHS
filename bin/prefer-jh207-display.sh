#!/usr/bin/env bash
set -u

export DISPLAY="${DISPLAY:-:0}"
export XAUTHORITY="${XAUTHORITY:-$HOME/.Xauthority}"

sleep 2

mapfile -t connected_outputs < <(xrandr --query | awk '/ connected/{print $1}')

if [ "${#connected_outputs[@]}" -eq 0 ]; then
  exit 0
fi

pick_primary_output() {
  local output

  for output in HDMI-2 HDMI-2-0 HDMI-A-2; do
    if printf '%s\n' "${connected_outputs[@]}" | grep -qx "$output"; then
      printf '%s\n' "$output"
      return 0
    fi
  done

  local hdmi_outputs=()
  for output in "${connected_outputs[@]}"; do
    if [[ "$output" == HDMI* ]]; then
      hdmi_outputs+=("$output")
    fi
  done

  if [ "${#hdmi_outputs[@]}" -ge 2 ]; then
    printf '%s\n' "${hdmi_outputs[1]}"
    return 0
  fi

  printf '%s\n' "${connected_outputs[0]}"
}

primary_output="$(pick_primary_output)"
xrandr --output "$primary_output" --primary --auto

last_positioned="$primary_output"
for output in "${connected_outputs[@]}"; do
  if [ "$output" = "$primary_output" ]; then
    continue
  fi

  xrandr --output "$output" --auto --right-of "$last_positioned"
  last_positioned="$output"
done

while read -r output state; do
  if [ "$state" = "disconnected" ]; then
    xrandr --output "$output" --off
  fi
done < <(xrandr --query | awk '/ connected| disconnected/{print $1, $2}')
