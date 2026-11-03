#!/usr/bin/env bash
set -Eeuo pipefail
. /usr/local/lib/cyberdeck/cyberdeck-conf.sh  # deck settings: CYBERDECK_CONTENT, CYBERDECK_USER, CYBERDECK_HOME

export HOME=$CYBERDECK_HOME
export USER=$CYBERDECK_USER
export LOGNAME=$CYBERDECK_USER
export DISPLAY=:98
export XDG_RUNTIME_DIR=/tmp/cyberdeck-embedded-browser-runtime
export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-}"

PROFILE=$CYBERDECK_HOME/.config/cyberdeck-embedded-browser-profile
RUNTIME="$XDG_RUNTIME_DIR"
NOVNC_WEB=/usr/share/novnc
CHROMIUM="$(command -v chromium || command -v chromium-browser)"

mkdir -p "$PROFILE" "$RUNTIME"
chmod 0700 "$PROFILE" "$RUNTIME"

cleanup() {
  set +e
  jobs -pr | xargs -r kill 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

rm -f /tmp/.X98-lock
rm -f /tmp/.X11-unix/X98

Xvfb :98 -screen 0 1600x900x24 -nolisten tcp -noreset &
XVFB_PID=$!

for _ in $(seq 1 50); do
  DISPLAY=:98 xdpyinfo >/dev/null 2>&1 && break
  sleep .1
done
DISPLAY=:98 xdpyinfo >/dev/null 2>&1 || { echo "Xvfb display :98 did not become ready" >&2; exit 1; }

openbox --display :98 >/tmp/cyberdeck-embedded-browser-openbox.log 2>&1 &

browser_loop() {
  while :; do
    "$CHROMIUM" \
      --display=:98 \
      --user-data-dir="$PROFILE" \
      --window-position=0,0 \
      --window-size=1600,900 \
      --start-maximized \
      --no-first-run \
      --no-default-browser-check \
      --disable-session-crashed-bubble \
      --disable-translate \
      --disable-dev-shm-usage \
      --disable-gpu \
      --password-store=basic \
      --force-device-scale-factor=1 \
      https://duckduckgo.com/ \
      >/tmp/cyberdeck-embedded-browser-chromium.log 2>&1 || true
    sleep 1
  done
}
browser_loop &

x11vnc \
  -display :98 \
  -localhost \
  -forever \
  -shared \
  -nopw \
  -rfbport 5902 \
  -noxdamage \
  -repeat \
  -quiet \
  >/tmp/cyberdeck-embedded-browser-x11vnc.log 2>&1 &

for _ in $(seq 1 50); do
  (exec 3<>/dev/tcp/127.0.0.1/5902) >/dev/null 2>&1 && break
  sleep .1
done

exec websockify --web="$NOVNC_WEB" 127.0.0.1:6082 127.0.0.1:5902
