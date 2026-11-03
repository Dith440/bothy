#!/usr/bin/env bash
set -euo pipefail

SERVICE_ENV="${CYBERDECK_KNOWLEDGE_MEDIA_ENV:-/etc/default/cyberdeck-knowledge-media}"
fail(){ echo "COOKIE REMOVAL FAILED: $*" >&2; exit 1; }
[[ -f "$SERVICE_ENV" ]] || fail "Media service configuration not found: $SERVICE_ENV"
PORT="$(awk -F= '$1=="KNOWLEDGE_MEDIA_PORT"{gsub(/[[:space:]]/,"",$2);print $2}' "$SERVICE_ENV" | tail -1)"
PORT="${PORT:-8097}"
[[ "$PORT" =~ ^[0-9]+$ ]] || fail "Invalid media service port: $PORT"

python3 - "$PORT" <<'PY'
import json,sys,urllib.error,urllib.request
port=int(sys.argv[1])
request=urllib.request.Request(
    'http://127.0.0.1:%d/api/youtube/auth/cookies' % port,
    method='DELETE',
    headers={'X-Knowledge-Media-Client':'1.4.0'},
)
try:
    with urllib.request.urlopen(request,timeout=15) as response:
        payload=json.load(response)
except urllib.error.HTTPError as exc:
    try:
        payload=json.load(exc)
    except Exception:
        payload={}
    raise SystemExit(payload.get('error') or 'HTTP %s' % exc.code)
except OSError as exc:
    raise SystemExit('Could not reach the media service: %s' % exc)
print('YouTube session removed from the Cyberdeck.')
PY
