#!/bin/sh
# Opens Bothy in this computer's browser. Nothing is installed; Ctrl+C or closing the window stops it.
cd "$(dirname "$0")" || exit 1
if ! command -v python3 > /dev/null 2>&1; then
  echo "Bothy needs python3, which this computer doesn't have." >&2
  exit 1
fi
exec python3 -B Bothy/bothy_portable.py "$@"
