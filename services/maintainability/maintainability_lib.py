#!/usr/bin/env python3
"""Bothy maintainability foundation shared library.

Standard-library only.  All default operations are read-only except writing generated
reports below /var/lib/bothy-maintainability and public sanitized JSON below
/var/www/html/system/data.
"""
from __future__ import annotations

import argparse
import base64
import ctypes
import datetime as dt
import hashlib
import html
import json
import os
import pathlib
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
import urllib.error
import zipfile
from html.parser import HTMLParser
from typing import Any, Iterable

sys.path.insert(0, "/usr/local/lib/bothy")
import bothy_conf  # noqa: E402  (deck settings: content folder, desktop user)

MARKER = "BOTHY_MAINTAINABILITY_FOUNDATION_V1"
SCHEMA = 1
DEFAULT_CONFIG = {
    "version": 1,
    "web_root": "/var/www/html",
    "state_root": "/var/lib/bothy-maintainability",
    "cache_root": "/var/cache/bothy-maintainability",
    "staging_root": "/var/www/bothy-staging",
    "release_root": "/var/www/bothy-releases",
    "public_data_root": "/var/www/html/system/data",
    "dashboard_origin": "http://127.0.0.1",
    "service_user": bothy_conf.USER,
    "critical_routes": [
        "/", "/settings/", "/medical/", "/maps/viewer.html", "/kiwix/",
        "/mesh/", "/knowledge/", "/transfer/", "/gaming/", "/radio/", "/terminal/",
        "/system/"
    ],
    "protected_paths": [
        bothy_conf.content("kiwix"), bothy_conf.content("maps"), bothy_conf.content("library"), bothy_conf.content("media"),
        bothy_conf.content("knowledge"), "/var/lib/bothy-vault", bothy_conf.content("vault")
    ],
}
CONFIG_PATH = pathlib.Path("/etc/bothy-maintainability.json")

TEXT_SUFFIXES = {
    ".html", ".htm", ".css", ".js", ".json", ".webmanifest", ".svg", ".txt", ".md"
}
ASSET_SUFFIXES = {
    ".css", ".js", ".json", ".svg", ".png", ".jpg", ".jpeg", ".webp",
    ".gif", ".ico", ".woff", ".woff2", ".ttf", ".otf", ".map", ".webmanifest"
}


def utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def safe_id(value: str) -> str:
    value = re.sub(r"[^a-zA-Z0-9._-]+", "-", value.strip()).strip("-.")
    if not value or len(value) > 128:
        raise ValueError("invalid identifier")
    return value


def load_config(path: pathlib.Path = CONFIG_PATH) -> dict[str, Any]:
    cfg = dict(DEFAULT_CONFIG)
    if path.exists():
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValueError("configuration must be a JSON object")
        cfg.update(data)
    for key in ("web_root", "state_root", "cache_root", "staging_root", "release_root", "public_data_root"):
        cfg[key] = str(pathlib.Path(str(cfg[key])))
    return cfg


def ensure_dirs(cfg: dict[str, Any]) -> None:
    for key in ("state_root", "cache_root", "staging_root", "release_root", "public_data_root"):
        pathlib.Path(cfg[key]).mkdir(parents=True, exist_ok=True)


def atomic_write_text(path: pathlib.Path, text: str, mode: int = 0o644) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temp_name = tempfile.mkstemp(prefix=f".{path.name}.", dir=str(path.parent))
    temp = pathlib.Path(temp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(text)
            fh.flush()
            os.fsync(fh.fileno())
        os.chmod(temp, mode)
        os.replace(temp, path)
    finally:
        try:
            temp.unlink()
        except FileNotFoundError:
            pass


def atomic_write_json(path: pathlib.Path, data: Any, mode: int = 0o644) -> None:
    atomic_write_text(path, json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n", mode)


def sha256_file(path: pathlib.Path, block: int = 1024 * 1024) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        while True:
            chunk = fh.read(block)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def hash_json(data: Any) -> str:
    payload = json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    return hashlib.sha256(payload).hexdigest()


def command_exists(name: str) -> bool:
    return shutil.which(name) is not None


def run(cmd: list[str], *, timeout: int = 60, check: bool = False, env: dict[str, str] | None = None) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                          timeout=timeout, check=check, env=env)


RELEASE_ROOT = "/opt/bothy/"  # install.sh places web files as links into /opt/bothy/current


def is_web_file(path: pathlib.Path) -> bool:
    """A real file, or a link into the installed Bothy release. Other links (content in /data) don't count."""
    if not path.is_file():
        return False
    return not path.is_symlink() or os.path.realpath(path).startswith(RELEASE_ROOT)


def iter_files(root: pathlib.Path, suffixes: set[str] | None = None) -> Iterable[pathlib.Path]:
    if not root.exists():
        return
    for path in root.rglob("*"):
        if not is_web_file(path):
            continue
        if suffixes is None or path.suffix.lower() in suffixes:
            yield path


def route_for_file(web_root: pathlib.Path, path: pathlib.Path) -> str:
    rel = path.relative_to(web_root).as_posix()
    if rel == "index.html":
        return "/"
    if rel.endswith("/index.html"):
        return "/" + rel[:-10]
    return "/" + rel


def extract_header(text: str) -> str | None:
    match = re.search(r"<header\b(?=[^>]*\bid=[\"']cf-header[\"'])[^>]*>.*?</header>", text, re.I | re.S)
    return match.group(0) if match else None


def normalize_header(header_text: str) -> str:
    value = re.sub(r"\s+aria-current=(['\"]).*?\1", "", header_text, flags=re.I | re.S)
    def clean_class(match: re.Match[str]) -> str:
        quote, classes = match.group(1), match.group(2)
        kept = [c for c in classes.split() if c not in {"active", "is-active", "selected"}]
        return f' class={quote}{" ".join(kept)}{quote}' if kept else ""
    value = re.sub(r"\s+class=(['\"])(.*?)\1", clean_class, value, flags=re.I | re.S)
    value = re.sub(r">\s+<", "><", value)
    value = re.sub(r"\s+", " ", value).strip()
    return value


def extract_attr(tag_text: str, name: str) -> str:
    match = re.search(rf"\b{re.escape(name)}\s*=\s*(['\"])(.*?)\1", tag_text, re.I | re.S)
    return html.unescape(match.group(2).strip()) if match else ""


def extract_title(text: str) -> str:
    match = re.search(r"<title[^>]*>(.*?)</title>", text, re.I | re.S)
    return html.unescape(re.sub(r"\s+", " ", match.group(1)).strip()) if match else ""


def extract_body_data_page(text: str) -> str:
    match = re.search(r"<body\b([^>]*)>", text, re.I | re.S)
    return extract_attr(match.group(1), "data-page") if match else ""


def collect_local_refs(text: str) -> list[str]:
    refs: set[str] = set()
    patterns = [
        r"(?:src|href|poster|data-src|data-href)\s*=\s*(['\"])(.*?)\1",
        r"url\(\s*(['\"]?)(.*?)\1\s*\)",
        r"(?:fetch|import)\(\s*(['\"])(.*?)\1\s*\)",
    ]
    for pattern in patterns:
        for match in re.finditer(pattern, text, re.I | re.S):
            value = html.unescape(match.group(2).strip())
            if not value or value.startswith(("http://", "https://", "data:", "mailto:", "tel:", "#", "javascript:")):
                continue
            value = value.split("#", 1)[0].split("?", 1)[0]
            if value:
                refs.add(value)
    return sorted(refs)


def resolve_ref(web_root: pathlib.Path, source: pathlib.Path, ref: str) -> pathlib.Path | None:
    if ref.startswith("/"):
        candidate = web_root / ref.lstrip("/")
    else:
        candidate = source.parent / ref
    try:
        candidate.resolve().relative_to(web_root.resolve())
    except Exception:
        return None
    return candidate


def generate_route_registry(web_root: pathlib.Path) -> dict[str, Any]:
    routes: list[dict[str, Any]] = []
    headers: list[dict[str, Any]] = []
    for path in sorted(iter_files(web_root, {".html", ".htm"}), key=lambda p: p.as_posix()):
        rel = path.relative_to(web_root).as_posix()
        if rel.startswith(("assets/", "system/data/")):
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        header = extract_header(text)
        normalized = normalize_header(header) if header else ""
        route = route_for_file(web_root, path)
        item = {
            "route": route,
            "file": rel,
            "title": extract_title(text),
            "page": extract_body_data_page(text),
            "has_header": bool(header),
            "header_hash": hashlib.sha256(normalized.encode()).hexdigest() if normalized else "",
            "styles": [r for r in collect_local_refs(text) if r.endswith(".css")],
            "scripts": [r for r in collect_local_refs(text) if r.endswith(".js")],
            "size": path.stat().st_size,
        }
        routes.append(item)
        if header:
            headers.append({"route": route, "file": rel, "hash": item["header_hash"]})
    canonical_hash = ""
    home = next((r for r in routes if r["route"] == "/" and r["has_header"]), None)
    if home:
        canonical_hash = home["header_hash"]
    drift = [h for h in headers if canonical_hash and h["hash"] != canonical_hash]
    return {
        "schema": SCHEMA,
        "marker": MARKER,
        "generated_at": utc_now(),
        "web_root": str(web_root),
        "route_count": len(routes),
        "header_count": len(headers),
        "canonical_header_hash": canonical_hash,
        "header_drift": drift,
        "routes": routes,
    }


def generate_header_contract(web_root: pathlib.Path) -> dict[str, Any]:
    home = web_root / "index.html"
    if not home.exists():
        raise FileNotFoundError(home)
    text = home.read_text(encoding="utf-8", errors="replace")
    header = extract_header(text)
    if not header:
        raise ValueError("home page has no #cf-header")
    normalized = normalize_header(header)
    return {
        "schema": SCHEMA,
        "marker": MARKER,
        "generated_at": utc_now(),
        "source": "index.html",
        "sha256": hashlib.sha256(header.encode()).hexdigest(),
        "normalized_sha256": hashlib.sha256(normalized.encode()).hexdigest(),
        "html": header,
    }


def generate_design_registry(web_root: pathlib.Path, route_registry: dict[str, Any]) -> dict[str, Any]:
    counts: dict[str, int] = {}
    per_route: list[dict[str, Any]] = []
    for route in route_registry.get("routes", []):
        assets = []
        for ref in route.get("styles", []) + route.get("scripts", []):
            clean = ref.split("?", 1)[0]
            if "/assets/bothy-ui/" in clean or "/assets/bothy-core/" in clean or "/assets/bothy-final/" in clean:
                assets.append(ref)
                counts[clean] = counts.get(clean, 0) + 1
        per_route.append({"route": route["route"], "assets": assets})
    active = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    duplicate_bundles: list[dict[str, Any]] = []
    for row in per_route:
        bundles = [a for a in row["assets"] if "bothy-ui-v" in a and a.endswith(".css")]
        if len(bundles) > 1:
            duplicate_bundles.append({"route": row["route"], "bundles": bundles})
    return {
        "schema": SCHEMA,
        "marker": MARKER,
        "generated_at": utc_now(),
        "authoritative_runtime": "/assets/bothy-ui/components-v2.js" if (web_root / "assets/bothy-ui/components-v2.js").exists() else "",
        "shared_api_client": "/assets/bothy-core/api-client-v1.js",
        "asset_usage": [{"path": k, "pages": v} for k, v in active],
        "duplicate_ui_bundles": duplicate_bundles,
        "routes": per_route,
    }


def scan_obsolete_assets(web_root: pathlib.Path) -> dict[str, Any]:
    corpus_parts: list[str] = []
    for path in iter_files(web_root, TEXT_SUFFIXES):
        try:
            corpus_parts.append(path.read_text(encoding="utf-8", errors="ignore"))
        except OSError:
            pass
    corpus = "\n".join(corpus_parts)
    candidates: list[dict[str, Any]] = []
    active: list[dict[str, Any]] = []
    assets_root = web_root / "assets"
    if assets_root.exists():
        for path in sorted(iter_files(assets_root, ASSET_SUFFIXES), key=lambda p: p.as_posix()):
            rel = "/" + path.relative_to(web_root).as_posix()
            name = path.name.lower()
            referenced = rel in corpus or rel.lstrip("/") in corpus
            legacy_name = bool(re.search(r"(?:legacy|deprecated|obsolete|backup|old|[-_]v1(?:\.|[-_]))", name))
            row = {"path": rel, "size": path.stat().st_size, "sha256": sha256_file(path)}
            if referenced:
                active.append(row)
            elif legacy_name:
                row["reason"] = "unreferenced versioned or legacy-named asset"
                candidates.append(row)
    return {
        "schema": SCHEMA,
        "marker": MARKER,
        "generated_at": utc_now(),
        "candidate_count": len(candidates),
        "candidate_bytes": sum(i["size"] for i in candidates),
        "candidates": candidates,
        "active_asset_count": len(active),
    }


def inventory_releases(cfg: dict[str, Any]) -> dict[str, Any]:
    state_root = pathlib.Path(cfg["state_root"])
    managed_file = state_root / "managed-releases.json"
    managed: list[dict[str, Any]] = []
    if managed_file.exists():
        try:
            data = json.loads(managed_file.read_text(encoding="utf-8"))
            managed = data.get("releases", []) if isinstance(data, dict) else []
        except Exception:
            managed = []
    legacy: list[dict[str, Any]] = []
    backup_root = pathlib.Path("/var/backups")
    if backup_root.exists():
        try:
            children = list(backup_root.iterdir())
        except PermissionError:
            children = []
        for child in sorted(children, key=lambda p: p.name):
            if not child.is_dir() or not child.name.startswith("bothy-"):
                continue
            latest = ""
            try:
                stamps = [p.name for p in child.iterdir() if p.is_dir() and re.fullmatch(r"\d{8}T\d{6}Z", p.name)]
                latest = max(stamps) if stamps else ""
            except PermissionError:
                pass
            helper = pathlib.Path("/usr/local/sbin") / f"{child.name}-rollback"
            legacy.append({
                "id": child.name,
                "latest_rollback": latest,
                "rollback_helper": str(helper) if helper.exists() else "",
            })
    packages: list[dict[str, Any]] = []
    home = pathlib.Path(bothy_conf.HOME)
    if home.exists():
        for path in sorted(home.glob("bothy*.zip"), key=lambda p: p.name):
            try:
                packages.append({"name": path.name, "path": str(path), "size": path.stat().st_size, "sha256": sha256_file(path)})
            except OSError:
                pass
    return {
        "schema": SCHEMA,
        "marker": MARKER,
        "generated_at": utc_now(),
        "managed": managed,
        "legacy_rollback_points": legacy,
        "available_packages": packages,
    }


def register_release(cfg: dict[str, Any], manifest: dict[str, Any], *, status: str = "installed") -> dict[str, Any]:
    state_root = pathlib.Path(cfg["state_root"])
    path = state_root / "managed-releases.json"
    data = {"schema": SCHEMA, "marker": MARKER, "releases": []}
    if path.exists():
        try:
            loaded = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                data.update(loaded)
        except Exception:
            pass
    release_id = safe_id(str(manifest["id"]))
    version = str(manifest.get("version", ""))
    record = {
        "id": release_id,
        "version": version,
        "title": str(manifest.get("title", release_id)),
        "description": str(manifest.get("description", "")),
        "status": status,
        "installed_at": utc_now(),
        "provides": list(manifest.get("provides", [])),
        "requires": manifest.get("requires", {}),
        "manifest_sha256": hash_json(manifest),
    }
    releases = [r for r in data.get("releases", []) if not (r.get("id") == release_id and r.get("version") == version)]
    releases.append(record)
    data["releases"] = sorted(releases, key=lambda r: (r.get("installed_at", ""), r.get("id", "")), reverse=True)
    data["updated_at"] = utc_now()
    atomic_write_json(path, data)
    return record


def generate_release_manifest(cfg: dict[str, Any], route_registry: dict[str, Any], design_registry: dict[str, Any], releases: dict[str, Any]) -> dict[str, Any]:
    web_root = pathlib.Path(cfg["web_root"])
    web_manifest = web_root / "bothy-web-manifest.json"
    web_manifest_sha = sha256_file(web_manifest) if web_manifest.exists() else ""
    return {
        "schema": SCHEMA,
        "marker": MARKER,
        "generated_at": utc_now(),
        "host": os.uname().nodename,
        "machine": os.uname().machine,
        "kernel": os.uname().release,
        "web_root": str(web_root),
        "web_manifest": {"path": str(web_manifest), "sha256": web_manifest_sha},
        "route_registry_sha256": hash_json(route_registry),
        "design_registry_sha256": hash_json(design_registry),
        "canonical_header_sha256": route_registry.get("canonical_header_hash", ""),
        "managed_release_count": len(releases.get("managed", [])),
        "legacy_rollback_count": len(releases.get("legacy_rollback_points", [])),
        "staging_root": cfg["staging_root"],
        "release_root": cfg["release_root"],
        "atomic_exchange": atomic_exchange_supported(pathlib.Path(cfg["staging_root"])),
    }


class IDParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.ids: list[str] = []
    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        for key, value in attrs:
            if key == "id" and value:
                self.ids.append(value)


def audit_web_tree(web_root: pathlib.Path) -> dict[str, Any]:
    started = time.monotonic()
    route_registry = generate_route_registry(web_root)
    failures: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = []
    checked = 0
    for item in route_registry["routes"]:
        path = web_root / item["file"]
        text = path.read_text(encoding="utf-8", errors="replace")
        parser = IDParser()
        try:
            parser.feed(text)
        except Exception as exc:
            failures.append({"kind": "html_parse", "file": item["file"], "message": str(exc)})
            continue
        duplicates = sorted({v for v in parser.ids if parser.ids.count(v) > 1})
        if duplicates:
            failures.append({"kind": "duplicate_ids", "file": item["file"], "values": duplicates})
        for ref in collect_local_refs(text):
            if not pathlib.PurePosixPath(ref.split("?", 1)[0]).suffix.lower() in ASSET_SUFFIXES | {".html", ".pdf"}:
                continue
            resolved = resolve_ref(web_root, path, ref)
            if resolved is not None and not resolved.exists():
                failures.append({"kind": "missing_reference", "file": item["file"], "reference": ref})
        checked += 1
    if route_registry.get("header_drift"):
        warnings.append({"kind": "header_drift", "items": route_registry["header_drift"]})
    manifest = web_root / "bothy-web-manifest.json"
    if not manifest.exists():
        warnings.append({"kind": "missing_web_manifest"})
    result = {
        "schema": SCHEMA,
        "marker": MARKER,
        "generated_at": utc_now(),
        "root": str(web_root),
        "checked_pages": checked,
        "failures": failures,
        "warnings": warnings,
        "ok": not failures,
        "duration_ms": int((time.monotonic() - started) * 1000),
    }
    return result


def generate_guard(paths: list[pathlib.Path]) -> dict[str, Any]:
    items: list[dict[str, Any]] = []
    for path in paths:
        if not path.exists() and not path.is_symlink():
            items.append({"path": str(path), "state": "absent"})
            continue
        st = path.lstat()
        row: dict[str, Any] = {
            "path": str(path),
            "state": "present",
            "mode": stat.S_IMODE(st.st_mode),
            "uid": st.st_uid,
            "gid": st.st_gid,
            "type": "symlink" if path.is_symlink() else "file" if path.is_file() else "directory",
        }
        if path.is_symlink():
            row["target"] = os.readlink(path)
        elif path.is_file():
            row["size"] = st.st_size
            row["sha256"] = sha256_file(path)
        items.append(row)
    return {"schema": SCHEMA, "marker": MARKER, "generated_at": utc_now(), "items": items}


def verify_guard(data: dict[str, Any]) -> dict[str, Any]:
    results = []
    ok = True
    for expected in data.get("items", []):
        path = pathlib.Path(expected["path"])
        actual = generate_guard([path])["items"][0]
        match = actual == {k: v for k, v in expected.items()}
        results.append({"path": str(path), "ok": match, "expected": expected, "actual": actual})
        ok = ok and match
    return {"ok": ok, "results": results}


def archive_obsolete_assets(cfg: dict[str, Any], *, apply: bool = False) -> dict[str, Any]:
    web_root = pathlib.Path(cfg["web_root"])
    report = scan_obsolete_assets(web_root)
    if not apply or not report["candidates"]:
        return {**report, "applied": False}
    if os.geteuid() != 0:
        raise PermissionError("asset archival requires root")
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    archive_root = pathlib.Path(cfg["state_root"]) / "obsolete-assets" / stamp
    archive_root.mkdir(parents=True, exist_ok=False)
    moved = []
    for item in report["candidates"]:
        src = web_root / item["path"].lstrip("/")
        if not src.exists() or sha256_file(src) != item["sha256"]:
            continue
        dest = archive_root / src.relative_to(web_root)
        dest.parent.mkdir(parents=True, exist_ok=True)
        os.replace(src, dest)
        moved.append({**item, "archived_to": str(dest)})
    manifest = {"schema": SCHEMA, "marker": MARKER, "created_at": utc_now(), "items": moved}
    atomic_write_json(archive_root / "archive.json", manifest, 0o600)
    return {**report, "applied": True, "archive": str(archive_root), "moved": moved}


def restore_asset_archive(cfg: dict[str, Any], archive_id: str) -> dict[str, Any]:
    if os.geteuid() != 0:
        raise PermissionError("asset restore requires root")
    archive_id = safe_id(archive_id)
    archive_root = pathlib.Path(cfg["state_root"]) / "obsolete-assets" / archive_id
    manifest_path = archive_root / "archive.json"
    if not manifest_path.exists():
        raise FileNotFoundError(manifest_path)
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    web_root = pathlib.Path(cfg["web_root"])
    restored = []
    for item in manifest.get("items", []):
        src = pathlib.Path(item["archived_to"])
        dest = web_root / item["path"].lstrip("/")
        if not src.exists():
            continue
        if dest.exists():
            raise FileExistsError(f"refusing to overwrite {dest}")
        dest.parent.mkdir(parents=True, exist_ok=True)
        os.replace(src, dest)
        restored.append(str(dest))
    return {"ok": True, "restored": restored}


def _rename_exchange(a: pathlib.Path, b: pathlib.Path) -> None:
    libc = ctypes.CDLL(None, use_errno=True)
    func = getattr(libc, "renameat2", None)
    if func is None:
        raise OSError("libc has no renameat2")
    func.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint]
    func.restype = ctypes.c_int
    AT_FDCWD = -100
    RENAME_EXCHANGE = 2
    result = func(AT_FDCWD, os.fsencode(a), AT_FDCWD, os.fsencode(b), RENAME_EXCHANGE)
    if result != 0:
        err = ctypes.get_errno()
        raise OSError(err, os.strerror(err), f"{a} <-> {b}")


def atomic_exchange_supported(root: pathlib.Path) -> bool:
    try:
        root.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix=".exchange-test-", dir=root) as temp:
            base = pathlib.Path(temp)
            a, b = base / "a", base / "b"
            a.mkdir(); b.mkdir()
            (a / "id").write_text("a", encoding="utf-8")
            (b / "id").write_text("b", encoding="utf-8")
            _rename_exchange(a, b)
            return (a / "id").read_text() == "b" and (b / "id").read_text() == "a"
    except Exception:
        return False


def copy_tree(src: pathlib.Path, dest: pathlib.Path) -> None:
    if dest.exists():
        shutil.rmtree(dest)
    proc = run(["cp", "-a", "--reflink=auto", f"{src}/.", str(dest)], timeout=600)
    if proc.returncode == 0:
        return
    dest.mkdir(parents=True, exist_ok=True)
    shutil.copytree(src, dest, dirs_exist_ok=True, symlinks=True)


def _copy_web_payload(payload: pathlib.Path, candidate: pathlib.Path, web_root: pathlib.Path) -> None:
    # ZIP extraction inherits the caller's umask. Keep the existing web modes;
    # otherwise a private shell umask can make the new site unreadable to nginx.
    for source in [payload, *payload.rglob("*")]:
        existing = web_root / source.relative_to(payload)
        mode = stat.S_IMODE(existing.stat().st_mode) if existing.exists() else (0o755 if source.is_dir() else 0o644)
        source.chmod(mode)
    shutil.copytree(payload, candidate, dirs_exist_ok=True, symlinks=False)


def validate_release_manifest(manifest: dict[str, Any]) -> None:
    if manifest.get("schema") != 1:
        raise ValueError("unsupported release schema")
    safe_id(str(manifest.get("id", "")))
    if not str(manifest.get("version", "")):
        raise ValueError("release version is required")
    requires = manifest.get("requires", {})
    if requires is not None and not isinstance(requires, dict):
        raise ValueError("requires must be an object")
    for key in ("provides", "conflicts"):
        if key in manifest and not isinstance(manifest[key], list):
            raise ValueError(f"{key} must be a list")


def safe_zip_members(zf: zipfile.ZipFile) -> list[zipfile.ZipInfo]:
    members = []
    for info in zf.infolist():
        name = info.filename.replace("\\", "/")
        pure = pathlib.PurePosixPath(name)
        if name.startswith("/") or ".." in pure.parts or not name:
            raise ValueError(f"unsafe archive path: {name}")
        mode = (info.external_attr >> 16) & 0xFFFF
        if stat.S_ISLNK(mode):
            raise ValueError(f"symbolic links are not allowed in release bundle: {name}")
        members.append(info)
    return members


def verify_bundle_checksums(root: pathlib.Path) -> None:
    sums = root / "SHA256SUMS"
    if not sums.exists():
        raise ValueError("release bundle is missing SHA256SUMS")
    for line in sums.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        match = re.fullmatch(r"([0-9a-fA-F]{64})\s+\*?(.+)", line)
        if not match:
            raise ValueError(f"invalid checksum line: {line}")
        expected, name = match.groups()
        path = root / name
        if not path.is_file() or sha256_file(path) != expected.lower():
            raise ValueError(f"checksum mismatch: {name}")


def release_requirements_ok(cfg: dict[str, Any], manifest: dict[str, Any]) -> tuple[bool, list[str]]:
    reasons: list[str] = []
    requires = manifest.get("requires", {}) or {}
    for cmd in requires.get("commands", []):
        if not command_exists(str(cmd)):
            reasons.append(f"missing command: {cmd}")
    for path in requires.get("paths", []):
        if not pathlib.Path(str(path)).exists():
            reasons.append(f"missing path: {path}")
    inventory = inventory_releases(cfg)
    installed_ids = {r.get("id") for r in inventory.get("managed", [])}
    for release_id in requires.get("releases", []):
        if release_id not in installed_ids:
            reasons.append(f"missing managed release: {release_id}")
    return not reasons, reasons


def stage_release(cfg: dict[str, Any], bundle: pathlib.Path) -> dict[str, Any]:
    if os.geteuid() != 0:
        raise PermissionError("staging requires root")
    ensure_dirs(cfg)
    if not bundle.is_file():
        raise FileNotFoundError(bundle)
    with zipfile.ZipFile(bundle) as zf:
        safe_zip_members(zf)
        with tempfile.TemporaryDirectory(prefix="bothy-release-extract-") as temp:
            extract = pathlib.Path(temp)
            zf.extractall(extract)
            roots = [p for p in extract.iterdir() if p.is_dir()]
            release_root = roots[0] if len(roots) == 1 and (roots[0] / "bothy-release.json").exists() else extract
            manifest_path = release_root / "bothy-release.json"
            if not manifest_path.exists():
                raise ValueError("bundle is missing bothy-release.json")
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            validate_release_manifest(manifest)
            verify_bundle_checksums(release_root)
            ok, reasons = release_requirements_ok(cfg, manifest)
            if not ok:
                raise ValueError("requirements not met: " + "; ".join(reasons))
            release_id = safe_id(f"{manifest['id']}-{manifest['version']}")
            stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
            stage_id = safe_id(f"{release_id}-{stamp}")
            stage_root = pathlib.Path(cfg["staging_root"]) / stage_id
            if stage_root.exists():
                raise FileExistsError(stage_root)
            stage_root.mkdir(parents=True)
            shutil.copytree(release_root, stage_root / "bundle", dirs_exist_ok=True)
            payload = stage_root / "bundle/payload"
            protected = [pathlib.Path(str(v)) for v in cfg.get("protected_paths", [])]
            for payload_file in payload.rglob("*") if payload.exists() else []:
                if not payload_file.is_file():
                    continue
                target = pathlib.Path("/") / payload_file.relative_to(payload)
                if str(target).startswith(bothy_conf.CONTENT + "/") or target == pathlib.Path(bothy_conf.CONTENT):
                    raise ValueError(f"release payload targets protected data space: {target}")
                for protected_root in protected:
                    try:
                        target.relative_to(protected_root)
                    except ValueError:
                        continue
                    raise ValueError(f"release payload targets protected path: {target}")
            web_payload = payload / "var/www/html"
            candidate = stage_root / "html"
            web_root = pathlib.Path(cfg["web_root"])
            copy_tree(web_root, candidate)
            if web_payload.exists():
                _copy_web_payload(web_payload, candidate, web_root)
            audit = audit_web_tree(candidate)
            if not audit["ok"]:
                raise ValueError(f"staged web audit failed with {len(audit['failures'])} failure(s)")
            stage_meta = {
                "schema": SCHEMA,
                "marker": MARKER,
                "stage_id": stage_id,
                "created_at": utc_now(),
                "bundle": str(bundle),
                "bundle_sha256": sha256_file(bundle),
                "manifest": manifest,
                "audit": audit,
                "state": "staged",
            }
            atomic_write_json(stage_root / "stage.json", stage_meta, 0o600)
            return stage_meta


def list_stages(cfg: dict[str, Any]) -> list[dict[str, Any]]:
    root = pathlib.Path(cfg["staging_root"])
    result = []
    if not root.exists():
        return result
    for path in sorted(root.iterdir(), key=lambda p: p.name, reverse=True):
        meta = path / "stage.json"
        if not meta.exists():
            continue
        try:
            result.append(json.loads(meta.read_text(encoding="utf-8")))
        except Exception:
            pass
    return result


def _backup_system_payload(payload_root: pathlib.Path, backup_root: pathlib.Path) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []
    for src in sorted(payload_root.rglob("*"), key=lambda p: p.as_posix()):
        if not src.is_file() or src.is_symlink():
            continue
        rel = src.relative_to(payload_root)
        target = pathlib.Path("/") / rel
        if str(target).startswith("/var/www/html/"):
            continue
        row = {"path": str(target), "state": "absent"}
        if target.exists() or target.is_symlink():
            row = generate_guard([target])["items"][0]
            if target.is_file():
                dest = backup_root / "system" / rel
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(target, dest, follow_symlinks=False)
        entries.append(row)
    atomic_write_json(backup_root / "system-state.json", {"items": entries}, 0o600)
    return entries


def _install_system_payload(payload_root: pathlib.Path) -> None:
    for src in sorted(payload_root.rglob("*"), key=lambda p: p.as_posix()):
        if src.is_dir():
            continue
        rel = src.relative_to(payload_root)
        target = pathlib.Path("/") / rel
        if str(target).startswith("/var/www/html/"):
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        temp = target.with_name(f".{target.name}.new.{os.getpid()}")
        shutil.copy2(src, temp)
        os.replace(temp, target)


def _restore_system_payload(backup_root: pathlib.Path) -> None:
    state = json.loads((backup_root / "system-state.json").read_text(encoding="utf-8"))
    for row in reversed(state.get("items", [])):
        # Guard entries use path; old absent entries used target. A symlink's
        # target field is its link destination and must never be a restore path.
        target = pathlib.Path(row.get("path") or row["target"])
        rel = target.relative_to("/")
        saved = backup_root / "system" / rel
        if row.get("state") == "absent":
            if target.is_file() or target.is_symlink():
                target.unlink()
        elif saved.is_symlink():
            if target.is_file() or target.is_symlink():
                target.unlink()
            target.parent.mkdir(parents=True, exist_ok=True)
            target.symlink_to(os.readlink(saved))
            try:
                os.chown(target, int(row.get("uid", 0)), int(row.get("gid", 0)), follow_symlinks=False)
            except PermissionError:
                pass
        elif saved.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(saved, target)
            os.chmod(target, int(row.get("mode", 0o644)))
            try:
                os.chown(target, int(row.get("uid", 0)), int(row.get("gid", 0)))
            except PermissionError:
                pass


def _restart_release_services(manifest: dict[str, Any]) -> None:
    services = manifest.get("services", {}) or {}
    if services.get("daemon_reload"):
        run(["systemctl", "daemon-reload"], timeout=30, check=True)
    for unit in services.get("restart", []):
        run(["systemctl", "restart", str(unit)], timeout=60, check=True)


def _check_route_ready(url: str, timeout: float = 15) -> None:
    # systemctl can return before a restarted HTTP service has bound its port.
    deadline = time.monotonic() + timeout
    while True:
        try:
            with urllib.request.urlopen(url, timeout=3) as response:
                if response.status >= 400:
                    raise RuntimeError(f"route check failed: {url}")
            return
        except urllib.error.HTTPError as error:
            if error.code not in (502,503,504) or time.monotonic() >= deadline:
                raise
        except (urllib.error.URLError, TimeoutError):
            if time.monotonic() >= deadline:
                raise
        time.sleep(.25)


def activate_stage(cfg: dict[str, Any], stage_id: str) -> dict[str, Any]:
    if os.geteuid() != 0:
        raise PermissionError("activation requires root")
    stage_id = safe_id(stage_id)
    stage_root = pathlib.Path(cfg["staging_root"]) / stage_id
    meta_path = stage_root / "stage.json"
    if not meta_path.exists():
        raise FileNotFoundError(meta_path)
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    if meta.get("state") != "staged":
        raise ValueError("stage is not ready")
    candidate = stage_root / "html"
    web_root = pathlib.Path(cfg["web_root"])
    if not candidate.is_dir() or not web_root.is_dir():
        raise ValueError("web candidate/current root missing")
    if web_root.stat().st_dev != candidate.stat().st_dev:
        raise ValueError("candidate and current web root must be on the same filesystem")
    if not atomic_exchange_supported(pathlib.Path(cfg["staging_root"])):
        raise RuntimeError("atomic directory exchange is not supported")
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    transaction = pathlib.Path(cfg["state_root"]) / "transactions" / f"{stage_id}-{stamp}"
    transaction.mkdir(parents=True, exist_ok=False)
    payload = stage_root / "bundle/payload"
    system_state = _backup_system_payload(payload, transaction)
    swapped = False
    try:
        _install_system_payload(payload)
        _rename_exchange(web_root, candidate)
        swapped = True
        _restart_release_services(meta["manifest"])
        audit = audit_web_tree(web_root)
        if not audit["ok"]:
            raise RuntimeError("live web audit failed after activation")
        for route in meta["manifest"].get("checks", {}).get("routes", []):
            url = str(cfg.get("dashboard_origin", "http://127.0.0.1")).rstrip("/") + str(route)
            _check_route_ready(url)
        previous_id = safe_id(f"previous-{stage_id}-{stamp}")
        archived = pathlib.Path(cfg["release_root"]) / previous_id / "html"
        archived.parent.mkdir(parents=True, exist_ok=False)
        os.rename(candidate, archived)
        meta["state"] = "activated"
        meta["activated_at"] = utc_now()
        meta["previous_web_release"] = previous_id
        meta["transaction"] = str(transaction)
        atomic_write_json(meta_path, meta, 0o600)
        register_release(cfg, meta["manifest"])
        return meta
    except Exception:
        if swapped:
            try:
                _rename_exchange(web_root, candidate)
            except Exception:
                pass
        _restore_system_payload(transaction)
        _restart_release_services(meta["manifest"])
        raise


def rollback_managed_release(cfg: dict[str, Any], stage_id: str) -> dict[str, Any]:
    if os.geteuid() != 0:
        raise PermissionError("rollback requires root")
    stage_id = safe_id(stage_id)
    stage_root = pathlib.Path(cfg["staging_root"]) / stage_id
    meta_path = stage_root / "stage.json"
    if not meta_path.exists():
        raise FileNotFoundError(meta_path)
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    previous_id = meta.get("previous_web_release")
    if not previous_id:
        raise ValueError("stage has no managed previous web release")
    previous = pathlib.Path(cfg["release_root"]) / safe_id(previous_id) / "html"
    current = pathlib.Path(cfg["web_root"])
    if not previous.is_dir():
        raise FileNotFoundError(previous)
    _rename_exchange(current, previous)
    transaction = pathlib.Path(meta.get("transaction", ""))
    if transaction.exists():
        _restore_system_payload(transaction)
    _restart_release_services(meta["manifest"])
    meta["state"] = "rolled_back"
    meta["rolled_back_at"] = utc_now()
    atomic_write_json(meta_path, meta, 0o600)
    return meta


def refresh_all(cfg: dict[str, Any]) -> dict[str, Any]:
    ensure_dirs(cfg)
    web_root = pathlib.Path(cfg["web_root"])
    state_root = pathlib.Path(cfg["state_root"])
    public = pathlib.Path(cfg["public_data_root"])
    route_registry = generate_route_registry(web_root)
    header_contract = generate_header_contract(web_root)
    design_registry = generate_design_registry(web_root, route_registry)
    asset_report = scan_obsolete_assets(web_root)
    releases = inventory_releases(cfg)
    release_manifest = generate_release_manifest(cfg, route_registry, design_registry, releases)
    files = {
        "route-registry.json": route_registry,
        "header-contract.json": header_contract,
        "design-registry.json": design_registry,
        "asset-report.json": asset_report,
        "installed-releases.json": releases,
        "release-manifest.json": release_manifest,
    }
    for name, data in files.items():
        atomic_write_json(state_root / name, data)
        public_data = data
        if name == "header-contract.json":
            public_data = {k: v for k, v in data.items() if k != "html"}
        atomic_write_json(public / name, public_data)
    atomic_write_text(state_root / "header-current.html", header_contract["html"] + "\n")
    return {"ok": True, "generated": list(files), "release_manifest": release_manifest}


def _chromium_binary() -> str | None:
    for name in ("chromium", "chromium-browser"):
        path = shutil.which(name)
        if path:
            return path
    return None


def run_browser_tests(cfg: dict[str, Any], *, screenshots: bool = False, all_routes: bool = False) -> dict[str, Any]:
    chromium = _chromium_binary()
    if not chromium:
        return {"ok": False, "error": "Chromium is not installed", "results": []}
    state_root = pathlib.Path(cfg["state_root"])
    route_file = state_root / "route-registry.json"
    if not route_file.exists():
        refresh_all(cfg)
    registry = json.loads(route_file.read_text(encoding="utf-8"))
    available = {item["route"] for item in registry.get("routes", [])}
    if all_routes:
        routes = [r for r in sorted(available) if not r.startswith("/system/test-runner")]
    else:
        routes = [r for r in cfg.get("critical_routes", []) if r in available]
    origin = str(cfg.get("dashboard_origin", "http://127.0.0.1")).rstrip("/")
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    output_root = state_root / "browser-tests" / stamp
    output_root.mkdir(parents=True, exist_ok=False)
    user = str(cfg.get("service_user", bothy_conf.USER))
    results = []
    viewports = [(1024, 600), (390, 844)]
    for route in routes:
        for width, height in viewports:
            query = urllib.parse.urlencode({"route": route, "width": width, "height": height})
            url = f"{origin}/system/test-runner.html?{query}"
            profile = output_root / f"profile-{hashlib.sha1((route+str(width)).encode()).hexdigest()[:12]}"
            profile.mkdir()
            base_cmd = [
                chromium, "--headless=new", "--disable-gpu", "--disable-dev-shm-usage",
                "--no-first-run", "--no-default-browser-check", f"--user-data-dir={profile}",
                f"--window-size={width},{height}", "--virtual-time-budget=6000",
                "--run-all-compositor-stages-before-draw",
            ]
            if os.geteuid() == 0:
                base_cmd.append('--no-sandbox')
            cmd = base_cmd + ["--dump-dom", url]
            try:
                proc = run(cmd, timeout=45)
            except subprocess.TimeoutExpired:
                results.append({"route": route, "viewport": [width, height], "ok": False, "error": "Chromium test timed out"})
                shutil.rmtree(profile, ignore_errors=True)
                continue
            parsed: dict[str, Any]
            match = re.search(r'<pre[^>]+id=["\']result["\'][^>]*>(.*?)</pre>', proc.stdout, re.I | re.S)
            if match:
                try:
                    parsed = json.loads(html.unescape(re.sub(r"<[^>]+>", "", match.group(1))))
                except Exception:
                    parsed = {"ok": False, "error": "could not parse harness result"}
            else:
                parsed = {"ok": False, "error": "test harness did not return a result", "stderr": proc.stderr[-1000:]}
            row = {"route": route, "viewport": [width, height], "returncode": proc.returncode, **parsed}
            if screenshots:
                screenshot = output_root / f"{safe_id(route.strip('/') or 'home')}-{width}x{height}.png"
                shot_cmd = base_cmd + [f"--screenshot={screenshot}", origin + route]
                shot = run(shot_cmd, timeout=30)
                if screenshot.exists():
                    row["screenshot"] = str(screenshot)
                elif shot.returncode != 0:
                    row["screenshot_error"] = shot.stderr[-500:]
            results.append(row)
            shutil.rmtree(profile, ignore_errors=True)
    report = {
        "schema": SCHEMA,
        "marker": MARKER,
        "generated_at": utc_now(),
        "ok": all(bool(r.get("ok")) for r in results) if results else False,
        "route_count": len(routes),
        "test_count": len(results),
        "output_root": str(output_root),
        "results": results,
    }
    atomic_write_json(output_root / "report.json", report)
    latest = state_root / "browser-tests/latest.json"
    atomic_write_json(latest, report)
    return report
