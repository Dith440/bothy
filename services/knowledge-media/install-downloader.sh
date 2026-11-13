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

# Pinned releases, checked against the SHA-256 the projects publish with each release
# (yt-dlp: SHA2-256SUMS; Deno: <file>.sha256sum). A Bothy update moves the pins forward.
# To try another build, set BOTHY_YTDLP_URL with BOTHY_YTDLP_SHA256 (and BOTHY_DENO_URL with BOTHY_DENO_SHA256).
YTDLP_VERSION_PIN="2026.10.26"
DENO_VERSION_PIN="v2.9.8"
YTDLP_BASE="https://github.com/yt-dlp/yt-dlp/releases/download/$YTDLP_VERSION_PIN"
DENO_BASE="https://github.com/denoland/deno/releases/download/$DENO_VERSION_PIN"

ARCH="$(uname -m)"
case "$ARCH" in
  aarch64|arm64)
    YTDLP_URL_DEFAULT="$YTDLP_BASE/yt-dlp_linux_aarch64"
    YTDLP_SHA_DEFAULT="e87e9533e89fe5889abaa21f5114dfe7756d6aa6219b83551add04d48b18e483"
    YTDLP_KIND="binary"
    DENO_URL_DEFAULT="$DENO_BASE/deno-aarch64-unknown-linux-gnu.zip"
    DENO_SHA_DEFAULT="d49596c20b9788cf8f5d8ddf644103d4bde56ed239753f0bdb92ba9361d51905"
    DENO_SUPPORTED=1
    ;;
  armv7l|armv7*)
    YTDLP_URL_DEFAULT="$YTDLP_BASE/yt-dlp_linux_armv7l.zip"
    YTDLP_SHA_DEFAULT="ec828c26c6da7898b279da2cad3dca434ebec7f8f18ae7b6420027f3aa037bf2"
    YTDLP_KIND="zip"
    DENO_URL_DEFAULT=""
    DENO_SHA_DEFAULT=""
    DENO_SUPPORTED=0
    ;;
  x86_64|amd64)
    YTDLP_URL_DEFAULT="$YTDLP_BASE/yt-dlp_linux"
    YTDLP_SHA_DEFAULT="767ba9dce7052aa196f8b12652f433d76de128ba168966fa84b6394d5e6c6795"
    YTDLP_KIND="binary"
    DENO_URL_DEFAULT="$DENO_BASE/deno-x86_64-unknown-linux-gnu.zip"
    DENO_SHA_DEFAULT="e890975bc2549807bbcc0b584ffafda72cc7c93349dd99c80483dd784f6c4609"
    DENO_SUPPORTED=1
    ;;
  *)
    YTDLP_URL_DEFAULT="$YTDLP_BASE/yt-dlp"
    YTDLP_SHA_DEFAULT="e51e69e89489f199530f13d32a4342da3ddb2cf34842f364603a066db05afbf3"
    YTDLP_KIND="binary"
    DENO_URL_DEFAULT=""
    DENO_SHA_DEFAULT=""
    DENO_SUPPORTED=0
    python3 - <<'PY' || fail "Unsupported architecture and Python is older than 3.10."
import sys
raise SystemExit(0 if sys.version_info >= (3,10) else 1)
PY
    ;;
esac

YTDLP_URL="${BOTHY_YTDLP_URL:-$YTDLP_URL_DEFAULT}"
DENO_URL="${BOTHY_DENO_URL:-$DENO_URL_DEFAULT}"
# A build of your own choosing needs its checksum too: nothing is installed unchecked.
if [[ -n "${BOTHY_YTDLP_URL:-}" ]]; then YTDLP_SHA="${BOTHY_YTDLP_SHA256:-}"; else YTDLP_SHA="$YTDLP_SHA_DEFAULT"; fi
if [[ -n "${BOTHY_DENO_URL:-}" ]]; then DENO_SHA="${BOTHY_DENO_SHA256:-}"; else DENO_SHA="$DENO_SHA_DEFAULT"; fi
[[ "$YTDLP_SHA" =~ ^[0-9a-f]{64}$ ]] || fail "BOTHY_YTDLP_URL needs BOTHY_YTDLP_SHA256 (the file's SHA-256)."
[[ "$DENO_SUPPORTED" == "0" || "$DENO_SHA" =~ ^[0-9a-f]{64}$ ]] || fail "BOTHY_DENO_URL needs BOTHY_DENO_SHA256 (the file's SHA-256)."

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

verify(){
  local file="$1" expected="$2" name="$3" actual
  actual="$(sha256sum -- "$file" | cut -d' ' -f1)"
  [[ "$actual" == "$expected" ]] || fail "$name doesn't match its published SHA-256 (got $actual), so it was not installed."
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
  echo "Downloading yt-dlp $YTDLP_VERSION_PIN for $ARCH..."
  if [[ "$YTDLP_KIND" == "zip" ]]; then
    fetch "$YTDLP_URL" "$TMP_ROOT/yt-dlp.zip"
    verify "$TMP_ROOT/yt-dlp.zip" "$YTDLP_SHA" "yt-dlp"
    extract_named "$TMP_ROOT/yt-dlp.zip" 'yt-dlp_linux_armv7l' "$TMP_ROOT/yt-dlp"
  else
    fetch "$YTDLP_URL" "$TMP_ROOT/yt-dlp"
    verify "$TMP_ROOT/yt-dlp" "$YTDLP_SHA" "yt-dlp"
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
  echo "Downloading Deno $DENO_VERSION_PIN for full YouTube support..."
  fetch "$DENO_URL" "$TMP_ROOT/deno.zip"
  verify "$TMP_ROOT/deno.zip" "$DENO_SHA" "Deno"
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
