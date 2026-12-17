#!/usr/bin/env python3
# BOTHY_RELEASE2A_API_GATEWAY_V1
# BOTHY_RELEASE4B_MEDIA_SCAN_CANCEL_V1
"""Authenticated same-origin gateway for Bothy application actions.

The browser reaches this service only through nginx at
/api/settings/gateway/. It reuses the signed Settings session, verifies the
browser address, same-origin metadata and CSRF token, validates each request,
and forwards only an explicit allowlist to loopback services.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import http.client
import json
import math
import os
import re
import select
import socket
import threading
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable
from urllib.parse import parse_qs, urlencode, urlsplit

VERSION = "1.3.0"  # 1.3: notes and waypoints kept on the Bothy
HOST = os.environ.get("BOTHY_GATEWAY_HOST", "127.0.0.1")
PORT = int(os.environ.get("BOTHY_GATEWAY_PORT", "8090"))
PROXY_MARKER = os.environ.get("BOTHY_GATEWAY_PROXY_MARKER", "bothy-gateway-v1")
UPSTREAM_SECRETS_PATH = Path(os.environ.get("BOTHY_GATEWAY_UPSTREAM_SECRETS", "/etc/bothy-api-gateway/upstreams.json"))
SECURITY_PATH = Path(os.environ.get("BOTHY_SETTINGS_SECURITY", "/etc/bothy-settings/security.json"))
SESSION_COOKIE = "bothy_settings_session"
MAX_BODY = 64 * 1024
MAX_RESPONSE = 2 * 1024 * 1024
# The Knowledge editor has many small routes, so it gets one prefix instead of an entry per route. Its own service
# checks each request in detail; the gateway checks the session, CSRF token, size and rate.
EDITOR_PREFIX = "/api/knowledge-editor/"
EDITOR_UPSTREAM = os.environ.get("BOTHY_KNOWLEDGE_EDITOR_UPSTREAM", "http://127.0.0.1:8101")
EDITOR_MAX_BODY = 30 * 1024 * 1024
EDITOR_MAX_RESPONSE = 16 * 1024 * 1024
EDITOR_RATE = {"GET": 600, "POST": 90}


@dataclass(frozen=True)
class SecurityConfig:
    session_secret: bytes


class SecurityStore:
    def __init__(self, path: Path) -> None:
        self.path = path
        self._lock = threading.RLock()
        self._mtime_ns = -1
        self._config: SecurityConfig | None = None

    def load(self) -> SecurityConfig:
        with self._lock:
            stat_result = self.path.stat()
            if self._config is not None and stat_result.st_mtime_ns == self._mtime_ns:
                return self._config
            payload = json.loads(self.path.read_text(encoding="utf-8"))
            secret_text = str(payload["session_secret"])
            secret = base64.urlsafe_b64decode(secret_text + "=" * (-len(secret_text) % 4))
            config = SecurityConfig(session_secret=secret)
            self._mtime_ns = stat_result.st_mtime_ns
            self._config = config
            return config


SECURITY = SecurityStore(SECURITY_PATH)


class UpstreamSecretStore:
    def __init__(self, path: Path) -> None:
        self.path = path
        self._lock = threading.RLock()
        self._mtime_ns = -1
        self._tokens: dict[str, str] | None = None

    def load(self) -> dict[str, str]:
        with self._lock:
            stat_result = self.path.stat()
            if self._tokens is not None and stat_result.st_mtime_ns == self._mtime_ns:
                return self._tokens
            payload = json.loads(self.path.read_text(encoding="utf-8"))
            if payload.get("marker") != "BOTHY_RELEASE2A_UPSTREAM_SECRETS_V1":
                raise ValueError("invalid upstream-secret marker")
            raw = payload.get("tokens")
            if not isinstance(raw, dict):
                raise ValueError("upstream tokens are missing")
            required = {"mesh_bridge", "mesh_settings", "media", "translator"}
            tokens = {str(key): str(value) for key, value in raw.items()}
            if not required.issubset(tokens):
                raise ValueError("one or more upstream tokens are missing")
            if any(len(tokens[key]) < 32 for key in required):
                raise ValueError("one or more upstream tokens are too short")
            self._tokens = tokens
            self._mtime_ns = stat_result.st_mtime_ns
            return tokens

    def get(self, name: str) -> str:
        return self.load()[name]


UPSTREAM_SECRETS = UpstreamSecretStore(UPSTREAM_SECRETS_PATH)


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def b64url_decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def decode_session(token: str, client_ip: str) -> dict[str, Any] | None:
    try:
        encoded, signature = token.split(".", 1)
        expected = b64url(hmac.new(SECURITY.load().session_secret, encoded.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(expected, signature):
            return None
        payload = json.loads(b64url_decode(encoded).decode("utf-8"))
        if not isinstance(payload, dict):
            return None
        if int(payload.get("exp", 0)) <= int(time.time()):
            return None
        if not hmac.compare_digest(str(payload.get("ip", "")), client_ip):
            return None
        return payload
    except Exception:
        return None


def require_object(value: Any) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise ValueError("JSON body must be an object")
    return value


def empty_body(value: Any) -> dict[str, Any]:
    require_object(value)
    return {}


def mesh_send(value: Any) -> dict[str, Any]:
    body = require_object(value)
    text = str(body.get("text", "")).strip()
    if not text:
        raise ValueError("message text is required")
    if len(text.encode("utf-8")) > 240:
        raise ValueError("message text exceeds 240 UTF-8 bytes")
    destination = str(body.get("destination", "all")).strip() or "all"
    if len(destination) > 64 or not re.fullmatch(r"[A-Za-z0-9_!^.-]+", destination):
        raise ValueError("invalid destination")
    try:
        channel = int(body.get("channel", 0))
    except (TypeError, ValueError) as exc:
        raise ValueError("channel must be an integer") from exc
    if not 0 <= channel <= 7:
        raise ValueError("channel must be between 0 and 7")
    return {"text": text, "destination": destination, "channel": channel}


def mesh_share(value: Any) -> dict[str, Any]:
    """BOTHY_MESH_SHARE_V1: sending the Bothy's own position over Mesh (services/mesh/bothy_mesh_share.py)."""
    body = require_object(value)
    if not isinstance(body.get("enabled"), bool):
        raise ValueError("enabled must be true or false")
    clean: dict[str, Any] = {"enabled": body["enabled"]}
    for key, allowed in (("channel", range(8)), ("precision", (32, 16, 14)), ("minutes", (5, 15, 30, 60))):
        if type(body.get(key)) is not int or body[key] not in allowed:
            raise ValueError(f"invalid {key}")
        clean[key] = body[key]
    return clean


def mesh_owner(value: Any) -> dict[str, Any]:
    body = require_object(value)
    long_name = str(body.get("longName", "")).strip()
    short_name = str(body.get("shortName", "")).strip()
    if not 1 <= len(long_name) <= 40:
        raise ValueError("long name must contain 1-40 characters")
    if len(short_name) > 4:
        raise ValueError("short name must contain at most 4 characters")
    return {"longName": long_name, "shortName": short_name}


def mesh_bluetooth(value: Any) -> dict[str, Any]:
    body = require_object(value)
    if not isinstance(body.get("enabled"), bool):
        raise ValueError("enabled must be true or false")
    return {"enabled": body["enabled"]}


def mesh_firmware(value: Any) -> dict[str, Any]:
    body = require_object(value)
    if body.get("confirmed") is not True:
        raise ValueError("firmware update was not explicitly confirmed")
    if body.get("retry") is True:
        return {"confirmed": True, "retry": True}
    version = str(body.get("version", ""))
    if not re.fullmatch(r"\d{1,4}\.\d{1,4}\.\d{1,4}(\.[0-9A-Za-z]{1,40})?", version):
        raise ValueError("invalid firmware version")
    return {"confirmed": True, "version": version}


def mesh_lora(value: Any) -> dict[str, Any]:
    body = require_object(value)
    if body.get("confirmed") is not True:
        raise ValueError("radio-region change was not explicitly confirmed")
    region = str(body.get("region", "")).strip().upper()
    preset = str(body.get("preset", "")).strip().upper()
    hop = str(body.get("hopLimit", "")).strip()
    if not any((region, preset, hop)):
        raise ValueError("no LoRa changes selected")
    if region and not re.fullmatch(r"[A-Z0-9_]{2,24}", region):
        raise ValueError("invalid region")
    if preset and not re.fullmatch(r"[A-Z0-9_]{2,40}", preset):
        raise ValueError("invalid preset")
    if hop:
        try:
            hop_value = int(hop)
        except ValueError as exc:
            raise ValueError("hop limit must be 0-7") from exc
        if not 0 <= hop_value <= 7:
            raise ValueError("hop limit must be 0-7")
    return {"region": region, "preset": preset, "hopLimit": hop}


def media_progress(value: Any) -> dict[str, Any]:
    body = require_object(value)
    ident = str(body.get("id", "")).strip()
    if not re.fullmatch(r"[0-9a-f]{20}", ident):
        raise ValueError("invalid media item id")
    try:
        position = float(body.get("position", 0))
        duration = float(body.get("duration", 0))
    except (TypeError, ValueError) as exc:
        raise ValueError("position and duration must be numbers") from exc
    if not all(math.isfinite(item) and 0 <= item <= 31_536_000 for item in (position, duration)):
        raise ValueError("position or duration is outside the accepted range")
    completed_value = body.get("completed", False)
    if not isinstance(completed_value, bool):
        raise ValueError("completed must be true or false")
    return {"id": ident, "position": position, "duration": duration, "completed": completed_value}


def media_favorite(value: Any) -> dict[str, Any]:
    body = require_object(value)
    ident = str(body.get("id", "")).strip()
    if not re.fullmatch(r"[0-9a-f]{20}", ident):
        raise ValueError("invalid media item id")
    if not isinstance(body.get("enabled"), bool):
        raise ValueError("enabled must be true or false")
    return {"id": ident, "enabled": body["enabled"]}


def media_purge(value: Any) -> dict[str, Any]:
    item = media_delete(value)
    if value.get("confirm") != "DELETE":
        raise ValueError("confirm permanent removal")
    return {**item, "confirm": "DELETE"}


def media_delete(value: Any) -> dict[str, Any]:
    body = require_object(value)
    ident = str(body.get("id", "")).strip()
    if not re.fullmatch(r"[0-9a-f]{20}", ident):
        raise ValueError("invalid media item id")
    return {"id": ident}



def gaming_import(value: Any) -> dict[str, Any]:
    """BOTHY_GAMES_ADD_V1: files on a USB stick in the Bothy, each with the system it's for."""
    body = require_object(value)
    mount_id = str(body.get("mount_id", "")).strip()
    if not re.fullmatch(r"[0-9a-f]{16}", mount_id):
        raise ValueError("invalid USB drive id")
    items = body.get("items")
    if not isinstance(items, list) or not 1 <= len(items) <= 500:
        raise ValueError("choose between 1 and 500 files")
    clean = []
    for entry in items:
        if not isinstance(entry, dict):
            raise ValueError("invalid file entry")
        path, system = entry.get("path"), entry.get("system")
        if not isinstance(path, str) or not 0 < len(path) <= 1024 or "\0" in path or path.startswith("/"):
            raise ValueError("invalid USB path")
        if not isinstance(system, str) or not re.fullmatch(r"[a-z0-9]{2,16}", system):
            raise ValueError("invalid system")
        clean.append({"path": path, "system": system})
    return {"mount_id": mount_id, "items": clean}


def gaming_game(value: Any) -> dict[str, Any]:
    ident = str(require_object(value).get("id", "")).strip()
    if not re.fullmatch(r"[0-9a-f]{24}", ident):
        raise ValueError("invalid game id")
    return {"id": ident}


def notes_sync(value: Any) -> dict[str, Any]:
    """Only the fields bothy-notes knows; it checks each change itself."""
    body = require_object(value)
    if body.get("kind") not in ("note", "place"):
        raise ValueError("unknown kind")
    if not isinstance(body.get("changes", []), list):
        raise ValueError("changes must be a list")
    return {key: body[key] for key in ("kind", "epoch", "since", "writer", "label", "changes") if key in body}


Validator = Callable[[Any], dict[str, Any]]


@dataclass(frozen=True)
class Route:
    method: str
    upstream: str | None
    validator: Validator
    secret_name: str
    timeout: float = 30.0
    rate: int = 30
    sanitize_backup: bool = False


ROUTES: dict[str, Route] = {
    "/api/library/remove": Route("POST", "http://127.0.0.1:8108/api/remove", require_object, "library", 8, 15),
    "/api/library/download": Route("POST", "http://127.0.0.1:8108/api/download", require_object, "library", 8, 15),
    "/api/library/pause": Route("POST", "http://127.0.0.1:8108/api/pause", require_object, "library", 8, 15),
    "/api/library/resume": Route("POST", "http://127.0.0.1:8108/api/resume", require_object, "library", 8, 15),
    "/api/library/discard": Route("POST", "http://127.0.0.1:8108/api/discard", require_object, "library", 8, 15),

    "/api/maps/estimate": Route("POST", "http://127.0.0.1:8103/api/estimate", require_object, "maps", 8, 12),
    "/api/maps/download": Route("POST", "http://127.0.0.1:8103/api/download", require_object, "maps", 8, 12),
    "/api/maps/cancel": Route("POST", "http://127.0.0.1:8103/api/cancel", require_object, "maps", 8, 12),
    "/api/maps/remove": Route("POST", "http://127.0.0.1:8103/api/remove", require_object, "maps", 8, 12),
    "/api/mesh/send": Route("POST", "http://127.0.0.1:8093/api/send", mesh_send, "mesh_bridge", 20, 10),
    "/api/mesh/messages/clear": Route("POST", "http://127.0.0.1:8093/api/messages/clear", empty_body, "mesh_bridge", 10, 10),
    # Where the Mesh radios are (BOTHY_MESH_MAP_V1): the map asks every few seconds while it shows them.
    "/api/mesh/positions": Route("GET", "http://127.0.0.1:8093/api/positions", empty_body, "mesh_bridge", 5, 240),
    # Sending the Bothy's own position over Mesh: Settings reads the state every few seconds and sets it.
    "/api/mesh/position-sharing": Route("GET", "http://127.0.0.1:8093/api/position-sharing", empty_body, "mesh_bridge", 5, 60),
    "/api/mesh/position-sharing/set": Route("POST", "http://127.0.0.1:8093/api/position-sharing", mesh_share, "mesh_bridge", 8, 30),
    "/api/mesh/reconnect": Route("POST", "http://127.0.0.1:8096/api/restart-bridge", empty_body, "mesh_settings", 45, 6),
    "/api/mesh-settings/status": Route("GET", "http://127.0.0.1:8096/api/status", empty_body, "mesh_settings", 8, 60),
    "/api/mesh-settings/ports": Route("GET", "http://127.0.0.1:8096/api/ports", empty_body, "mesh_settings", 8, 60),
    "/api/mesh-settings/firmware": Route("GET", "http://127.0.0.1:8096/api/firmware", empty_body, "mesh_settings", 8, 90),
    "/api/mesh-settings/firmware/check": Route("POST", "http://127.0.0.1:8096/api/firmware/check", empty_body, "mesh_settings", 100, 8),
    "/api/mesh-settings/firmware/update": Route("POST", "http://127.0.0.1:8096/api/firmware/update", mesh_firmware, "mesh_settings", 20, 6),
    "/api/mesh-settings/read-info": Route("POST", "http://127.0.0.1:8096/api/read-info", empty_body, "mesh_settings", 75, 8),
    "/api/mesh-settings/backup-config": Route("POST", "http://127.0.0.1:8096/api/backup-config", empty_body, "mesh_settings", 110, 4, True),
    "/api/mesh-settings/restart-bridge": Route("POST", "http://127.0.0.1:8096/api/restart-bridge", empty_body, "mesh_settings", 45, 6),
    "/api/mesh-settings/apply-owner": Route("POST", "http://127.0.0.1:8096/api/apply-owner", mesh_owner, "mesh_settings", 110, 8),
    "/api/mesh-settings/apply-bluetooth": Route("POST", "http://127.0.0.1:8096/api/apply-bluetooth", mesh_bluetooth, "mesh_settings", 110, 8),
    "/api/mesh-settings/apply-lora": Route("POST", "http://127.0.0.1:8096/api/apply-lora", mesh_lora, "mesh_settings", 140, 6),
    "/api/media/scan": Route("POST", "http://127.0.0.1:8097/api/scan", empty_body, "media", 15, 4),
    "/api/media/scan/cancel": Route("POST", "http://127.0.0.1:8097/api/scan/cancel", empty_body, "media", 15, 12),
    "/api/media/scan/pause": Route("POST", "http://127.0.0.1:8097/api/scan/pause", empty_body, "media", 15, 12),
    "/api/media/scan/resume": Route("POST", "http://127.0.0.1:8097/api/scan/resume", empty_body, "media", 15, 12),
    "/api/media/cache/clear": Route("POST", "http://127.0.0.1:8097/api/cache/clear", empty_body, "media", 15, 12),
    "/api/media/progress": Route("POST", "http://127.0.0.1:8097/api/progress", media_progress, "media", 15, 180),
    "/api/media/favorite": Route("POST", "http://127.0.0.1:8097/api/favorite", media_favorite, "media", 15, 60),
    "/api/media/delete": Route("POST", "http://127.0.0.1:8097/api/delete", media_delete, "media", 15, 60),
    "/api/media/trash": Route("POST", "http://127.0.0.1:8097/api/trash", empty_body, "media", 15, 60),
    "/api/media/trash/restore": Route("POST", "http://127.0.0.1:8097/api/trash/restore", media_delete, "media", 15, 60),
    "/api/media/trash/purge": Route("POST", "http://127.0.0.1:8097/api/trash/purge", media_purge, "media", 15, 60),
    "/api/gaming/import": Route("POST", "http://127.0.0.1:8104/api/import", gaming_import, "gaming", 30, 30),
    "/api/gaming/stop": Route("POST", "http://127.0.0.1:8104/api/stop", empty_body, "gaming", 50, 12),
    "/api/gaming/delete": Route("POST", "http://127.0.0.1:8104/api/delete", gaming_game, "gaming", 60, 30),
    "/api/gaming/picture/remove": Route("POST", "http://127.0.0.1:8104/api/picture/remove", gaming_game, "gaming", 20, 30),
    "/api/translator/packs/estimate": Route("POST", "http://127.0.0.1:8098/api/packs/estimate", require_object, "translator", 8, 12),
    "/api/translator/packs/download": Route("POST", "http://127.0.0.1:8098/api/packs/download", require_object, "translator", 8, 12),
    "/api/translator/packs/status": Route("POST", "http://127.0.0.1:8098/api/packs/status", require_object, "translator", 8, 60),
    "/api/translator/worker/stop": Route("POST", "http://127.0.0.1:8098/api/worker/stop", empty_body, "translator", 20, 8),
    "/api/translator/cache/clear": Route("POST", "http://127.0.0.1:8098/api/cache/clear", empty_body, "translator", 30, 4),
    # The device's position (BOTHY_GPS): the map and Tools ask every few seconds while they show it.
    "/api/gps/position": Route("GET", "http://127.0.0.1:8110/api/position", empty_body, "gps", 5, 240),
    # Notes and the map's waypoints (BOTHY_SHARED_ITEMS_V1): the pages ask every few seconds and send each change.
    "/api/notes/sync": Route("POST", "http://127.0.0.1:8111/api/sync", notes_sync, "notes", 15, 300),
}


# BOTHY_UPLOADS_V1: files sent from the Media and Games pages. The body streams through in pieces (films and disc
# images are gigabytes); the service behind checks the name, the type, the size and the free space.
# path -> (upstream, token name, allowed query parameters)
UPLOADS: dict[str, tuple[str, str, tuple[str, ...]]] = {
    "/api/media/upload": ("http://127.0.0.1:8097/api/upload", "media", ("category", "name", "check", "size")),
    "/api/gaming/upload": ("http://127.0.0.1:8104/api/upload", "gaming", ("system", "name", "check", "size", "game")),
}
KNOWLEDGE_MEDIA = os.environ.get("BOTHY_KNOWLEDGE_MEDIA_UPSTREAM", "http://127.0.0.1:8099")
UPLOADS["/api/knowledge-media/upload"] = (KNOWLEDGE_MEDIA + "/api/upload", "knowledge_media",
                                          ("category", "name", "title", "section", "language", "notes", "check", "size"))

# Knowledge Media's other changes (BOTHY_KNOWLEDGE_MEDIA_PROXY_V1 serves only reading): method, path, the largest
# body, the query parameters passed on, and the rate per browser and minute. Uploads are in UPLOADS above.
KNOWLEDGE_MEDIA_ROUTES: tuple[tuple[str, re.Pattern[str], int, tuple[str, ...], int], ...] = (
    ("POST", re.compile(r"/api/knowledge-media/scan"), 0, ("category",), 6),
    ("POST", re.compile(r"/api/knowledge-media/youtube"), MAX_BODY, (), 12),
    ("DELETE", re.compile(r"/api/knowledge-media/youtube/job/[a-f0-9]{32}"), 0, (), 30),
    ("DELETE", re.compile(r"/api/knowledge-media/item/[a-f0-9]{32}"), 0, (), 60),
    ("PUT", re.compile(r"/api/knowledge-media/youtube/auth/cookies"), 2 * 1024 * 1024, (), 6),
    ("DELETE", re.compile(r"/api/knowledge-media/youtube/auth/cookies"), 0, (), 6),
)
# check=1 (no body, size=<bytes>): the service only says whether it would take the file, so a file it would refuse
# (its type, its name, no space) is never sent at all.
UPLOAD_MAX = 64 * 1024**3
UPLOAD_RATE = 240  # files a minute per browser: a folder of ROMs is many small files
UPLOAD_CHUNK = 1024 * 1024


class RateLimiter:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._events: dict[tuple[str, str], list[float]] = {}

    def allow(self, client_ip: str, path: str, maximum: int) -> tuple[bool, int]:
        now = time.monotonic()
        key = (client_ip, path)
        with self._lock:
            events = [stamp for stamp in self._events.get(key, []) if now - stamp < 60]
            if len(events) >= maximum:
                wait = max(1, int(60 - (now - events[0])))
                self._events[key] = events
                return False, wait
            events.append(now)
            self._events[key] = events
            return True, 0


LIMITER = RateLimiter()


class GatewayServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class Handler(BaseHTTPRequestHandler):
    server_version = "BothyGateway/1"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: object) -> None:
        # Deliberately omit request bodies and query strings.
        print(f"gateway {self.client_address[0]} {fmt % args}", flush=True)

    def client_ip(self) -> str:
        value = self.headers.get("X-Bothy-Client-IP", "").strip()
        return value or self.client_address[0]

    def proxy_ok(self) -> bool:
        peer = self.client_address[0]
        local = peer == "::1" or peer.startswith("127.")
        return local and hmac.compare_digest(self.headers.get("X-Bothy-Proxy", ""), PROXY_MARKER)

    def cookie_token(self) -> str:
        jar = cookies.SimpleCookie()
        try:
            jar.load(self.headers.get("Cookie", ""))
            morsel = jar.get(SESSION_COOKIE)
            return morsel.value if morsel else ""
        except cookies.CookieError:
            return ""

    def session(self) -> dict[str, Any] | None:
        token = self.cookie_token()
        return decode_session(token, self.client_ip()) if token else None

    def origin_ok(self) -> bool:
        if self.headers.get("Sec-Fetch-Site", "").lower() == "cross-site":
            return False
        host = self.headers.get("Host", "").lower()
        for value in (self.headers.get("Origin", ""), self.headers.get("Referer", "")):
            if value:
                parsed = urlsplit(value)
                return parsed.scheme in {"http", "https"} and parsed.netloc.lower() == host
        return False

    def end_json(self, value: Any, code: int = 200, extra: list[tuple[str, str]] | None = None) -> None:
        body = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        # Close each internal gateway request. This prevents an unread rejected
        # POST body from being interpreted as a second HTTP request by
        # BaseHTTPRequestHandler and keeps the control channel simple.
        self.send_header("Connection", "close")
        self.close_connection = True
        for name, item in extra or []:
            self.send_header(name, item)
        self.end_headers()
        if self.command != "HEAD":
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def read_json(self) -> dict[str, Any]:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as exc:
            raise ValueError("invalid Content-Length") from exc
        if length < 0 or length > MAX_BODY:
            raise ValueError("request body is too large")
        if length and not self.headers.get("Content-Type", "").lower().startswith("application/json"):
            raise ValueError("Content-Type must be application/json")
        raw = self.rfile.read(length) if length else b"{}"
        try:
            value = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, ValueError) as exc:
            raise ValueError("invalid JSON body") from exc
        return require_object(value)

    def authenticate(self, csrf: bool) -> dict[str, Any] | None:
        session = self.session()
        if session is None:
            self.end_json({"ok": False, "error": "administrator session required", "authentication_required": True}, 401)
            return None
        if csrf:
            supplied = self.headers.get("X-Bothy-CSRF", "")
            expected = str(session.get("csrf", ""))
            if not supplied or not hmac.compare_digest(supplied, expected):
                self.end_json({"ok": False, "error": "invalid CSRF token"}, 403)
                return None
            if not self.origin_ok():
                self.end_json({"ok": False, "error": "request origin was rejected"}, 403)
                return None
        return session

    def forward(self, route: Route, body: dict[str, Any]) -> None:
        assert route.upstream is not None
        data = None if route.method == "GET" else json.dumps(body, separators=(",", ":")).encode("utf-8")
        try:
            token = UPSTREAM_SECRETS.get(route.secret_name)
        except KeyError:
            self.end_json({"ok": False, "error": "The service is not configured. Run the Bothy installer again."}, 503)
            return
        headers = {"Accept": "application/json", "X-Bothy-Gateway": token}
        if data is not None:
            headers["Content-Type"] = "application/json"
        request = urllib.request.Request(route.upstream, data=data, headers=headers, method=route.method)
        try:
            with urllib.request.urlopen(request, timeout=route.timeout) as response:
                status = int(response.status)
                raw = response.read(MAX_RESPONSE + 1)
        except urllib.error.HTTPError as exc:
            status = int(exc.code)
            raw = exc.read(MAX_RESPONSE + 1)
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            self.end_json({"ok": False, "error": f"upstream service unavailable: {exc}"}, 502)
            return
        if len(raw) > MAX_RESPONSE:
            self.end_json({"ok": False, "error": "upstream response was too large"}, 502)
            return
        try:
            payload = json.loads(raw.decode("utf-8")) if raw else {"ok": 200 <= status < 300}
        except (UnicodeDecodeError, ValueError):
            payload = {"ok": 200 <= status < 300, "message": raw.decode("utf-8", "replace")[:1000]}
        if not isinstance(payload, dict):
            payload = {"ok": 200 <= status < 300, "result": payload}
        if route.sanitize_backup:
            payload.pop("stdout", None)
            if payload.get("ok") is not False:
                payload.pop("stderr", None)
            elif isinstance(payload.get("stderr"), str):
                payload["stderr"] = payload["stderr"][-500:]
        self.end_json(payload, status)

    def dispatch(self, method: str) -> None:
        if not self.proxy_ok():
            self.end_json({"ok": False, "error": "dashboard proxy required"}, 403)
            return
        path = urlsplit(self.path).path.rstrip("/") or "/"
        if path == "/api/health" and method in {"GET", "HEAD"}:
            self.end_json({"ok": True, "version": VERSION, "marker": "BOTHY_RELEASE2A_API_GATEWAY_V1"})
            return
        if path == "/api/auth-check" and method in {"GET", "HEAD", "POST"}:
            session = self.authenticate(csrf=method == "POST")
            if session is not None:
                self.end_json({"ok": True, "authenticated": True, "local_client": bool(session.get("local")), "expires_at": session.get("exp")})
            return
        if path.startswith(EDITOR_PREFIX) and method in {"GET", "POST"}:
            self.knowledge_editor(method, path)
            return
        if path.startswith("/api/knowledge-media/") and method == "POST":
            self.knowledge_media(method)
            return
        route = ROUTES.get(path)
        if route is None or route.method != method:
            self.end_json({"ok": False, "error": "route or method is not allowed"}, 404)
            return
        if self.authenticate(csrf=method == "POST") is None:
            return
        allowed, wait = LIMITER.allow(self.client_ip(), path, route.rate)
        if not allowed:
            self.end_json({"ok": False, "error": f"rate limit exceeded; retry in {wait} seconds", "retry_after": wait}, 429, [("Retry-After", str(wait))])
            return
        try:
            supplied = {} if method == "GET" else self.read_json()
            body = route.validator(supplied)
        except ValueError as exc:
            self.end_json({"ok": False, "error": str(exc)}, 400)
            return
        self.forward(route, body)

    def knowledge_editor(self, method: str, path: str) -> None:
        if not re.fullmatch(r"/api/knowledge-editor(/[a-z]+)+", path):
            self.end_json({"ok": False, "error": "route or method is not allowed"}, 404)
            return
        if self.authenticate(csrf=method == "POST") is None:
            return
        allowed, wait = LIMITER.allow(self.client_ip(), EDITOR_PREFIX + method, EDITOR_RATE[method])
        if not allowed:
            self.end_json({"ok": False, "error": f"rate limit exceeded; retry in {wait} seconds", "retry_after": wait}, 429, [("Retry-After", str(wait))])
            return
        try:
            token = UPSTREAM_SECRETS.get("knowledge_editor")
        except KeyError:
            self.end_json({"ok": False, "error": "the Knowledge editor isn't set up on this device; run the installer again"}, 503)
            return
        data = None
        if method == "POST":
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                length = -1
            if length < 0 or length > EDITOR_MAX_BODY:
                self.end_json({"ok": False, "error": "request body is too large"}, 413)
                return
            if not self.headers.get("Content-Type", "").lower().startswith("application/json"):
                self.end_json({"ok": False, "error": "Content-Type must be application/json"}, 400)
                return
            data = self.rfile.read(length) if length else b"{}"
        query = urlsplit(self.path).query
        url = EDITOR_UPSTREAM + path + ("?" + query if query and method == "GET" else "")
        headers = {"Accept": "application/json", "X-Bothy-Gateway": token}
        if data is not None:
            headers["Content-Type"] = "application/json"
        request = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            # Exporting a large pack can take minutes on a small device.
            with urllib.request.urlopen(request, timeout=600) as response:
                status, raw = int(response.status), response.read(EDITOR_MAX_RESPONSE + 1)
        except urllib.error.HTTPError as exc:
            status, raw = int(exc.code), exc.read(EDITOR_MAX_RESPONSE + 1)
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            self.end_json({"ok": False, "error": f"the Knowledge editor service isn't running: {exc}"}, 502)
            return
        if len(raw) > EDITOR_MAX_RESPONSE:
            self.end_json({"ok": False, "error": "upstream response was too large"}, 502)
            return
        try:
            payload = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            payload = {"ok": False, "error": raw.decode("utf-8", "replace")[:500]}
        self.end_json(payload if isinstance(payload, dict) else {"ok": False}, status)

    def knowledge_media(self, method: str) -> None:
        path = urlsplit(self.path).path.rstrip("/")
        route = next((r for r in KNOWLEDGE_MEDIA_ROUTES if r[0] == method and r[1].fullmatch(path)), None)
        if route is None:
            self.end_json({"ok": False, "error": "route or method is not allowed"}, 404)
            return
        _, _, max_body, allowed, rate = route
        if self.authenticate(csrf=True) is None:
            return
        ok, wait = LIMITER.allow(self.client_ip(), method + " " + route[1].pattern, rate)
        if not ok:
            self.end_json({"ok": False, "error": f"rate limit exceeded; retry in {wait} seconds", "retry_after": wait}, 429, [("Retry-After", str(wait))])
            return
        try:
            length = int(self.headers.get("Content-Length", "0") or "0")
        except ValueError:
            length = -1
        if length < 0 or length > max_body:
            self.end_json({"ok": False, "error": "request body is too large"}, 413)
            return
        try:
            token = UPSTREAM_SECRETS.get("knowledge_media")
        except KeyError:
            self.end_json({"ok": False, "error": "Knowledge Media isn't set up for the Settings gateway yet. Run the Bothy installer again."}, 503)
            return
        data = self.rfile.read(length) if length else None
        query = parse_qs(urlsplit(self.path).query)
        params = {key: query[key][0] for key in allowed if query.get(key)}
        url = KNOWLEDGE_MEDIA + path.replace("/api/knowledge-media/", "/api/", 1) + ("?" + urlencode(params) if params else "")
        headers = {"Accept": "application/json", "X-Bothy-Gateway": token}
        if data is not None:
            headers["Content-Type"] = self.headers.get("Content-Type", "application/octet-stream")
        request = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            # A scan of a large folder takes a while on a small device.
            with urllib.request.urlopen(request, timeout=150) as response:
                status, raw = int(response.status), response.read(MAX_RESPONSE + 1)
        except urllib.error.HTTPError as exc:
            status, raw = int(exc.code), exc.read(MAX_RESPONSE + 1)
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            self.end_json({"ok": False, "error": f"the Knowledge Media service isn't running: {exc}"}, 502)
            return
        if len(raw) > MAX_RESPONSE:
            self.end_json({"ok": False, "error": "upstream response was too large"}, 502)
            return
        try:
            payload = json.loads(raw.decode("utf-8")) if raw else {"ok": 200 <= status < 300}
        except (UnicodeDecodeError, ValueError):
            payload = {"ok": False, "error": raw.decode("utf-8", "replace")[:500]}
        self.end_json(payload if isinstance(payload, dict) else {"ok": 200 <= status < 300}, status)

    def upload(self, path: str) -> None:
        upstream, secret, allowed = UPLOADS[path]
        if self.authenticate(csrf=True) is None:
            return
        ok, wait = LIMITER.allow(self.client_ip(), path, UPLOAD_RATE)
        if not ok:
            self.end_json({"ok": False, "error": f"rate limit exceeded; retry in {wait} seconds", "retry_after": wait}, 429, [("Retry-After", str(wait))])
            return
        try:
            length = int(self.headers.get("Content-Length", "-1"))
        except ValueError:
            length = -1
        checking = parse_qs(urlsplit(self.path).query).get("check") == ["1"]
        if checking and length < 0 and "Transfer-Encoding" not in self.headers:
            length = 0  # a check has no body; some clients leave out Content-Length then
        if length < 0 or (length == 0 and not checking) or (checking and length):
            self.end_json({"ok": False, "error": "Content-Length is required"}, 411)
            return
        if length > UPLOAD_MAX:
            self.end_json({"ok": False, "error": "the file is larger than 64 GB"}, 413)
            return
        try:
            token = UPSTREAM_SECRETS.get(secret)
        except KeyError:
            self.end_json({"ok": False, "error": "Uploads aren't set up on this device yet. Run the Bothy installer again."}, 503)
            return
        query = parse_qs(urlsplit(self.path).query)
        params = {key: query[key][0] for key in allowed if query.get(key)}
        target = urlsplit(upstream)
        connection = http.client.HTTPConnection(target.hostname, target.port, timeout=3600)
        try:
            connection.putrequest("PUT", target.path + "?" + urlencode(params))
            connection.putheader("Content-Length", str(length))
            connection.putheader("Content-Type", "application/octet-stream")
            connection.putheader("X-Bothy-Gateway", token)
            connection.endheaders()
            remaining = length
            while remaining:
                chunk = self.rfile.read(min(UPLOAD_CHUNK, remaining))
                if not chunk:
                    # The browser stopped sending (cancelled, connection lost): the service drops the partial file.
                    connection.close()
                    self.end_json({"ok": False, "error": "the upload stopped before the whole file arrived"}, 400)
                    return
                try:
                    connection.send(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    break
                remaining -= len(chunk)
                # The service may refuse the file before reading all of it (a bad name or type, no space): it
                # answers at once, and that answer is what the person should see. Stop sending and pass it on.
                if remaining and select.select([connection.sock], [], [], 0)[0]:
                    break
            response = connection.getresponse()
            status, raw = int(response.status), response.read(MAX_RESPONSE + 1)
        except (OSError, http.client.HTTPException) as exc:
            self.end_json({"ok": False, "error": f"upstream service unavailable: {exc}"}, 502)
            return
        finally:
            connection.close()
        if remaining:
            # Refused early: take in a little more of what the browser is still sending, so nginx can deliver the
            # answer instead of a broken connection. (The page asks with check=1 first, so this is rare.)
            try:
                self.connection.settimeout(5)
                left = min(remaining, 64 * 1024 * 1024)
                while left > 0:
                    chunk = self.rfile.read(min(UPLOAD_CHUNK, left))
                    if not chunk:
                        break
                    left -= len(chunk)
            except OSError:
                pass
        try:
            payload = json.loads(raw.decode("utf-8")) if raw and len(raw) <= MAX_RESPONSE else {"ok": 200 <= status < 300}
        except (UnicodeDecodeError, ValueError):
            payload = {"ok": 200 <= status < 300, "error": raw.decode("utf-8", "replace")[:500]}
        self.end_json(payload if isinstance(payload, dict) else {"ok": 200 <= status < 300}, status)

    def do_PUT(self) -> None:
        if not self.proxy_ok():
            self.end_json({"ok": False, "error": "dashboard proxy required"}, 403)
            return
        path = urlsplit(self.path).path.rstrip("/") or "/"
        if path in UPLOADS:
            self.upload(path)
        elif path.startswith("/api/knowledge-media/"):
            self.knowledge_media("PUT")
        else:
            self.end_json({"ok": False, "error": "route or method is not allowed"}, 404)

    def do_DELETE(self) -> None:
        if not self.proxy_ok():
            self.end_json({"ok": False, "error": "dashboard proxy required"}, 403)
            return
        self.knowledge_media("DELETE")

    def do_OPTIONS(self) -> None:
        if not self.proxy_ok():
            self.end_json({"ok": False, "error": "dashboard proxy required"}, 403)
            return
        self.end_json({"ok": True}, 204)

    def do_HEAD(self) -> None:
        self.dispatch("GET")

    def do_GET(self) -> None:
        self.dispatch("GET")

    def do_POST(self) -> None:
        self.dispatch("POST")


if __name__ == "__main__":
    if not SECURITY_PATH.is_file():
        raise SystemExit(f"Settings security configuration is missing: {SECURITY_PATH}")
    if not UPSTREAM_SECRETS_PATH.is_file():
        raise SystemExit(f"Upstream secret configuration is missing: {UPSTREAM_SECRETS_PATH}")
    UPSTREAM_SECRETS.load()
    server = GatewayServer((HOST, PORT), Handler)
    print(f"Bothy API gateway v{VERSION} listening on {HOST}:{PORT}", flush=True)
    server.serve_forever()
