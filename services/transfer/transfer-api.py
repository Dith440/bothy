#!/usr/bin/env python3
# BOTHY_RELEASE8C_TRANSFER_USB_STANDALONE_V1
# BOTHY_RELEASE8C1_EXCHANGE_HOTSPOT_V1
# BOTHY_RELEASE8C2_HOTSPOT_UI_FIX_V1
"""Trusted-LAN file exchange and removable-media staging service.

The service never activates content in protected Bothy data stores. Imported
bundle items are copied into /data/bothy-imports for deliberate review.
"""
from __future__ import annotations

import hashlib
import io
import json
import mimetypes
import os
import re
import shutil
import sys
import threading
import time
import unicodedata
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, quote, unquote, urlsplit

sys.path.insert(0, "/usr/local/lib/bothy")
import bothy_conf  # noqa: E402  (deck settings: content folder, desktop user)

VERSION = "1.2.1"
HOST = os.environ.get("BOTHY_TRANSFER_HOST", "127.0.0.1")
PORT = int(os.environ.get("BOTHY_TRANSFER_PORT", "8102"))
PROXY_MARKER = os.environ.get("BOTHY_TRANSFER_PROXY_MARKER", "bothy-transfer-v1")
DATA_ROOT = Path(os.environ.get("BOTHY_TRANSFER_ROOT", bothy_conf.content("bothy-transfer")))
IMPORT_ROOT = Path(os.environ.get("BOTHY_IMPORT_ROOT", bothy_conf.content("bothy-imports")))
INBOX_ROOT = DATA_ROOT / "inbox"
TRASH_ROOT = DATA_ROOT / "trash"
JOBS_ROOT = DATA_ROOT / "jobs"
MAX_UPLOAD = int(os.environ.get("BOTHY_TRANSFER_MAX_UPLOAD", str(2 * 1024**3)))
MAX_JSON = 256 * 1024
MAX_ITEMS = 500
MOUNT_ROOTS = tuple(
    Path(value).resolve()
    for value in os.environ.get(
        # where bothy-usb-automount and the desktop mount the desktop user's USB drives
        "BOTHY_TRANSFER_MOUNT_ROOTS", f"/media/{bothy_conf.USER}:/run/media/{bothy_conf.USER}:/mnt"
    ).split(":")
    if value.strip()
)
ALLOWED_KINDS = {
    "release", "zim", "pmtiles", "pdf", "model", "media", "config", "backup", "other"
}
ID_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$")
HEX_RE = re.compile(r"^[0-9a-fA-F]{64}$")
JOBS: dict[str, dict[str, Any]] = {}
JOB_LOCK = threading.RLock()
MAX_QR_TEXT = 1024
VENDOR_ROOT = Path(__file__).resolve().parent / "vendor"
if VENDOR_ROOT.is_dir():
    sys.path.insert(0, str(VENDOR_ROOT))
try:
    import qrcode  # type: ignore
    import qrcode.image.svg  # type: ignore
except Exception:  # pragma: no cover - installation checker verifies this path
    qrcode = None


def qr_svg(text: str) -> bytes:
    value = str(text or "")
    if not value or len(value.encode("utf-8")) > MAX_QR_TEXT:
        raise ValueError("QR text must contain between 1 and 1024 UTF-8 bytes")
    if qrcode is None:
        raise RuntimeError("bundled QR generator is unavailable")
    image = qrcode.make(
        value,
        image_factory=qrcode.image.svg.SvgPathImage,
        box_size=8,
        border=4,
    )
    raw = image.to_string(encoding="unicode")
    # SvgPathImage is transparent by design. Keep the modules near-black while leaving the SVG background transparent.
    # The dashboard places it on a translucent mint plate instead of a bright
    # white square, preserving scanner contrast without the old glare.
    raw = raw.replace('fill="#000000"', 'fill="#02110f"', 1)
    raw = raw.replace('<svg ', '<svg shape-rendering="crispEdges" ', 1)
    return raw.encode("utf-8")


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def ensure_dirs() -> None:
    for path in (DATA_ROOT, INBOX_ROOT, TRASH_ROOT, JOBS_ROOT, IMPORT_ROOT):
        path.mkdir(parents=True, exist_ok=True)


def cleanup_stale_partials() -> None:
    cutoff = time.time() - 24 * 60 * 60
    for root in (INBOX_ROOT, IMPORT_ROOT):
        if not root.is_dir():
            continue
        for path in root.glob(".*.partial"):
            try:
                if path.is_dir() and path.stat().st_mtime < cutoff:
                    shutil.rmtree(path, ignore_errors=True)
            except OSError:
                continue


def json_bytes(value: Any) -> bytes:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def sha256_file(path: Path, progress: Any | None = None) -> str:
    digest = hashlib.sha256()
    total = 0
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
            total += len(chunk)
            if progress:
                progress(total)
    return digest.hexdigest()


def clean_name(value: str, fallback: str = "file") -> str:
    value = unicodedata.normalize("NFKC", str(value or ""))
    value = "".join(ch for ch in value if ch >= " " and ch not in "\x7f")
    value = value.replace("/", "_").replace("\\", "_").strip().strip(".")
    value = re.sub(r"\s+", " ", value)
    value = re.sub(r"[^\w .()+,@#%&'\[\]-]", "_", value, flags=re.UNICODE)
    value = value[:180].strip()
    return value if value not in {"", ".", ".."} else fallback


def clean_id(value: str) -> str:
    value = str(value or "")
    if not ID_RE.fullmatch(value):
        raise ValueError("invalid identifier")
    return value


def item_dir(base: Path, item_id: str) -> Path:
    return base / clean_id(item_id)


def safe_relative(base: Path, relative: str) -> Path:
    raw = str(relative or "").replace("\\", "/")
    if raw.startswith("/") or "\x00" in raw:
        raise ValueError("absolute or invalid path")
    parts = [part for part in raw.split("/") if part not in {"", "."}]
    if not parts or any(part == ".." for part in parts):
        raise ValueError("path traversal rejected")
    target = (base / Path(*parts)).resolve()
    base_resolved = base.resolve()
    if target == base_resolved or base_resolved not in target.parents:
        raise ValueError("path escapes allowed root")
    return target


def read_json(path: Path, default: Any = None) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def write_json_atomic(
    path: Path, value: Any, mode: int = 0o600, *, strict_mode: bool = True
) -> None:
    """Write JSON atomically.

    Removable FAT/exFAT media can reject chmod even though writes are valid, so
    portable USB manifests can opt out of strict permission enforcement.
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    with temp.open("xb") as handle:
        handle.write(json_bytes(value))
        handle.flush()
        os.fsync(handle.fileno())
    try:
        os.chmod(temp, mode)
    except OSError:
        if strict_mode:
            temp.unlink(missing_ok=True)
            raise
    os.replace(temp, path)
    try:
        directory_fd = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)
    except OSError:
        # Some removable filesystems do not support directory fsync.
        pass


def load_item(base: Path, item_id: str) -> tuple[Path, dict[str, Any], Path]:
    directory = item_dir(base, item_id)
    meta = read_json(directory / "metadata.json")
    if not isinstance(meta, dict) or meta.get("id") != item_id:
        raise FileNotFoundError(item_id)
    stored = directory / "content"
    if not stored.is_file():
        raise FileNotFoundError(item_id)
    return directory, meta, stored


def list_items(base: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    if not base.is_dir():
        return rows
    for directory in base.iterdir():
        if not directory.is_dir() or not ID_RE.fullmatch(directory.name):
            continue
        meta = read_json(directory / "metadata.json")
        content = directory / "content"
        if not isinstance(meta, dict) or not content.is_file():
            continue
        # Keep export downloads at their existing URLs and show deleted exports in Files Trash.
        if base == INBOX_ROOT and (meta.get("purpose") == "pack-export" or meta.get("client") == "Knowledge editor"):
            continue
        row = dict(meta)
        row["size"] = content.stat().st_size
        rows.append(row)
    rows.sort(key=lambda item: str(item.get("created_utc") or ""), reverse=True)
    return rows[:MAX_ITEMS]


def human_fs(path: Path) -> dict[str, Any]:
    usage = shutil.disk_usage(path)
    return {
        "free": usage.free,
        "free_gb": round(usage.free / 1024**3, 1),
        "total": usage.total,
        "total_gb": round(usage.total / 1024**3, 1),
    }


@dataclass(frozen=True)
class Mount:
    id: str
    path: Path
    label: str
    writable: bool
    device: int
    free: int
    total: int
    fs_type: str = ""

    def json(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "path": str(self.path),
            "label": self.label,
            "writable": self.writable,
            "free": self.free,
            "free_gb": round(self.free / 1024**3, 1),
            "total": self.total,
            "total_gb": round(self.total / 1024**3, 1),
            "fs_type": self.fs_type,
        }


def _unescape_mount(value: str) -> str:
    return (
        value.replace("\\040", " ")
        .replace("\\011", "\t")
        .replace("\\012", "\n")
        .replace("\\134", "\\")
    )


def discover_mounts() -> list[Mount]:
    root_dev = os.stat("/").st_dev
    try:
        data_dev = os.stat(bothy_conf.CONTENT).st_dev
    except OSError:
        data_dev = root_dev
    candidates: dict[str, tuple[Path, str, bool]] = {}
    try:
        lines = Path("/proc/self/mountinfo").read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        lines = []
    for line in lines:
        parts = line.split()
        if len(parts) < 10 or "-" not in parts:
            continue
        separator = parts.index("-")
        if separator + 2 >= len(parts):
            continue
        point = Path(_unescape_mount(parts[4])).resolve()
        if any(point == root or root in point.parents for root in MOUNT_ROOTS):
            options = set(parts[5].split(","))
            candidates[str(point)] = (point, parts[separator + 1], "ro" not in options)
    for root in MOUNT_ROOTS:
        if root.is_dir():
            for child in root.iterdir():
                if child.is_dir():
                    point = child.resolve()
                    candidates.setdefault(str(point), (point, "", True))
    rows: list[Mount] = []
    for point, fs_type, mount_writable in candidates.values():
        try:
            stat = point.stat()
            if stat.st_dev in {root_dev, data_dev}:
                continue
            usage = shutil.disk_usage(point)
            writable = mount_writable and os.access(point, os.R_OK | os.X_OK | os.W_OK)
            digest = hashlib.sha256(str(point).encode()).hexdigest()[:16]
            rows.append(Mount(digest, point, point.name or str(point), writable, stat.st_dev, usage.free, usage.total, fs_type))
        except OSError:
            continue
    rows.sort(key=lambda item: item.label.lower())
    return rows


def resolve_mount(mount_id: str, require_write: bool = False) -> Mount:
    for mount in discover_mounts():
        if mount.id == mount_id:
            if require_write and not mount.writable:
                raise PermissionError("selected device is read-only")
            return mount
    raise FileNotFoundError("removable device is unavailable")


def validate_manifest(path: Path, mount_root: Path) -> dict[str, Any]:
    raw = read_json(path)
    if not isinstance(raw, dict) or raw.get("schema") != 1:
        raise ValueError("unsupported or invalid bundle manifest")
    bundle_id = clean_name(str(raw.get("bundle_id") or path.parent.name), "bundle")[:80]
    title = clean_name(str(raw.get("title") or bundle_id), bundle_id)
    items_raw = raw.get("items")
    if not isinstance(items_raw, list) or not items_raw or len(items_raw) > MAX_ITEMS:
        raise ValueError("bundle must contain between 1 and 500 items")
    items: list[dict[str, Any]] = []
    seen: set[str] = set()
    bundle_root = path.parent.resolve()
    if mount_root.resolve() != bundle_root and mount_root.resolve() not in bundle_root.parents:
        raise ValueError("manifest is outside the selected device")
    for index, item in enumerate(items_raw):
        if not isinstance(item, dict):
            raise ValueError(f"item {index + 1} is invalid")
        item_id = clean_id(str(item.get("id") or f"item-{index + 1}"))
        if item_id in seen:
            raise ValueError("bundle contains duplicate item identifiers")
        seen.add(item_id)
        relative = str(item.get("path") or "")
        source = safe_relative(bundle_root, relative)
        if not source.is_file():
            raise ValueError(f"bundle file is missing: {relative}")
        expected_size = int(item.get("size") or -1)
        actual_size = source.stat().st_size
        if expected_size != actual_size:
            raise ValueError(f"size mismatch: {relative}")
        digest = str(item.get("sha256") or "").lower()
        if not HEX_RE.fullmatch(digest):
            raise ValueError(f"invalid SHA-256: {relative}")
        kind = str(item.get("kind") or "other").lower()
        if kind not in ALLOWED_KINDS:
            kind = "other"
        items.append({
            "id": item_id,
            "name": clean_name(str(item.get("name") or source.name), source.name),
            "path": relative,
            "kind": kind,
            "size": actual_size,
            "sha256": digest,
        })
    return {
        "schema": 1,
        "bundle_id": bundle_id,
        "title": title,
        "created_utc": str(raw.get("created_utc") or ""),
        "manifest": str(path.relative_to(mount_root)),
        "bundle_root": str(bundle_root),
        "items": items,
        "total_size": sum(item["size"] for item in items),
    }


def scan_manifests(mount: Mount) -> list[dict[str, Any]]:
    paths: list[Path] = []
    root_manifest = mount.path / "bothy-bundle.json"
    if root_manifest.is_file():
        paths.append(root_manifest)
    bundles = mount.path / "BOTHY-BUNDLES"
    if bundles.is_dir():
        for child in sorted(bundles.iterdir(), reverse=True):
            candidate = child / "bothy-bundle.json"
            if child.is_dir() and candidate.is_file():
                paths.append(candidate)
            if len(paths) >= 50:
                break
    rows = []
    for path in paths:
        try:
            manifest = validate_manifest(path, mount.path)
            rows.append({
                "manifest": manifest["manifest"],
                "bundle_id": manifest["bundle_id"],
                "title": manifest["title"],
                "created_utc": manifest["created_utc"],
                "item_count": len(manifest["items"]),
                "total_size": manifest["total_size"],
                "valid": True,
            })
        except Exception as exc:
            rows.append({
                "manifest": str(path.relative_to(mount.path)),
                "bundle_id": path.parent.name,
                "title": path.parent.name,
                "item_count": 0,
                "total_size": 0,
                "valid": False,
                "error": str(exc),
            })
    return rows


def job_update(job_id: str, **changes: Any) -> None:
    with JOB_LOCK:
        job = JOBS[job_id]
        job.update(changes)
        job["updated_utc"] = utc_now()
        write_json_atomic(JOBS_ROOT / f"{job_id}.json", job)


def new_job(kind: str, label: str) -> dict[str, Any]:
    job_id = uuid.uuid4().hex
    job = {
        "id": job_id,
        "kind": kind,
        "label": label,
        "state": "queued",
        "progress": 0,
        "bytes_done": 0,
        "bytes_total": 0,
        "message": "Queued",
        "created_utc": utc_now(),
        "updated_utc": utc_now(),
    }
    with JOB_LOCK:
        JOBS[job_id] = job
        write_json_atomic(JOBS_ROOT / f"{job_id}.json", job)
    return dict(job)


def load_jobs() -> None:
    ensure_dirs()
    with JOB_LOCK:
        for path in JOBS_ROOT.glob("*.json"):
            job = read_json(path)
            if not isinstance(job, dict) or not ID_RE.fullmatch(str(job.get("id") or "")):
                continue
            if job.get("state") in {"queued", "running"}:
                job["state"] = "interrupted"
                job["message"] = "Service restarted before the job completed"
                job["updated_utc"] = utc_now()
                write_json_atomic(path, job)
            JOBS[str(job["id"])] = job


def copy_verified(source: Path, destination: Path, expected: str, expected_size: int, progress: Any) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256()
    copied = 0
    with source.open("rb") as src, destination.open("xb") as dst:
        for chunk in iter(lambda: src.read(1024 * 1024), b""):
            dst.write(chunk)
            digest.update(chunk)
            copied += len(chunk)
            progress(len(chunk))
        dst.flush()
        os.fsync(dst.fileno())
    if copied != expected_size or digest.hexdigest().lower() != expected.lower():
        raise ValueError(f"verification failed for {source.name}")


def run_stage_job(job_id: str, mount_id: str, manifest_rel: str, selected_ids: list[str]) -> None:
    temp: Path | None = None
    try:
        mount = resolve_mount(mount_id)
        manifest_path = safe_relative(mount.path, manifest_rel)
        manifest = validate_manifest(manifest_path, mount.path)
        selected = set(selected_ids)
        items = [item for item in manifest["items"] if not selected or item["id"] in selected]
        if not items:
            raise ValueError("no bundle items were selected")
        total = sum(item["size"] for item in items)
        if total > shutil.disk_usage(IMPORT_ROOT).free - 256 * 1024**2:
            raise ValueError("not enough free storage to stage the selected bundle items")
        destination_name = f"{time.strftime('%Y%m%dT%H%M%SZ', time.gmtime())}-{clean_name(manifest['bundle_id'])[:50]}"
        final = IMPORT_ROOT / destination_name
        suffix = 1
        while final.exists():
            suffix += 1
            final = IMPORT_ROOT / f"{destination_name}-{suffix}"
        temp = IMPORT_ROOT / f".{final.name}.{uuid.uuid4().hex}.partial"
        temp.mkdir(parents=True, mode=0o700)
        done = 0
        job_update(job_id, state="running", bytes_total=total, message="Copying and verifying bundle items")
        def progress(delta: int) -> None:
            nonlocal done
            done += delta
            job_update(job_id, bytes_done=done, progress=int(done * 100 / max(total, 1)))
        bundle_root = manifest_path.parent.resolve()
        staged_items = []
        for item in items:
            source = safe_relative(bundle_root, item["path"])
            name = clean_name(item["name"], source.name)
            relative = Path("files") / item["kind"] / f"{item['id']}-{name}"
            destination = temp / relative
            copy_verified(source, destination, item["sha256"], item["size"], progress)
            staged_items.append({**item, "staged_path": str(relative)})
        staged_manifest = {
            "schema": 1,
            "staged_utc": utc_now(),
            "source_device": mount.label,
            "source_manifest": manifest["manifest"],
            "bundle_id": manifest["bundle_id"],
            "title": manifest["title"],
            "items": staged_items,
            "activation": "not_performed",
            "notice": "Files are staged for review. Protected Bothy data stores were not modified.",
        }
        write_json_atomic(temp / "staged-bundle.json", staged_manifest)
        os.replace(temp, final)
        temp = None
        job_update(job_id, state="completed", progress=100, bytes_done=total, result={"path": str(final), "items": len(items)}, message=f"Staged {len(items)} item(s) for review")
    except Exception as exc:
        if temp and temp.exists():
            shutil.rmtree(temp, ignore_errors=True)
        job_update(job_id, state="failed", message=str(exc))


def unique_export_name(name: str, used: set[str]) -> str:
    candidate = clean_name(name)
    stem, suffix = os.path.splitext(candidate)
    index = 1
    while candidate.casefold() in used:
        index += 1
        candidate = f"{stem}-{index}{suffix}"
    used.add(candidate.casefold())
    return candidate


def run_export_job(job_id: str, mount_id: str, item_ids: list[str], title: str) -> None:
    temp: Path | None = None
    try:
        mount = resolve_mount(mount_id, require_write=True)
        selected = []
        for item_id in item_ids:
            _, meta, content = load_item(INBOX_ROOT, item_id)
            selected.append((meta, content))
        if not selected:
            raise ValueError("no inbox files were selected")
        total = sum(content.stat().st_size for _, content in selected)
        if total + 64 * 1024**2 > mount.free:
            raise ValueError("not enough free space on the selected USB device")
        bundles_root = mount.path / "BOTHY-BUNDLES"
        bundles_root.mkdir(parents=True, exist_ok=True)
        bundle_id = f"{time.strftime('%Y%m%dT%H%M%SZ', time.gmtime())}-inbox-{uuid.uuid4().hex[:6]}"
        final = bundles_root / bundle_id
        temp = bundles_root / f".{bundle_id}.partial"
        temp.mkdir(parents=True, mode=0o700)
        done = 0
        used: set[str] = set()
        manifest_items = []
        job_update(job_id, state="running", bytes_total=total, message="Creating verified USB bundle")
        def progress(delta: int) -> None:
            nonlocal done
            done += delta
            job_update(job_id, bytes_done=done, progress=int(done * 100 / max(total, 1)))
        for meta, content in selected:
            name = unique_export_name(str(meta.get("name") or "file"), used)
            relative = Path("files") / name
            destination = temp / relative
            expected = str(meta.get("sha256") or sha256_file(content))
            size = content.stat().st_size
            copy_verified(content, destination, expected, size, progress)
            manifest_items.append({
                "id": clean_id(str(meta["id"])),
                "name": name,
                "path": str(relative),
                "kind": "other",
                "size": size,
                "sha256": expected,
            })
        manifest = {
            "schema": 1,
            "bundle_id": bundle_id,
            "title": clean_name(title or "Bothy inbox export", "Bothy inbox export"),
            "created_utc": utc_now(),
            "items": manifest_items,
        }
        write_json_atomic(temp / "bothy-bundle.json", manifest, strict_mode=False)
        os.replace(temp, final)
        temp = None
        job_update(job_id, state="completed", progress=100, bytes_done=total, result={"path": str(final), "items": len(manifest_items)}, message=f"USB bundle created with {len(manifest_items)} file(s)")
    except Exception as exc:
        if temp and temp.exists():
            shutil.rmtree(temp, ignore_errors=True)
        job_update(job_id, state="failed", message=str(exc))


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "BothyTransfer/1"

    def log_message(self, fmt: str, *args: object) -> None:
        print(f"transfer-api {self.client_address[0]} {fmt % args}", flush=True)

    def proxy_ok(self) -> bool:
        return self.headers.get("X-Bothy-Proxy", "") == PROXY_MARKER

    def common(self, status: int, content_type: str, length: int, extra: dict[str, str] | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        if extra:
            for key, value in extra.items():
                self.send_header(key, value)
        self.end_headers()

    def send_json(self, status: int, value: Any) -> None:
        body = json_bytes(value)
        self.common(status, "application/json; charset=utf-8", len(body))
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_svg(self, status: int, body: bytes) -> None:
        self.common(status, "image/svg+xml; charset=utf-8", len(body), {
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        })
        if self.command != "HEAD":
            self.wfile.write(body)

    def error_json(self, status: int, message: str) -> None:
        self.send_json(status, {"ok": False, "error": message})

    def read_json(self) -> dict[str, Any]:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as exc:
            raise ValueError("invalid content length") from exc
        if length < 0 or length > MAX_JSON:
            raise ValueError("request body is too large")
        raw = self.rfile.read(length)
        value = json.loads(raw.decode("utf-8") or "{}")
        if not isinstance(value, dict):
            raise ValueError("JSON object required")
        return value

    def route(self) -> str:
        return urlsplit(self.path).path.rstrip("/") or "/"

    def do_OPTIONS(self) -> None:
        if not self.proxy_ok():
            self.error_json(HTTPStatus.FORBIDDEN, "proxy marker required")
            return
        self.common(HTTPStatus.NO_CONTENT, "text/plain", 0)

    def do_HEAD(self) -> None:
        self.do_GET()

    def do_GET(self) -> None:
        if not self.proxy_ok():
            self.error_json(HTTPStatus.FORBIDDEN, "proxy marker required")
            return
        path = self.route()
        try:
            if path in {"/api", "/api/health"}:
                self.send_json(HTTPStatus.OK, {
                    "ok": True, "version": VERSION, "trusted_lan": True, "qr_available": True,
                    "max_upload": MAX_UPLOAD, "storage": human_fs(DATA_ROOT),
                    "inbox_count": len(list_items(INBOX_ROOT)),
                    "trash_count": len(list_items(TRASH_ROOT)),
                    "import_root": str(IMPORT_ROOT),
                })
                return
            if path == "/api/inbox":
                self.send_json(HTTPStatus.OK, {"ok": True, "items": list_items(INBOX_ROOT)})
                return
            if path == "/api/trash":
                self.send_json(HTTPStatus.OK, {"ok": True, "items": list_items(TRASH_ROOT)})
                return
            match = re.fullmatch(r"/api/inbox/([A-Za-z0-9._-]+)/download", path)
            if match:
                self.send_download(match.group(1))
                return
            if path == "/api/usb":
                mounts = discover_mounts()
                self.send_json(HTTPStatus.OK, {"ok": True, "mounts": [{**mount.json(), "bundles": scan_manifests(mount)} for mount in mounts]})
                return
            if path == "/api/jobs":
                with JOB_LOCK:
                    jobs = sorted((dict(job) for job in JOBS.values()), key=lambda job: str(job.get("created_utc") or ""), reverse=True)[:50]
                self.send_json(HTTPStatus.OK, {"ok": True, "jobs": jobs})
                return
            match = re.fullmatch(r"/api/jobs/([A-Za-z0-9._-]+)", path)
            if match:
                with JOB_LOCK:
                    job = JOBS.get(match.group(1))
                if not job:
                    raise FileNotFoundError("job not found")
                self.send_json(HTTPStatus.OK, {"ok": True, "job": job})
                return
            self.error_json(HTTPStatus.NOT_FOUND, "not found")
        except FileNotFoundError as exc:
            self.error_json(HTTPStatus.NOT_FOUND, str(exc))
        except PermissionError as exc:
            self.error_json(HTTPStatus.FORBIDDEN, str(exc))
        except (ValueError, OSError) as exc:
            self.error_json(HTTPStatus.BAD_REQUEST, str(exc))

    def send_download(self, item_id: str) -> None:
        _, meta, content = load_item(INBOX_ROOT, clean_id(item_id))
        size = content.stat().st_size
        start, end = 0, size - 1
        status = HTTPStatus.OK
        range_value = self.headers.get("Range", "")
        if range_value:
            match = re.fullmatch(r"bytes=(\d*)-(\d*)", range_value.strip())
            if not match:
                self.common(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE, "text/plain", 0, {"Content-Range": f"bytes */{size}"})
                return
            left, right = match.groups()
            if left:
                start = int(left)
                end = min(int(right), size - 1) if right else size - 1
            elif right:
                amount = min(int(right), size)
                start = size - amount
            if start < 0 or end < start or start >= size:
                self.common(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE, "text/plain", 0, {"Content-Range": f"bytes */{size}"})
                return
            status = HTTPStatus.PARTIAL_CONTENT
        length = max(0, end - start + 1)
        name = clean_name(str(meta.get("name") or "download"))
        ctype = mimetypes.guess_type(name)[0] or "application/octet-stream"
        headers = {
            "Accept-Ranges": "bytes",
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}",
        }
        if status == HTTPStatus.PARTIAL_CONTENT:
            headers["Content-Range"] = f"bytes {start}-{end}/{size}"
        self.common(status, ctype, length, headers)
        if self.command == "HEAD":
            return
        with content.open("rb") as handle:
            handle.seek(start)
            remaining = length
            while remaining > 0:
                chunk = handle.read(min(1024 * 1024, remaining))
                if not chunk:
                    break
                self.wfile.write(chunk)
                remaining -= len(chunk)

    def do_PUT(self) -> None:
        if not self.proxy_ok():
            self.error_json(HTTPStatus.FORBIDDEN, "proxy marker required")
            return
        path = self.route()
        if path != "/api/inbox/upload":
            self.error_json(HTTPStatus.NOT_FOUND, "not found")
            return
        temp_dir: Path | None = None
        try:
            query = parse_qs(urlsplit(self.path).query)
            name = clean_name(unquote(query.get("name", [""])[0]), "upload.bin")
            try:
                length = int(self.headers.get("Content-Length", "-1"))
            except ValueError as exc:
                raise ValueError("invalid content length") from exc
            if length < 0:
                raise ValueError("Content-Length is required")
            if length > MAX_UPLOAD:
                raise ValueError("upload exceeds the 2 GB limit")
            if length > shutil.disk_usage(DATA_ROOT).free - 256 * 1024**2:
                raise ValueError("not enough free storage for this upload")
            item_id = uuid.uuid4().hex
            temp_dir = INBOX_ROOT / f".{item_id}.partial"
            final_dir = INBOX_ROOT / item_id
            temp_dir.mkdir(mode=0o700)
            content = temp_dir / "content"
            digest = hashlib.sha256()
            received = 0
            with content.open("xb") as handle:
                remaining = length
                while remaining:
                    chunk = self.rfile.read(min(1024 * 1024, remaining))
                    if not chunk:
                        raise ConnectionError("upload ended before Content-Length bytes were received")
                    handle.write(chunk)
                    digest.update(chunk)
                    received += len(chunk)
                    remaining -= len(chunk)
                handle.flush()
                os.fsync(handle.fileno())
            meta = {
                "id": item_id,
                "name": name,
                "size": received,
                "sha256": digest.hexdigest(),
                "created_utc": utc_now(),
                "client": clean_name(self.headers.get("X-Bothy-Client-IP", "LAN"), "LAN")[:80],
            }
            write_json_atomic(temp_dir / "metadata.json", meta)
            os.replace(temp_dir, final_dir)
            temp_dir = None
            self.send_json(HTTPStatus.CREATED, {"ok": True, "item": meta})
        except (ValueError, OSError, ConnectionError) as exc:
            if temp_dir and temp_dir.exists():
                shutil.rmtree(temp_dir, ignore_errors=True)
            self.error_json(HTTPStatus.BAD_REQUEST, str(exc))

    def do_POST(self) -> None:
        if not self.proxy_ok():
            self.error_json(HTTPStatus.FORBIDDEN, "proxy marker required")
            return
        path = self.route()
        try:
            if path == "/api/qr":
                payload = self.read_json()
                body = qr_svg(str(payload.get("text") or ""))
                self.send_svg(HTTPStatus.OK, body)
                return
            match = re.fullmatch(r"/api/inbox/([A-Za-z0-9._-]+)/trash", path)
            if match:
                self.read_json()
                item_id = clean_id(match.group(1))
                source, meta, _ = load_item(INBOX_ROOT, item_id)
                destination = TRASH_ROOT / item_id
                if destination.exists():
                    shutil.rmtree(destination)
                meta["trashed_utc"] = utc_now()
                write_json_atomic(source / "metadata.json", meta)
                os.replace(source, destination)
                self.send_json(HTTPStatus.OK, {"ok": True})
                return
            match = re.fullmatch(r"/api/trash/([A-Za-z0-9._-]+)/restore", path)
            if match:
                self.read_json()
                item_id = clean_id(match.group(1))
                source, meta, _ = load_item(TRASH_ROOT, item_id)
                destination = INBOX_ROOT / item_id
                if destination.exists():
                    raise ValueError("an inbox item with this identifier already exists")
                meta.pop("trashed_utc", None)
                write_json_atomic(source / "metadata.json", meta)
                os.replace(source, destination)
                self.send_json(HTTPStatus.OK, {"ok": True})
                return
            match = re.fullmatch(r"/api/trash/([A-Za-z0-9._-]+)/purge", path)
            if match:
                payload = self.read_json()
                if payload.get("confirm") != "DELETE":
                    raise ValueError("type DELETE to permanently remove the file")
                directory, _, _ = load_item(TRASH_ROOT, clean_id(match.group(1)))
                shutil.rmtree(directory)
                self.send_json(HTTPStatus.OK, {"ok": True})
                return
            if path == "/api/usb/inspect":
                payload = self.read_json()
                mount = resolve_mount(clean_id(str(payload.get("mount_id") or "")))
                manifest_path = safe_relative(mount.path, str(payload.get("manifest") or ""))
                manifest = validate_manifest(manifest_path, mount.path)
                self.send_json(HTTPStatus.OK, {"ok": True, "manifest": manifest})
                return
            if path == "/api/usb/stage":
                payload = self.read_json()
                mount_id = clean_id(str(payload.get("mount_id") or ""))
                manifest_rel = str(payload.get("manifest") or "")
                selected = payload.get("item_ids") or []
                if not isinstance(selected, list) or len(selected) > MAX_ITEMS:
                    raise ValueError("invalid item selection")
                selected_ids = [clean_id(str(item)) for item in selected]
                job = new_job("stage", "Stage USB bundle")
                threading.Thread(target=run_stage_job, args=(job["id"], mount_id, manifest_rel, selected_ids), daemon=True).start()
                self.send_json(HTTPStatus.ACCEPTED, {"ok": True, "job": job})
                return
            if path == "/api/usb/export":
                payload = self.read_json()
                mount_id = clean_id(str(payload.get("mount_id") or ""))
                item_ids_raw = payload.get("item_ids") or []
                if not isinstance(item_ids_raw, list) or not item_ids_raw or len(item_ids_raw) > MAX_ITEMS:
                    raise ValueError("select between 1 and 500 inbox files")
                item_ids = [clean_id(str(item)) for item in item_ids_raw]
                title = clean_name(str(payload.get("title") or "Bothy inbox export"), "Bothy inbox export")
                job = new_job("export", "Export inbox files to USB")
                threading.Thread(target=run_export_job, args=(job["id"], mount_id, item_ids, title), daemon=True).start()
                self.send_json(HTTPStatus.ACCEPTED, {"ok": True, "job": job})
                return
            self.error_json(HTTPStatus.NOT_FOUND, "not found")
        except FileNotFoundError as exc:
            self.error_json(HTTPStatus.NOT_FOUND, str(exc))
        except PermissionError as exc:
            self.error_json(HTTPStatus.FORBIDDEN, str(exc))
        except (ValueError, OSError, json.JSONDecodeError) as exc:
            self.error_json(HTTPStatus.BAD_REQUEST, str(exc))


def create_server(host: str = HOST, port: int = PORT) -> Server:
    ensure_dirs()
    cleanup_stale_partials()
    load_jobs()
    return Server((host, port), Handler)


def main() -> int:
    server = create_server()
    print(f"Bothy transfer API listening on {HOST}:{PORT} (v{VERSION})", flush=True)
    try:
        server.serve_forever(poll_interval=0.25)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
