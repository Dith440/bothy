#!/bin/sh
# Installs or updates Bothy:  sudo ./install.sh [--user NAME] [--content DIR] [--no-packages] [--no-kiosk]
# Run it from the unpacked release (or a clone of the repo). Running it again is safe: settings,
# secrets and content are kept. Options are explained by: ./install.sh --help
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if ! command -v python3 >/dev/null 2>&1; then
  echo "Bothy's installer needs python3. Install it first: sudo apt-get install python3" >&2
  exit 1
fi
# No __pycache__ folders in the unpacked release: run as root, they'd stay behind owned by root.
export PYTHONDONTWRITEBYTECODE=1
exec python3 "$here/install/bothy-install.py" "$@"
