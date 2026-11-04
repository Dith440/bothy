#!/usr/bin/env bash
set -euo pipefail

YTDLP_BIN="${BOTHY_YTDLP_BIN:-/usr/local/bin/yt-dlp}"
DENO_BIN="${BOTHY_DENO_BIN:-/usr/local/bin/deno}"
FORCE="${BOTHY_FORCE_DOWNLOADER_UPDATE:-1}"
# A root-only work folder outside /tmp: /tmp may be mounted noexec, and the downloads are test-run before install.
TMP_ROOT="$(mktemp -d /var/cache/bothy-ytdlp-install.XXXXXX)"
export TMPDIR="$TMP_ROOT"  # the yt-dlp build unpacks itself into TMPDIR when it starts
trap 'rm -rf "$TMP_ROOT"' EXIT

fail(){ echo "DOWNLOADER INSTALL FAILED: $*" >&2; exit 1; }
[[ "${EUID:-$(id -u)}" -eq 0 ]] || fail "Run with sudo."
command -v python3 >/dev/null 2>&1 || fail "python3 is required."

ARCH="$(uname -m)"
case "$ARCH" in
  aarch64|arm64)
    YTDLP_URL_DEFAULT="https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux_aarch64"
    YTDLP_KIND="binary"
    DENO_URL_DEFAULT="https://github.com/denoland/deno/releases/latest/download/deno-aarch64-unknown-linux-gnu.zip"
    DENO_SUPPORTED=1
    ;;
  armv7l|armv7*)
    YTDLP_URL_DEFAULT="https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux_armv7l.zip"
    YTDLP_KIND="zip"
    DENO_URL_DEFAULT=""
    DENO_SUPPORTED=0
    ;;
  x86_64|amd64)
    YTDLP_URL_DEFAULT="https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux"
    YTDLP_KIND="binary"
    DENO_URL_DEFAULT="https://github.com/denoland/deno/releases/latest/download/deno-x86_64-unknown-linux-gnu.zip"
    DENO_SUPPORTED=1
    ;;
  *)
    YTDLP_URL_DEFAULT="https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp"
    YTDLP_KIND="binary"
    DENO_URL_DEFAULT=""
    DENO_SUPPORTED=0
    python3 - <<'PY' || fail "Unsupported architecture and Python is older than 3.10."
import sys
raise SystemExit(0 if sys.version_info >= (3,10) else 1)
PY
    ;;
esac

YTDLP_URL="${BOTHY_YTDLP_URL:-$YTDLP_URL_DEFAULT}"
DENO_URL="${BOTHY_DENO_URL:-$DENO_URL_DEFAULT}"

fetch(){
  local url="$1" output="$2"
  python3 - "$url" "$output" <<'PY'
import shutil,sys,urllib.request
url,out=sys.argv[1:3]
req=urllib.request.Request(url,headers={"User-Agent":"Bothy-Knowledge-Media/1.4"})
with urllib.request.urlopen(req,timeout=90) as response, open(out,"wb") as target:
    length=response.headers.get("Content-Length")
    if length and int(length) > 250*1024*1024:
        raise SystemExit("download unexpectedly exceeds 250 MiB")
    shutil.copyfileobj(response,target,1024*1024)
PY
}

extract_named(){
  local archive="$1" pattern="$2" output="$3"
  python3 - "$archive" "$pattern" "$output" <<'PY'
import fnmatch,os,stat,sys,zipfile
archive,pattern,out=sys.argv[1:4]
with zipfile.ZipFile(archive) as zf:
    names=[n for n in zf.namelist() if not n.endswith('/') and fnmatch.fnmatch(os.path.basename(n),pattern)]
    if not names:
        raise SystemExit("expected executable was not found in archive")
    data=zf.read(names[0])
with open(out,"wb") as handle:
    handle.write(data)
os.chmod(out,0o755)
PY
}

install -d -o root -g root -m 0755 "$(dirname -- "$YTDLP_BIN")" "$(dirname -- "$DENO_BIN")"

if [[ "$FORCE" == "1" || ! -x "$YTDLP_BIN" ]]; then
  echo "Downloading the official yt-dlp build for $ARCH..."
  if [[ "$YTDLP_KIND" == "zip" ]]; then
    fetch "$YTDLP_URL" "$TMP_ROOT/yt-dlp.zip"
    extract_named "$TMP_ROOT/yt-dlp.zip" 'yt-dlp_linux_armv7l' "$TMP_ROOT/yt-dlp"
  else
    fetch "$YTDLP_URL" "$TMP_ROOT/yt-dlp"
    chmod 0755 "$TMP_ROOT/yt-dlp"
  fi
  "$TMP_ROOT/yt-dlp" --version >/dev/null 2>&1 || fail "The downloaded yt-dlp executable did not start."
  install -o root -g root -m 0755 "$TMP_ROOT/yt-dlp" "$YTDLP_BIN"
fi

DENO_OK=0
if [[ -x "$DENO_BIN" ]]; then
  if "$DENO_BIN" --version >/dev/null 2>&1; then DENO_OK=1; fi
fi
if [[ "$DENO_SUPPORTED" == "1" && ( "$FORCE" == "1" || "$DENO_OK" == "0" ) ]]; then
  echo "Downloading the official Deno runtime for full YouTube support..."
  fetch "$DENO_URL" "$TMP_ROOT/deno.zip"
  extract_named "$TMP_ROOT/deno.zip" 'deno' "$TMP_ROOT/deno"
  "$TMP_ROOT/deno" --version >/dev/null 2>&1 || fail "The downloaded Deno executable did not start."
  install -o root -g root -m 0755 "$TMP_ROOT/deno" "$DENO_BIN"
  DENO_OK=1
fi

YTDLP_VERSION="$($YTDLP_BIN --version 2>/dev/null | head -n 1)"
[[ -n "$YTDLP_VERSION" ]] || fail "yt-dlp did not report a version after installation."
echo "yt-dlp ready: $YTDLP_VERSION ($YTDLP_BIN)"
if [[ "$DENO_OK" == "1" ]]; then
  DENO_VERSION="$($DENO_BIN --version 2>/dev/null | head -n 1)"
  echo "Deno ready: $DENO_VERSION ($DENO_BIN)"
else
  echo "Warning: no supported Deno build was installed for $ARCH. YouTube imports may have limited format availability." >&2
fi
