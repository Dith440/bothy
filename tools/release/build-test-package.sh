#!/usr/bin/env bash
# Builds a test package for a real device: the same layout as a release (bothy-VERSION/ in a .tar.gz, see
# .github/workflows/release.yml), but from the working tree as it is, uncommitted changes included, and
# optionally with knowledge packs (guides, protocols) to put on the device. No ZIM files or maps go in.
#
#   tools/release/build-test-package.sh OUT_DIR [PACKS_DIR]
#
# PACKS_DIR holds pack folders (each with a pack.json), such as /data/knowledge/packs copied off a device or
# the simulator. Packs that aren't freely licensed may go into a test package for your own device, never into
# a release. On the device:
#
#   tar -xzf bothy-VERSION-test.tar.gz && cd bothy-VERSION
#   sudo ./install-test.sh          (or sudo ./install.sh without the packs)
set -euo pipefail
out="${1:?usage: build-test-package.sh OUT_DIR [PACKS_DIR]}"
packs="${2:-}"
repo="$(cd "$(dirname "$0")/../.." && pwd)"
version="$(tr -d '[:space:]' < "$repo/VERSION")"
name="bothy-$version"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

mkdir -p "$work/$name" "$out"
(cd "$repo" && git ls-files -z --cached --others --exclude-standard | tar --null --ignore-failed-read -cf - -T - 2> /dev/null) \
  | tar -xf - -C "$work/$name"

if [ -n "$packs" ]; then
  mkdir -p "$work/$name/test-content/knowledge/packs"
  count=0
  for pack in "$packs"/*/; do
    [ -f "$pack/pack.json" ] || continue
    cp -R "$pack" "$work/$name/test-content/knowledge/packs/"
    count=$((count + 1))
  done
  echo "packs: $count"
fi

cat > "$work/$name/install-test.sh" <<'SH'
#!/bin/sh
# Test package: puts the bundled knowledge packs on the device (packs already there are kept), then runs the
# normal installer with the same options:  sudo ./install-test.sh [install.sh options]
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ "$(id -u)" -ne 0 ]; then
  echo "Run it with sudo: sudo ./install-test.sh" >&2
  exit 1
fi
content=/data
user=${SUDO_USER:-}
prev=
for arg in "$@"; do
  case "$prev" in
    --content) content=$arg ;;
    --user) user=$arg ;;
  esac
  prev=$arg
done
if [ -f /etc/bothy/bothy.conf ]; then  # an existing install keeps its content folder
  configured=$(sed -n 's/^BOTHY_CONTENT=//p' /etc/bothy/bothy.conf | tail -n 1)
  [ -n "$configured" ] && content=$configured
fi
if [ -d "$here/test-content/knowledge/packs" ]; then
  mkdir -p "$content/knowledge/packs"
  for pack in "$here"/test-content/knowledge/packs/*/; do
    id=$(basename "$pack")
    if [ -e "$content/knowledge/packs/$id" ]; then
      echo "  pack $id: already on the device, kept"
      continue
    fi
    cp -R "$pack" "$content/knowledge/packs/$id"
    if [ -n "$user" ] && [ "$user" != root ]; then
      chown -R "$user:$user" "$content/knowledge/packs/$id"
    fi
    echo "  pack $id: added"
  done
fi
exec sh "$here/install.sh" "$@"
SH
chmod 755 "$work/$name/install-test.sh"

tar -C "$work" -czf "$out/$name-test.tar.gz" "$name"
ls -l "$out/$name-test.tar.gz"
