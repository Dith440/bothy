#!/bin/sh
# Opens Bothy in this computer's browser. Nothing is installed; Ctrl+C or closing the window stops it.
cd "$(dirname "$0")" || exit 1
works() { "$1" -B -c "import ssl, sqlite3" > /dev/null 2>&1; }

python=Bothy/python-linux/bin/python3
if [ -f "$python" ] && ! works "$python" && [ "$(uname -m)" = x86_64 ]; then
  # Some Linux systems start no programs from a stick: use a copy, which Bothy deletes when it ends.
  copy="$(mktemp -d "${TMPDIR:-/tmp}/bothy-python.XXXXXX")" && cp -r Bothy/python-linux/. "$copy" && python="$copy/bin/python3"
  if [ -n "$copy" ] && ! works "$python"; then rm -rf "$copy"; fi
fi
if ! works "$python"; then
  python=python3   # this computer's own: Vault and typing a text into Translate may not work with it
  if ! command -v python3 > /dev/null 2>&1; then
    echo "Bothy needs a 64-bit PC (Intel or AMD), or python3, which this computer doesn't have." >&2
    exit 1
  fi
fi
exec "$python" -B Bothy/bothy_portable.py "$@"
