#!/usr/bin/env python3
"""Lightweight persistent editor API for the Cyberdeck Knowledge Hub."""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import mimetypes
import os
import re
import shutil
import socket
import sys
import tarfile
import tempfile
import threading
import urllib.parse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

sys.path.insert(0, "/usr/local/lib/cyberdeck")
import cyberdeck_conf  # noqa: E402  (deck settings: content folder, desktop user)

SERVICE_NAME = "cyberdeck-knowledge-editor"
VERSION = "1.0"
ENTITY_RE = re.compile(r"^[A-Za-z0-9:_./-]{1,180}$")
FIELD_RE = re.compile(r"^[A-Za-z0-9_.-]{1,180}$")
SAFE_NAME_RE = re.compile(r"[^A-Za-z0-9._-]+")
ALLOWED_LANGS = {"en", "de"}
ALLOWED_FITS = {"contain", "cover"}
MAX_JSON_BYTES = 1024 * 1024


def utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def empty_state() -> dict[str, Any]:
    return {"schemaVersion": 1, "updated": utc_now(), "text": {}, "images": {}}


class Store:
    def __init__(self, root: Path, max_image_bytes: int) -> None:
        self.root = root
        self.images_root = root / "images"
        self.backups_root = root / "backups"
        self.state_path = root / "overrides.json"
        self.max_image_bytes = max_image_bytes
        self.lock = threading.RLock()
        self.ensure_layout()

    def ensure_layout(self) -> None:
        self.root.mkdir(parents=True, exist_ok=True)
        self.images_root.mkdir(parents=True, exist_ok=True)
        self.backups_root.mkdir(parents=True, exist_ok=True)
        if not self.state_path.exists():
            self._atomic_write(empty_state(), make_backup=False)

    def self_test(self) -> None:
        self.ensure_layout()
        probe = self.root / ".editor-self-test"
        probe.write_text("ok\n", encoding="utf-8")
        probe.unlink()
        self.load()

    def load(self) -> dict[str, Any]:
        with self.lock:
            try:
                data = json.loads(self.state_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                data = empty_state()
                self._atomic_write(data, make_backup=False)
            if not isinstance(data, dict):
                data = empty_state()
            data.setdefault("schemaVersion", 1)
            data.setdefault("updated", utc_now())
            if not isinstance(data.get("text"), dict):
                data["text"] = {}
            if not isinstance(data.get("images"), dict):
                data["images"] = {}
            return data

    def _backup_current(self) -> None:
        if not self.state_path.exists():
            return
        stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        destination = self.backups_root / f"overrides-{stamp}-{os.getpid()}.json"
        try:
            shutil.copy2(self.state_path, destination)
            backups = sorted(self.backups_root.glob("overrides-*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
            for old in backups[20:]:
                old.unlink(missing_ok=True)
        except OSError:
            pass

    def _atomic_write(self, data: dict[str, Any], make_backup: bool = True) -> None:
        if make_backup:
            self._backup_current()
        data["schemaVersion"] = 1
        data["updated"] = utc_now()
        tmp = self.state_path.with_suffix(f".tmp-{os.getpid()}-{threading.get_ident()}")
        payload = json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
        with tmp.open("w", encoding="utf-8") as handle:
            handle.write(payload)
            handle.flush()
            try:
                os.fsync(handle.fileno())
            except OSError:
                pass
        os.replace(tmp, self.state_path)

    def save_text(self, entity: str, field: str, lang: str, value: str) -> dict[str, Any]:
        validate_entity_field(entity, field)
        if lang not in ALLOWED_LANGS:
            raise ValueError("Unsupported language")
        if len(value) > 12000:
            raise ValueError("Text field is too long")
        with self.lock:
            state = self.load()
            entity_map = state["text"].setdefault(entity, {})
            field_map = entity_map.setdefault(field, {})
            field_map[lang] = value
            self._atomic_write(state)
            return state

    def save_image(self, entity: str, field: str, filename: str, mime: str, payload: bytes, fit: str = "contain") -> tuple[dict[str, Any], dict[str, Any]]:
        validate_entity_field(entity, field)
        if fit not in ALLOWED_FITS:
            fit = "contain"
        if not payload:
            raise ValueError("Image upload is empty")
        if len(payload) > self.max_image_bytes:
            raise ValueError(f"Image exceeds the {self.max_image_bytes // (1024 * 1024)} MiB limit")
        detected_mime, extension = detect_image(payload)
        if mime and mime.split(";", 1)[0].strip().lower() not in {detected_mime, "application/octet-stream"}:
            raise ValueError("Image content does not match its MIME type")
        entity_slug = slug(entity, 120)
        field_slug = slug(field, 100)
        digest = hashlib.sha256(payload).hexdigest()[:16]
        relative = Path("images") / entity_slug / f"{field_slug}-{digest}{extension}"
        destination = self.root / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        tmp = destination.with_suffix(destination.suffix + f".tmp-{os.getpid()}")
        with tmp.open("wb") as handle:
            handle.write(payload)
            handle.flush()
            try:
                os.fsync(handle.fileno())
            except OSError:
                pass
        os.replace(tmp, destination)
        record = {
            "path": relative.as_posix(),
            "url": "/files/" + relative.as_posix(),
            "mime": detected_mime,
            "size": len(payload),
            "originalName": sanitize_filename(filename),
            "fit": fit,
            "updated": utc_now(),
        }
        with self.lock:
            state = self.load()
            previous = state["images"].setdefault(entity, {}).get(field)
            state["images"].setdefault(entity, {})[field] = record
            self._atomic_write(state)
            self._remove_unreferenced(previous, state)
            return state, record

    def update_image_meta(self, entity: str, field: str, fit: str) -> dict[str, Any]:
        validate_entity_field(entity, field)
        if fit not in ALLOWED_FITS:
            raise ValueError("Unsupported image fit")
        with self.lock:
            state = self.load()
            record = state.get("images", {}).get(entity, {}).get(field)
            if not isinstance(record, dict):
                raise KeyError("Image override not found")
            record["fit"] = fit
            record["updated"] = utc_now()
            self._atomic_write(state)
            return state

    def remove(self, entity: str, field: str, kind: str, lang: str | None = None) -> dict[str, Any]:
        validate_entity_field(entity, field)
        with self.lock:
            state = self.load()
            removed_image: dict[str, Any] | None = None
            if kind == "text":
                if lang not in ALLOWED_LANGS:
                    raise ValueError("Unsupported language")
                entity_map = state.get("text", {}).get(entity, {})
                field_map = entity_map.get(field, {})
                if isinstance(field_map, dict):
                    field_map.pop(lang, None)
                    if not field_map:
                        entity_map.pop(field, None)
                if not entity_map:
                    state.get("text", {}).pop(entity, None)
            elif kind == "image":
                entity_map = state.get("images", {}).get(entity, {})
                removed_image = entity_map.pop(field, None)
                if not entity_map:
                    state.get("images", {}).pop(entity, None)
            else:
                raise ValueError("Unsupported override kind")
            self._atomic_write(state)
            self._remove_unreferenced(removed_image, state)
            return state

    def reset_entity(self, entity: str) -> dict[str, Any]:
        if not ENTITY_RE.fullmatch(entity):
            raise ValueError("Invalid entity")
        with self.lock:
            state = self.load()
            removed = list((state.get("images", {}).pop(entity, {}) or {}).values())
            state.get("text", {}).pop(entity, None)
            self._atomic_write(state)
            for record in removed:
                self._remove_unreferenced(record, state)
            return state

    def _remove_unreferenced(self, record: Any, state: dict[str, Any]) -> None:
        if not isinstance(record, dict) or not isinstance(record.get("path"), str):
            return
        candidate = record["path"]
        for entity_map in state.get("images", {}).values():
            if not isinstance(entity_map, dict):
                continue
            for existing in entity_map.values():
                if isinstance(existing, dict) and existing.get("path") == candidate:
                    return
        full = (self.root / candidate).resolve()
        try:
            full.relative_to(self.images_root.resolve())
        except ValueError:
            return
        try:
            full.unlink(missing_ok=True)
            parent = full.parent
            while parent != self.images_root and parent.exists():
                try:
                    parent.rmdir()
                except OSError:
                    break
                parent = parent.parent
        except OSError:
            pass


def validate_entity_field(entity: str, field: str) -> None:
    if not ENTITY_RE.fullmatch(entity):
        raise ValueError("Invalid entity")
    if not FIELD_RE.fullmatch(field):
        raise ValueError("Invalid field")


def slug(value: str, limit: int) -> str:
    cleaned = SAFE_NAME_RE.sub("-", value.strip()).strip("-._")
    if not cleaned:
        cleaned = "item"
    return cleaned[:limit]


def sanitize_filename(value: str) -> str:
    value = Path(value or "image").name.replace("\x00", "")
    return value[:180] or "image"


def detect_image(payload: bytes) -> tuple[str, str]:
    if payload.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", ".png"
    if payload.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", ".jpg"
    if len(payload) >= 12 and payload[:4] == b"RIFF" and payload[8:12] == b"WEBP":
        return "image/webp", ".webp"
    if payload.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif", ".gif"
    raise ValueError("Only PNG, JPEG, WebP, and GIF images are accepted")


class EditorServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address: tuple[str, int], handler: type[BaseHTTPRequestHandler], store: Store):
        super().__init__(address, handler)
        self.store = store


class Handler(BaseHTTPRequestHandler):
    server_version = "CyberdeckKnowledgeEditor/1.0"
    protocol_version = "HTTP/1.1"

    @property
    def store(self) -> Store:
        return self.server.store  # type: ignore[attr-defined]

    def log_message(self, fmt: str, *args: Any) -> None:
        sys.stderr.write("%s - - [%s] %s\n" % (self.address_string(), self.log_date_time_string(), fmt % args))

    def end_headers(self) -> None:
        origin = self.headers.get("Origin")
        if origin and self._origin_allowed(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_OPTIONS(self) -> None:
        origin = self.headers.get("Origin")
        if origin and not self._origin_allowed(origin):
            self.send_error(HTTPStatus.FORBIDDEN)
            return
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-File-Name, X-Image-Fit")
        self.send_header("Access-Control-Max-Age", "600")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        if parsed.path == "/api/health":
            state = self.store.load()
            free = shutil.disk_usage(self.store.root).free
            text_count = sum(len(fields) for fields in state.get("text", {}).values() if isinstance(fields, dict))
            image_count = sum(len(fields) for fields in state.get("images", {}).values() if isinstance(fields, dict))
            self._json({"ok": True, "service": SERVICE_NAME, "version": VERSION, "textOverrides": text_count, "imageOverrides": image_count, "freeBytes": free})
            return
        if parsed.path == "/api/state":
            self._json(self.store.load())
            return
        if parsed.path == "/api/export":
            payload = (json.dumps(self.store.load(), ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode("utf-8")
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Disposition", 'attachment; filename="knowledge-editor-overrides.json"')
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        if parsed.path == "/api/export-bundle":
            self._export_bundle()
            return
        if parsed.path.startswith("/files/"):
            self._serve_file(parsed.path[len("/files/"):])
            return
        self.send_error(HTTPStatus.NOT_FOUND)

    def do_POST(self) -> None:
        if not self._write_allowed():
            return
        parsed = urllib.parse.urlsplit(self.path)
        try:
            if parsed.path == "/api/text":
                body = self._read_json()
                state = self.store.save_text(str(body.get("entity", "")), str(body.get("field", "")), str(body.get("lang", "")), str(body.get("value", "")))
                self._json({"ok": True, "state": state})
                return
            if parsed.path == "/api/image":
                query = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
                entity = first(query, "entity")
                field = first(query, "field")
                fit = first(query, "fit") or self.headers.get("X-Image-Fit") or "contain"
                filename = urllib.parse.unquote(self.headers.get("X-File-Name") or "image")
                mime = self.headers.get("Content-Type") or "application/octet-stream"
                payload = self._read_bytes(self.store.max_image_bytes)
                state, record = self.store.save_image(entity, field, filename, mime, payload, fit)
                self._json({"ok": True, "state": state, "record": record})
                return
            if parsed.path == "/api/image-meta":
                body = self._read_json()
                state = self.store.update_image_meta(str(body.get("entity", "")), str(body.get("field", "")), str(body.get("fit", "")))
                self._json({"ok": True, "state": state})
                return
            if parsed.path == "/api/remove":
                body = self._read_json()
                state = self.store.remove(str(body.get("entity", "")), str(body.get("field", "")), str(body.get("kind", "")), str(body.get("lang")) if body.get("lang") is not None else None)
                self._json({"ok": True, "state": state})
                return
            if parsed.path == "/api/reset-entity":
                body = self._read_json()
                state = self.store.reset_entity(str(body.get("entity", "")))
                self._json({"ok": True, "state": state})
                return
        except KeyError as exc:
            self._json({"ok": False, "error": str(exc)}, status=HTTPStatus.NOT_FOUND)
            return
        except (ValueError, json.JSONDecodeError) as exc:
            self._json({"ok": False, "error": str(exc)}, status=HTTPStatus.BAD_REQUEST)
            return
        except OSError as exc:
            self._json({"ok": False, "error": f"Storage error: {exc}"}, status=HTTPStatus.INTERNAL_SERVER_ERROR)
            return
        self.send_error(HTTPStatus.NOT_FOUND)

    def do_DELETE(self) -> None:
        if not self._write_allowed():
            return
        parsed = urllib.parse.urlsplit(self.path)
        if parsed.path != "/api/remove":
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        query = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
        try:
            state = self.store.remove(first(query, "entity"), first(query, "field"), first(query, "kind"), first(query, "lang") or None)
            self._json({"ok": True, "state": state})
        except (ValueError, KeyError) as exc:
            self._json({"ok": False, "error": str(exc)}, status=HTTPStatus.BAD_REQUEST)

    def _write_allowed(self) -> bool:
        origin = self.headers.get("Origin")
        if not origin or not self._origin_allowed(origin):
            self._json({"ok": False, "error": "A matching local browser origin is required"}, status=HTTPStatus.FORBIDDEN)
            return False
        return True

    def _origin_allowed(self, origin: str) -> bool:
        try:
            origin_parts = urllib.parse.urlsplit(origin)
            host_header = self.headers.get("Host", "")
            request_host = host_header.rsplit(":", 1)[0].strip("[]").lower()
            origin_host = (origin_parts.hostname or "").lower()
            if origin_parts.scheme not in {"http", "https"}:
                return False
            if not origin_host:
                return False
            return origin_host == request_host or origin_host in {"localhost", "127.0.0.1", "::1"}
        except Exception:
            return False

    def _read_json(self) -> dict[str, Any]:
        payload = self._read_bytes(MAX_JSON_BYTES)
        data = json.loads(payload.decode("utf-8"))
        if not isinstance(data, dict):
            raise ValueError("JSON object expected")
        return data

    def _read_bytes(self, maximum: int) -> bytes:
        raw_length = self.headers.get("Content-Length")
        if raw_length is None:
            raise ValueError("Content-Length is required")
        try:
            length = int(raw_length)
        except ValueError as exc:
            raise ValueError("Invalid Content-Length") from exc
        if length < 0 or length > maximum:
            raise ValueError("Request body is too large")
        payload = self.rfile.read(length)
        if len(payload) != length:
            raise ValueError("Incomplete request body")
        return payload

    def _serve_file(self, relative_raw: str) -> None:
        relative = urllib.parse.unquote(relative_raw).lstrip("/")
        candidate = (self.store.root / relative).resolve()
        try:
            candidate.relative_to(self.store.images_root.resolve())
        except ValueError:
            self.send_error(HTTPStatus.FORBIDDEN)
            return
        if not candidate.is_file():
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        mime = mimetypes.guess_type(candidate.name)[0] or "application/octet-stream"
        stat = candidate.stat()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(stat.st_size))
        self.send_header("Cache-Control", "private, max-age=60")
        self.end_headers()
        with candidate.open("rb") as handle:
            shutil.copyfileobj(handle, self.wfile, length=64 * 1024)

    def _export_bundle(self) -> None:
        stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        temp_path: Path | None = None
        try:
            with tempfile.NamedTemporaryFile(prefix="knowledge-editor-", suffix=".tar.gz", dir=self.store.root, delete=False) as handle:
                temp_path = Path(handle.name)
            with tarfile.open(temp_path, "w:gz") as archive:
                if self.store.state_path.exists():
                    archive.add(self.store.state_path, arcname="knowledge-editor/overrides.json", recursive=False)
                if self.store.images_root.exists():
                    archive.add(self.store.images_root, arcname="knowledge-editor/images", recursive=True)
            stat = temp_path.stat()
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "application/gzip")
            self.send_header("Content-Disposition", f'attachment; filename="knowledge-editor-backup-{stamp}.tar.gz"')
            self.send_header("Content-Length", str(stat.st_size))
            self.end_headers()
            with temp_path.open("rb") as source:
                shutil.copyfileobj(source, self.wfile, length=128 * 1024)
        except BrokenPipeError:
            pass
        except OSError as exc:
            if not self.wfile.closed:
                self._json({"ok": False, "error": f"Backup failed: {exc}"}, status=HTTPStatus.INTERNAL_SERVER_ERROR)
        finally:
            if temp_path is not None:
                try:
                    temp_path.unlink(missing_ok=True)
                except OSError:
                    pass

    def _json(self, data: Any, status: HTTPStatus = HTTPStatus.OK) -> None:
        payload = (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        try:
            self.wfile.write(payload)
        except BrokenPipeError:
            pass


def first(query: dict[str, list[str]], key: str) -> str:
    values = query.get(key)
    return values[0] if values else ""


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    root = Path(os.environ.get("KNOWLEDGE_EDITOR_ROOT", cyberdeck_conf.content("knowledge/editor")))
    bind = os.environ.get("KNOWLEDGE_EDITOR_BIND", "0.0.0.0")
    try:
        port = int(os.environ.get("KNOWLEDGE_EDITOR_PORT", "8100"))
        max_image_bytes = int(os.environ.get("KNOWLEDGE_EDITOR_MAX_IMAGE_BYTES", str(20 * 1024 * 1024)))
    except ValueError:
        print("Invalid numeric editor configuration", file=sys.stderr)
        return 2
    store = Store(root, max_image_bytes)
    if args.self_test:
        store.self_test()
        print("ok")
        return 0
    server = EditorServer((bind, port), Handler, store)
    print(f"{SERVICE_NAME} {VERSION} listening on {bind}:{port}", flush=True)
    try:
        server.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
