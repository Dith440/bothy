#!/usr/bin/env bash
# CYBERDECK_RELEASE2A_LOOPBACK_V1
set -euo pipefail
. /usr/local/lib/cyberdeck/cyberdeck-conf.sh  # deck settings: CYBERDECK_CONTENT, CYBERDECK_USER, CYBERDECK_HOME

KIWIX_ROOT="$CYBERDECK_CONTENT/kiwix"
PORT="8080"
ADDRESS="127.0.0.1"
URL_ROOT="/kiwix-native"
KIWIX_SERVE="$(command -v kiwix-serve || true)"

if [[ -z "$KIWIX_SERVE" ]]; then
  echo "kiwix-serve not found. Install kiwix-tools before starting this service." >&2
  exit 1
fi

mapfile -d '' ZIMS < <(find "$KIWIX_ROOT" -type f -iname '*.zim' -print0 | sort -z)
if (( ${#ZIMS[@]} == 0 )); then
  echo "No ZIM files found under $KIWIX_ROOT" >&2
  exit 1
fi

HELP="$($KIWIX_SERVE --help 2>&1 || true)"
if ! grep -q -- '--address' <<<"$HELP"; then
  echo "This kiwix-serve build does not advertise --address; refusing an unintended LAN listener." >&2
  exit 1
fi
if ! grep -q -- '--urlRootLocation' <<<"$HELP"; then
  echo "This kiwix-serve build does not advertise --urlRootLocation; refusing a broken reverse-proxy deployment." >&2
  exit 1
fi

printf 'Starting Kiwix on %s:%s at %s with %d ZIM file(s)\n' "$ADDRESS" "$PORT" "$URL_ROOT" "${#ZIMS[@]}"
exec "$KIWIX_SERVE" \
  --address="$ADDRESS" \
  --port="$PORT" \
  --urlRootLocation="$URL_ROOT" \
  "${ZIMS[@]}"
