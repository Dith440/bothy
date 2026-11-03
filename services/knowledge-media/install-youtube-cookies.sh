#!/usr/bin/env bash
set -euo pipefail
. /usr/local/lib/cyberdeck/cyberdeck-conf.sh  # deck settings: CYBERDECK_CONTENT, CYBERDECK_USER, CYBERDECK_HOME

SOURCE="${1:-$CYBERDECK_HOME/youtube-cookies.txt}"
SERVICE_ENV="${CYBERDECK_KNOWLEDGE_MEDIA_ENV:-/etc/default/cyberdeck-knowledge-media}"

fail(){ echo "COOKIE INSTALL FAILED: $*" >&2; exit 1; }
[[ -f "$SOURCE" ]] || fail "Cookie file not found: $SOURCE"
[[ -f "$SERVICE_ENV" ]] || fail "Media service configuration not found: $SERVICE_ENV"
PORT="$(awk -F= '$1=="KNOWLEDGE_MEDIA_PORT"{gsub(/[[:space:]]/,"",$2);print $2}' "$SERVICE_ENV" | tail -1)"
PORT="${PORT:-8097}"
[[ "$PORT" =~ ^[0-9]+$ ]] || fail "Invalid media service port: $PORT"

python3 - "$SOURCE" "$PORT" <<'PY'
import json,sys,urllib.error,urllib.request
source=sys.argv[1];port=int(sys.argv[2])
with open(source,'rb') as handle:
    body=handle.read()
request=urllib.request.Request(
    'http://127.0.0.1:%d/api/youtube/auth/cookies' % port,
    data=body,
    method='PUT',
    headers={
        'Content-Type':'text/plain; charset=utf-8',
        'X-Knowledge-Media-Client':'1.4.0',
    },
)
try:
    with urllib.request.urlopen(request,timeout=30) as response:
        payload=json.load(response)
except urllib.error.HTTPError as exc:
    try:
        payload=json.load(exc)
    except Exception:
        payload={}
    raise SystemExit(payload.get('error') or 'HTTP %s' % exc.code)
except OSError as exc:
    raise SystemExit('Could not reach the media service: %s' % exc)
status=payload.get('cookies') or {}
if not status.get('valid'):
    raise SystemExit(status.get('error') or 'The service did not accept the cookie file')
print('YouTube session installed locally: %s cookies' % int(status.get('cookieCount') or 0))
print('Stored in the Knowledge media auth folder with mode 0600.')
PY
