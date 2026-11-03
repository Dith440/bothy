#!/usr/bin/env python3
"""Loopback-only launcher for a separate normal Chromium browser window."""
from __future__ import annotations

import argparse
import ipaddress
import json
import os
import pathlib
import pwd
import shutil
import subprocess
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import urlparse
import sys

sys.path.insert(0, "/usr/local/lib/bothy")
import bothy_conf  # noqa: E402  (deck settings: content folder, desktop user)

VERSION = "1.0.0"
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 18789
DEFAULT_TOKEN_FILE = pathlib.Path("/etc/bothy-webbrowser/token")
DEFAULT_PROFILE = pathlib.Path.home() / ".config" / "bothy-webbrowser-profile"
MAX_BODY = 4096
LAST_LAUNCH = 0.0


def load_token(path: pathlib.Path) -> str:
    token = path.read_text(encoding="utf-8").strip()
    if len(token) < 32:
        raise RuntimeError(f"invalid launcher token: {path}")
    return token


def browser_binary() -> str | None:
    for name in ("chromium", "chromium-browser", "google-chrome", "google-chrome-stable"):
        found = shutil.which(name)
        if found:
            return found
    return None


def process_env_for_gui() -> dict[str, str]:
    uid = os.getuid()
    candidates: list[tuple[int, dict[str, str], str]] = []
    for proc in pathlib.Path("/proc").iterdir():
        if not proc.name.isdigit():
            continue
        try:
            if proc.stat().st_uid != uid:
                continue
            cmd = (proc / "cmdline").read_bytes().replace(b"\0", b" ").decode("utf-8", "ignore")
            if "chromium" not in cmd and "chrome" not in cmd:
                continue
            raw = (proc / "environ").read_bytes().split(b"\0")
            env: dict[str, str] = {}
            for item in raw:
                if b"=" not in item:
                    continue
                key, value = item.split(b"=", 1)
                env[key.decode("utf-8", "ignore")] = value.decode("utf-8", "ignore")
            score = 0
            if env.get("WAYLAND_DISPLAY"):
                score += 4
            if env.get("DISPLAY"):
                score += 3
            if "--kiosk" in cmd:
                score += 2
            candidates.append((score, env, cmd))
        except (FileNotFoundError, PermissionError, ProcessLookupError, OSError):
            continue

    env = os.environ.copy()
    if candidates:
        _, selected, _ = max(candidates, key=lambda item: item[0])
        for key in ("DISPLAY", "WAYLAND_DISPLAY", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS", "XAUTHORITY", "XDG_SESSION_TYPE"):
            if selected.get(key):
                env[key] = selected[key]

    home = pathlib.Path(pwd.getpwuid(uid).pw_dir)
    env.setdefault("HOME", str(home))
    env.setdefault("USER", pwd.getpwuid(uid).pw_name)
    env.setdefault("LOGNAME", pwd.getpwuid(uid).pw_name)
    runtime = pathlib.Path(env.setdefault("XDG_RUNTIME_DIR", f"/run/user/{uid}"))
    if not env.get("WAYLAND_DISPLAY") and runtime.is_dir():
        sockets = sorted(runtime.glob("wayland-*"))
        if sockets:
            env["WAYLAND_DISPLAY"] = sockets[0].name
            env.setdefault("XDG_SESSION_TYPE", "wayland")
    if not env.get("DBUS_SESSION_BUS_ADDRESS") and (runtime / "bus").exists():
        env["DBUS_SESSION_BUS_ADDRESS"] = f"unix:path={runtime / 'bus'}"
    if not env.get("WAYLAND_DISPLAY") and not env.get("DISPLAY"):
        env["DISPLAY"] = ":0"
        env.setdefault("XDG_SESSION_TYPE", "x11")
    if not env.get("XAUTHORITY") and (home / ".Xauthority").exists():
        env["XAUTHORITY"] = str(home / ".Xauthority")
    return env


def session_ready() -> bool:
    env = process_env_for_gui()
    if env.get("WAYLAND_DISPLAY"):
        runtime = pathlib.Path(env.get("XDG_RUNTIME_DIR", ""))
        if runtime and (runtime / env["WAYLAND_DISPLAY"]).exists():
            return True
    display = env.get("DISPLAY", "")
    if display.startswith(":"):
        number = display[1:].split(".", 1)[0]
        if number.isdigit() and pathlib.Path(f"/tmp/.X11-unix/X{number}").exists():
            return True
    return False


def normalize_url(value: Any) -> str:
    raw = str(value or "").strip()
    if raw.lower() == "about:blank":
        return "about:blank"
    parsed = urlparse(raw)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("Only complete http:// or https:// URLs are accepted")
    if parsed.username or parsed.password:
        raise ValueError("URLs containing embedded credentials are not accepted")
    return raw


def origin_allowed(origin: str | None) -> bool:
    if not origin:
        return True
    try:
        parsed = urlparse(origin)
        if parsed.scheme not in {"http", "https"}:
            return False
        host = (parsed.hostname or "").lower()
        if host in {"localhost", "127.0.0.1", "::1", "pi", "bothy"} or host.endswith(".local"):
            return True
        try:
            return ipaddress.ip_address(host).is_private
        except ValueError:
            return False
    except Exception:
        return False


def launch(url: str, profile: pathlib.Path, dry_run: bool = False) -> dict[str, Any]:
    binary = browser_binary()
    if not binary:
        raise RuntimeError("Chromium is not installed")
    env = process_env_for_gui()
    profile.mkdir(parents=True, exist_ok=True)
    command = [
        binary,
        f"--user-data-dir={profile}",
        "--new-window",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-session-crashed-bubble",
        "--disable-features=TranslateUI",
        "--password-store=basic",
        "--start-maximized",
        "--ozone-platform-hint=auto",
        url,
    ]
    if dry_run:
        return {"command": command, "pid": 0, "dry_run": True}
    process = subprocess.Popen(
        command,
        cwd=env.get("HOME", bothy_conf.HOME),
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
        close_fds=True,
    )
    return {"command": command, "pid": process.pid, "dry_run": False}


class Handler(BaseHTTPRequestHandler):
    server_version = "BothyWebBrowserLauncher/1.0"

    @property
    def token(self) -> str:
        return self.server.token  # type: ignore[attr-defined]

    @property
    def profile(self) -> pathlib.Path:
        return self.server.profile  # type: ignore[attr-defined]

    @property
    def dry_run(self) -> bool:
        return self.server.dry_run  # type: ignore[attr-defined]

    def log_message(self, fmt: str, *args: object) -> None:
        print(f"{self.address_string()} - {fmt % args}", flush=True)

    def _cors(self) -> bool:
        origin = self.headers.get("Origin")
        if not origin_allowed(origin):
            return False
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Bothy-Token")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Access-Control-Max-Age", "600")
        return True

    def _json(self, status: int, payload: dict[str, Any]) -> None:
        data = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        if not self._cors():
            self.end_headers()
            return
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _authorized(self) -> bool:
        return self.headers.get("X-Bothy-Token", "") == self.token

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        if not self._cors():
            self.end_headers()
            return
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        if self.path.rstrip("/") != "/health":
            self._json(404, {"ok": False, "error": "not found"})
            return
        if not self._authorized():
            self._json(403, {"ok": False, "error": "invalid launcher token"})
            return
        self._json(200, {
            "ok": True,
            "version": VERSION,
            "browser": browser_binary(),
            "session_ready": session_ready(),
            "profile": str(self.profile),
        })

    def do_POST(self) -> None:  # noqa: N802
        global LAST_LAUNCH
        if self.path.rstrip("/") != "/open":
            self._json(404, {"ok": False, "error": "not found"})
            return
        if not self._authorized():
            self._json(403, {"ok": False, "error": "invalid launcher token"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BODY:
            self._json(400, {"ok": False, "error": "invalid request size"})
            return
        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
            url = normalize_url(body.get("url"))
            now = time.monotonic()
            if now - LAST_LAUNCH < 0.8:
                raise RuntimeError("Please wait a moment before opening another window")
            result = launch(url, self.profile, self.dry_run)
            LAST_LAUNCH = now
            self._json(200, {"ok": True, "version": VERSION, "url": url, "pid": result["pid"], "dry_run": result["dry_run"]})
        except (ValueError, RuntimeError, json.JSONDecodeError) as error:
            self._json(400, {"ok": False, "error": str(error)})
        except Exception as error:  # pragma: no cover - safety boundary
            self._json(500, {"ok": False, "error": f"browser launch failed: {error}"})


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default=os.environ.get("BOTHY_WEBBROWSER_HOST", DEFAULT_HOST))
    parser.add_argument("--port", type=int, default=int(os.environ.get("BOTHY_WEBBROWSER_PORT", DEFAULT_PORT)))
    parser.add_argument("--token-file", type=pathlib.Path, default=pathlib.Path(os.environ.get("BOTHY_WEBBROWSER_TOKEN_FILE", DEFAULT_TOKEN_FILE)))
    parser.add_argument("--profile", type=pathlib.Path, default=pathlib.Path(os.environ.get("BOTHY_WEBBROWSER_PROFILE", DEFAULT_PROFILE)))
    parser.add_argument("--dry-run", action="store_true", default=os.environ.get("BOTHY_WEBBROWSER_DRY_RUN") == "1")
    args = parser.parse_args()
    token = load_token(args.token_file)
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    server.token = token  # type: ignore[attr-defined]
    server.profile = args.profile  # type: ignore[attr-defined]
    server.dry_run = args.dry_run  # type: ignore[attr-defined]
    print(f"Bothy web browser launcher v{VERSION} listening on {args.host}:{args.port}", flush=True)
    server.serve_forever()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
