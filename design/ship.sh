#!/bin/sh
# Build, validate, stage and activate a case-ui release, then run the render and motion checks.
#
#   ./ship.sh <bundle-name> <version> "<title>" [file ...]
#   ./ship.sh cyberdeck-polish7 1.0.9 "Cyberdeck polish: ..." cyberdeck-ds.css cyberdeck-icons.js
#
# Files default to cyberdeck-ds.css. The release settings come from the previous
# bundle of the same name. Set NO_CHECK=1 to skip the checks.
set -e
cd "$(dirname "$0")"
NAME=$1 VERSION=$2 TITLE=$3
[ -n "$NAME" ] && [ -n "$VERSION" ] && [ -n "$TITLE" ] || { sed -n 4,5p "$0"; exit 2; }
shift 3
[ $# -gt 0 ] || set -- cyberdeck-ds.css

PREV=$(ls -td /home/user/rf-bundles/"$NAME"-*/ 2>/dev/null | head -1)
[ -n "$PREV" ] || { echo "no previous $NAME bundle to copy settings from"; exit 1; }
case " $* " in *cyberdeck-icons.js*) node --check cyberdeck-icons.js ;; esac

TS=$(date -u +%Y%m%dT%H%M%SZ)
B=/home/user/rf-bundles/$NAME-$TS
P=$B/payload
mkdir -p $P/var/www/html/assets/case-ui
cp "$@" $P/var/www/html/assets/case-ui/
python3 build-ui-css.py . $P/var/www/html/assets/case-ui/cyberdeck-ui.css >/dev/null
python3 stamp-versions.py $P | tail -1
python3 - "$B" "$PREV" "$VERSION" "$TITLE" <<'EOF'
import json, sys
b, prev, version, title = sys.argv[1:]
rel = json.load(open(prev + '/cyberdeck-release.json'))
rel.update(version=version, title=title)
json.dump(rel, open(b + '/cyberdeck-release.json', 'w'), indent=2)
EOF
(cd $B && find payload -type f -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS && zip -qr $B.zip cyberdeck-release.json payload SHA256SUMS)

sudo cyberdeck-release validate $B.zip | grep -q '"ok": true' || { echo "validate failed"; sudo cyberdeck-release validate $B.zip; exit 1; }
S=$(sudo cyberdeck-release stage $B.zip | python3 -c 'import json,sys; print(json.load(sys.stdin)["stage_id"])')
sudo cyberdeck-release activate "$S" | grep -q '"activated"' || { echo "activate failed for $S"; exit 1; }
echo "activated $S"

[ -n "$NO_CHECK" ] || { python3 render-check.py; python3 motion-check.py; }
