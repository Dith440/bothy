#!/usr/bin/env python3
# BOTHY_GAMING_HUB_V1
# BOTHY_GAMING_HELPER_PROTOCOL_FIX_V1
"""Loopback-only API for the Bothy Gaming Hub.

The browser can browse the library from the trusted LAN, but launching native
software, stopping a session, scanning storage, importing files and creating a
state backup are restricted to the browser on the Bothy's own screen.
"""
from __future__ import annotations

import argparse
import filecmp
import hashlib
import hmac
import json
import mimetypes
import os
import re
import shutil
import socket
import sqlite3
import sys
import tarfile
import threading
import time
import traceback
import urllib.parse
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable

sys.path.insert(0, "/usr/local/lib/bothy")
from gaming_common import (  # noqa: E402
    VERSION,
    GamingConfig,
    GamingError,
    SYSTEMS,
    add_activity,
    connect_db,
    detect_bios,
    detect_controllers,
    detect_engines,
    disk_status,
    ensure_layout,
    find_artwork,
    game_engine,
    get_setting,
    human_size,
    load_config,
    prepare_controllers,
    prepare_retroarch,
    resolve_game_path,
    scan_library,
    session_state,
    set_setting,
    sheet_files,
    utc_now,
)
import bothy_conf  # noqa: E402  (deck settings: content folder, desktop user)

MARKER = "BOTHY_GAMING_HUB_V1"
HELPER_SOCKET = Path("/run/bothy-gaming-helper.sock")
SESSION_RESULT = Path(bothy_conf.content("gaming/metadata/session-result.json"))
MAX_BODY = 256 * 1024
MAX_RESPONSE = 2 * 1024 * 1024


class JobManager:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._jobs: dict[str, dict[str, Any]] = {}

    def create(self, kind: str, title: str) -> dict[str, Any]:
        job_id = uuid.uuid4().hex[:16]
        job = {
            "id": job_id,
            "kind": kind,
            "title": title,
            "state": "queued",
            "progress": 0,
            "total": 0,
            "current": "",
            "message": "Queued",
            "created_at": utc_now(),
            "updated_at": utc_now(),
            "result": None,
            "error": "",
        }
        with self._lock:
            self._jobs[job_id] = job
            self._trim()
        return dict(job)

    def _trim(self) -> None:
        finished = [j for j in self._jobs.values() if j["state"] in {"done", "failed"}]
        if len(finished) <= 40:
            return
        finished.sort(key=lambda item: item["updated_at"])
        for job in finished[:-40]:
            self._jobs.pop(job["id"], None)

    def update(self, job_id: str, **values: Any) -> None:
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                return
            job.update(values)
            job["updated_at"] = utc_now()

    def list(self) -> list[dict[str, Any]]:
        with self._lock:
            return sorted((dict(item) for item in self._jobs.values()), key=lambda item: item["created_at"], reverse=True)

    def running_kind(self, kind: str) -> bool:
        with self._lock:
            return any(job["kind"] == kind and job["state"] in {"queued", "working"} for job in self._jobs.values())


JOBS = JobManager()


def launch_job(kind: str, title: str, worker: Callable[[str], Any]) -> dict[str, Any]:
    if JOBS.running_kind(kind):
        raise GamingError(f"A {kind} job is already running")
    job = JOBS.create(kind, title)

    def run() -> None:
        JOBS.update(job["id"], state="working", message="Working")
        try:
            result = worker(job["id"])
            JOBS.update(job["id"], state="done", progress=1, total=1, message="Completed", result=result)
        except Exception as exc:  # noqa: BLE001 - API boundary
            JOBS.update(job["id"], state="failed", message="Failed", error=str(exc))

    threading.Thread(target=run, daemon=True, name=f"gaming-{kind}-{job['id']}").start()
    return job


def is_loopback(value: str) -> bool:
    host = value.strip().split("%", 1)[0]
    return host == "::1" or host.startswith("127.")


def helper_request(command: str, args: dict[str, Any] | None = None, timeout: float = 20.0) -> dict[str, Any]:
    payload = json.dumps({"command": command, "args": args or {}}, separators=(",", ":")).encode() + b"\n"
    if len(payload) > 65536:
        raise GamingError("Privileged request is too large")
    client = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    client.settimeout(timeout)
    try:
        client.connect(str(HELPER_SOCKET))
        client.sendall(payload)
        client.shutdown(socket.SHUT_WR)
        chunks = []
        total = 0
        while True:
            chunk = client.recv(65536)
            if not chunk:
                break
            total += len(chunk)
            if total > 1024 * 1024:
                raise GamingError("Privileged helper response is too large")
            chunks.append(chunk)
    except OSError as exc:
        raise GamingError(f"Gaming helper is unavailable: {exc}") from exc
    finally:
        client.close()
    raw = b"".join(chunks)
    if not raw.strip():
        raise GamingError(
            "Gaming helper returned no response. Check the Gaming helper journal for the underlying error."
        )
    response: Any = None
    try:
        response = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        # A socket-activated helper should emit one JSON object.  For resilience,
        # accept the final non-empty JSON line if an external wrapper ever adds
        # harmless text, while logging a bounded sample for diagnosis.
        for line in reversed([item for item in raw.splitlines() if item.strip()]):
            try:
                candidate = json.loads(line.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                continue
            if isinstance(candidate, dict):
                response = candidate
                break
        if response is None:
            sample = raw[:512].decode("utf-8", "replace")
            print(f"gaming-api helper protocol error: {sample!r}", file=sys.stderr, flush=True)
            raise GamingError(
                "Gaming helper returned an invalid response. Check the Gaming helper journal for details."
            )
    if not isinstance(response, dict):
        raise GamingError("Gaming helper returned a non-object response")
    if response.get("ok") is False:
        # Prefer the human-readable message.  The old code displayed only the
        # machine error code (for example 'request_failed').
        raise GamingError(str(response.get("message") or response.get("error") or "Gaming helper failed"))
    return response


def consume_session_result(config: GamingConfig) -> dict[str, Any] | None:
    path = config.metadata_root / "session-result.json"
    try:
        raw = path.read_text(encoding="utf-8")
        result = json.loads(raw)
        if not isinstance(result, dict):
            raise ValueError("result is not an object")
    except FileNotFoundError:
        return None
    except (OSError, json.JSONDecodeError, ValueError):
        return None
    try:
        path.unlink()
    except OSError:
        return None
    conn = connect_db(config)
    try:
        game_id = str(result.get("game_id") or "")
        seconds = max(0, int(result.get("duration_seconds") or 0))
        title = str(result.get("title") or "RetroArch")
        rc = int(result.get("returncode") or 0)
        stopped = bool(result.get("stopped"))
        failed = not stopped and bool(rc or result.get("error"))
        # An emulator that gave up within a minute never got as far as the game.
        if game_id and not (failed and seconds < 60) and not (stopped and result.get("error")):
            conn.execute(
                "UPDATE games SET play_count=play_count+1, play_seconds=play_seconds+?, last_played=?, updated_at=? WHERE id=?",
                (seconds, result.get("ended_at") or utc_now(), utc_now(), game_id),
            )
        if stopped:
            message = f"Stopped {title} ({seconds // 60} min)."
        elif failed and seconds < 60:
            message = f"{title} didn't start."
        elif failed:
            message = f"{title} closed with an error."
        else:
            message = f"Finished {title} ({seconds // 60} min)."
        add_activity(conn, "session", message, result)
        set_setting(conn, "last_session", json.dumps({
            "title": title, "game_id": game_id, "ended_at": str(result.get("ended_at") or utc_now()),
            "duration_seconds": seconds, "engine_name": str(result.get("engine_name") or ""),
            "result": "stopped" if stopped else "failed_start" if failed and seconds < 60 else "failed" if failed else "ok",
            "error": str(result.get("error") or "")[:300],
        }))
    finally:
        conn.close()
    return result


def library_counts(conn: sqlite3.Connection) -> dict[str, int]:
    values = {key: 0 for key in SYSTEMS if key != "all"}
    for row in conn.execute("SELECT system,COUNT(*) AS count FROM games WHERE missing=0 GROUP BY system"):
        values[str(row["system"])] = int(row["count"])
    return values


def artwork_url(row: sqlite3.Row, config: GamingConfig) -> str:
    """With the file's time, so a new picture isn't hidden by the browser's copy of the old one."""
    if not row["artwork_relpath"]:
        return ""
    try:
        changed = (config.data_root / str(row["artwork_relpath"])).stat().st_mtime_ns
    except OSError:
        return ""
    return f"/api/gaming/artwork?id={urllib.parse.quote(str(row['id']))}&v={changed:x}"


def row_to_game(row: sqlite3.Row, config: GamingConfig, engines: dict[str, dict[str, Any]]) -> dict[str, Any]:
    system = str(row["system"])
    engine = game_engine(engines, system, str(row["extension"]))
    return {
        "id": row["id"],
        "system": system,
        "system_label_en": SYSTEMS[system]["label_en"],
        "system_label_de": SYSTEMS[system]["label_de"],
        "system_short": SYSTEMS[system]["short"],
        "title": row["title"],
        "relpath": row["relpath"],
        "extension": row["extension"],
        "size": int(row["size"]),
        "size_label": human_size(int(row["size"])),
        "favorite": bool(row["favorite"]),
        "play_count": int(row["play_count"]),
        "play_seconds": int(row["play_seconds"]),
        "last_played": row["last_played"],
        "artwork_url": artwork_url(row, config),
        "engine": engine,
        "launch_ready": bool(engine.get("available")),
        "experimental": bool(SYSTEMS[system].get("experimental")),
    }


def find_mounts(config: GamingConfig) -> list[dict[str, Any]]:
    try:
        import subprocess

        result = subprocess.run(
            # -l: a flat list. Without it findmnt -J nests every mount under /, and USB sticks were never found.
            ["findmnt", "-J", "-l", "-o", "SOURCE,TARGET,FSTYPE,OPTIONS"],
            capture_output=True,
            text=True,
            timeout=8,
            check=False,
        )
        data = json.loads(result.stdout or "{}")
    except Exception:
        return []
    root_source = ""
    try:
        root_source = subprocess.run(
            ["findmnt", "-n", "-o", "SOURCE", "--target", "/"],
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        ).stdout.strip()
    except Exception:
        pass
    mounts: list[dict[str, Any]] = []
    for item in data.get("filesystems") or []:
        target = str(item.get("target") or "")
        source = str(item.get("source") or "")
        if not target.startswith(("/media/", "/run/media/", "/mnt/")):
            continue
        if not source.startswith("/dev/") or source == root_source:
            continue
        path = Path(target)
        try:
            if not path.is_dir() or path.is_symlink():
                continue
            usage = shutil.disk_usage(path)
        except OSError:
            continue
        mount_id = hashlib.sha256(f"{source}\0{target}".encode()).hexdigest()[:16]
        mounts.append(
            {
                "id": mount_id,
                "source": source,
                "target": target,
                "label": path.name or source,
                "fstype": str(item.get("fstype") or ""),
                "writable": os.access(path, os.W_OK),
                "free": usage.free,
                "free_gb": round(usage.free / 1024**3, 1),
                "total_gb": round(usage.total / 1024**3, 1),
            }
        )
    mounts.sort(key=lambda item: item["label"].lower())
    return mounts


def mount_by_id(config: GamingConfig, mount_id: str) -> dict[str, Any]:
    for mount in find_mounts(config):
        if mount["id"] == mount_id:
            return mount
    raise GamingError("The selected USB drive is no longer mounted")


def only_system(suffix: str) -> str:
    """The system a file type belongs to when only one uses it (.sfc: SNES); "" when several do (.zip, .iso)."""
    owners = [key for key, value in SYSTEMS.items() if key != "all" and suffix in value["extensions"]]
    return owners[0] if len(owners) == 1 else ""


def import_items(config: GamingConfig, job_id: str, mount_id: str, items: list[Any]) -> dict[str, Any]:
    """BOTHY_GAMES_ADD_V1: files from a USB stick, each with its own system, copied in one job."""
    if not isinstance(items, list) or not items or len(items) > 500:
        raise GamingError("Choose between 1 and 500 files")
    groups: dict[str, list[str]] = {}
    for entry in items:
        if not isinstance(entry, dict) or not isinstance(entry.get("path"), str) or not isinstance(entry.get("system"), str):
            raise GamingError("Each file needs a path and a system")
        groups.setdefault(entry["system"], []).append(entry["path"])
    results = []
    for system, paths in groups.items():
        results.append({"system": system, **copy_import(config, job_id, mount_id, system, paths)})
    return {"ok": True, "files": sum(r.get("files", 0) for r in results), "groups": results}


def usb_candidates(config: GamingConfig, mount_id: str, system: str) -> list[dict[str, Any]]:
    mount = mount_by_id(config, mount_id)
    root = Path(mount["target"]).resolve()
    if system == "bios":
        extensions = {".bin", ".rom"}
    elif system == "all":  # BOTHY_GAMES_ADD_V1: every game file, for the Add games dialog
        extensions = {ext for key, value in SYSTEMS.items() if key != "all" for ext in value["extensions"]}
    elif system in SYSTEMS:
        extensions = set(SYSTEMS[system]["extensions"])
    else:
        raise GamingError("Unknown import system")
    files: list[dict[str, Any]] = []
    parts: set[str] = set()  # tracks and discs that a .cue or .m3u in the list brings along
    for path in root.rglob("*"):
        if len(files) >= 500:
            break
        try:
            if path.is_symlink() or not path.is_file() or path.suffix.lower() not in extensions:
                continue
            resolved = path.resolve()
            rel = resolved.relative_to(root).as_posix()
            size = resolved.stat().st_size
            if system != "bios":
                for item in with_parts(resolved)[1:]:
                    if item.is_file():
                        size += item.stat().st_size
                        parts.add(item.resolve().relative_to(root).as_posix())
            files.append({"path": rel, "name": path.name, "size": size, "size_label": human_size(size),
                          "system": system if system not in {"all", "bios"} else only_system(path.suffix.lower())})
        except (OSError, ValueError):
            continue
    files = [item for item in files if item["path"] not in parts]
    files.sort(key=lambda item: item["path"].lower())
    return files


def with_parts(path: Path) -> list[Path]:
    """A game file, then every file it needs beside it: the tracks of a .cue, the discs of an .m3u and theirs."""
    found = [path]
    for item in sheet_files(path):
        found += [part for part in (with_parts(item) if item.suffix.lower() == ".cue" else [item]) if part not in found]
    return found


def game_row(conn: sqlite3.Connection, game_id: str) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM games WHERE id=? AND missing=0", (game_id,)).fetchone()
    if not row:
        raise GamingError("Game was not found")
    return row


def game_files(config: GamingConfig, system: str, relpath: str) -> list[Path]:
    """The files that make up a game and nothing else uses: never anything outside its system's folder, nor a track
    or disc that another game's .cue or .m3u names too."""
    path = resolve_game_path(config, system, relpath)
    root = (config.rom_root / system).resolve()
    kinds = set(SYSTEMS[system]["extensions"]) | CUE_TRACKS | SOUND_TRACKS
    parts = [item for item in with_parts(path)[1:]
             if item.suffix.lower() in kinds and not item.is_symlink() and item.is_file() and item.resolve().is_relative_to(root)]
    if parts:
        shared = {used for sheet in root.rglob("*") if sheet.suffix.lower() in {".cue", ".m3u"} and sheet not in [path, *parts]
                  for used in with_parts(sheet)}
        parts = [item for item in parts if item not in shared]
    return [path, *parts]


def delete_game(config: GamingConfig, game_id: str) -> dict[str, Any]:
    """Delete a game's files for good. Saves, states and screenshots stay, and so does what Bothy knows about a game
    that was played: added again, it continues where it was."""
    if session_state().get("active"):
        raise GamingError("A game is running. Stop it first.")
    conn = connect_db(config)
    aside: list[tuple[Path, Path]] = []
    try:
        conn.execute("BEGIN IMMEDIATE")  # a scan lists the files inside its own transaction, so it's before or after
        try:
            row = game_row(conn, game_id)
            system, title = str(row["system"]), str(row["title"])
            files = game_files(config, system, str(row["relpath"]))
            size = sum(item.stat().st_size for item in files)
            for item in files:  # all of them or none: half a game would be left otherwise
                away = item.with_name(f".{uuid.uuid4().hex}.deleting")
                os.rename(item, away)
                aside.append((item, away))
            picture = str(row["artwork_relpath"] or "")
            own = Path(picture).stem == files[0].stem and not conn.execute(
                "SELECT 1 FROM games WHERE artwork_relpath=? AND id<>? AND missing=0", (picture, game_id)).fetchone()
            conn.execute("UPDATE games SET missing=1,favorite=0,artwork_relpath=NULL,updated_at=? WHERE id=?", (utc_now(), game_id))
            conn.execute("DELETE FROM games WHERE id=? AND play_count=0", (game_id,))
            conn.execute("COMMIT")
        except BaseException as exc:
            for item, away in aside:
                os.rename(away, item)
            conn.execute("ROLLBACK")
            if isinstance(exc, OSError):
                raise GamingError(f"The game couldn't be deleted: {exc.strerror or exc}") from exc
            raise
        for _item, away in aside:
            away.unlink()
        if picture and own:
            (config.data_root / picture).unlink(missing_ok=True)
        root = (config.rom_root / system).resolve()
        for folder in sorted({item.parent for item, _away in aside}, key=lambda entry: -len(entry.parts)):
            while folder != root and folder.is_relative_to(root):
                try:
                    folder.rmdir()  # only an empty one goes
                except OSError:
                    break
                folder = folder.parent
        add_activity(conn, "delete", f"Deleted {title}.", {"system": system, "files": [item.name for item in files], "bytes": size})
    except sqlite3.OperationalError as exc:
        raise GamingError("The library is busy. Try again in a moment.") from exc
    finally:
        conn.close()
    return {"title": title, "files": len(files), "bytes": size}


PICTURE_MAX = 4 * 1024**2  # the page makes pictures smaller before it sends them


def picture_type(raw: bytes) -> str:
    if raw.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return ".webp"
    raise GamingError("This isn't a JPG, PNG or WebP picture.")


def set_picture(config: GamingConfig, game_id: str, raw: bytes | None) -> sqlite3.Row:
    """Give a game this picture, or with None take away the one it has."""
    conn = connect_db(config)
    try:
        row = game_row(conn, game_id)
        system, path = str(row["system"]), config.rom_root / str(row["relpath"])
        if raw is None:
            if row["artwork_relpath"]:
                current = (config.data_root / str(row["artwork_relpath"])).resolve()
                if not current.is_relative_to(config.artwork_root.resolve()):
                    raise GamingError("This picture isn't in Bothy's folder.")
                current.unlink(missing_ok=True)
        else:
            suffix = picture_type(raw)
            folder = config.artwork_root / system
            folder.mkdir(parents=True, exist_ok=True)
            partial = folder / f".{uuid.uuid4().hex}.partial"
            try:
                partial.write_bytes(raw)
                os.replace(partial, folder / f"{path.stem}{suffix}")
            finally:
                partial.unlink(missing_ok=True)
            for other in {".webp", ".png", ".jpg", ".jpeg"} - {suffix}:  # the one it replaces
                (folder / f"{path.stem}{other}").unlink(missing_ok=True)
        conn.execute("UPDATE games SET artwork_relpath=?,updated_at=? WHERE id=?", (find_artwork(config, system, path), utc_now(), game_id))
        return game_row(conn, game_id)
    except OSError as exc:
        raise GamingError(f"The picture couldn't be saved: {exc.strerror or exc}") from exc
    finally:
        conn.close()


def copy_import(config: GamingConfig, job_id: str, mount_id: str, system: str, selected: list[str]) -> dict[str, Any]:
    if not selected or len(selected) > 500:
        raise GamingError("Select between 1 and 500 files")
    mount = mount_by_id(config, mount_id)
    root = Path(mount["target"]).resolve()
    destination = config.bios_root if system == "bios" else config.rom_root / system
    if system != "bios" and (system not in SYSTEMS or system == "all"):
        raise GamingError("Unknown import system")
    destination.mkdir(parents=True, exist_ok=True)
    total_bytes = 0
    resolved_files: list[tuple[Path, Path]] = []
    seen_names: dict[str, Path] = {}
    grouped: set[Path] = set()  # files a sheet names: they must keep their names
    for rel in selected:
        if not isinstance(rel, str) or not rel or rel.startswith("/") or "\0" in rel:
            raise GamingError("Invalid USB path")
        source = (root / rel).resolve()
        try:
            source.relative_to(root)
        except ValueError as exc:
            raise GamingError("USB path escapes the mounted drive") from exc
        if source.is_symlink() or not source.is_file():
            raise GamingError(f"USB file is missing: {rel}")
        if system == "bios":
            if source.suffix.lower() not in {".bin", ".rom"}:
                raise GamingError("Only BIOS BIN/ROM files can be imported here")
        elif not upload_allowed(system, source.name):
            raise GamingError(f"Unsupported file for {SYSTEMS[system]['short']}: {source.name}")
        items = [source] if system == "bios" else with_parts(source)
        for item in items:
            # A sheet comes from the stick: what it names must be a game file on the stick too.
            item = item.resolve()
            if not item.is_relative_to(root) or not item.is_relative_to(source.parent):
                raise GamingError(f"{source.name} names a file outside its folder")
            if item != source and not upload_allowed(system, item.name) and item.suffix.lower() not in CUE_TRACKS | SOUND_TRACKS:
                raise GamingError(f"{source.name} names a file Bothy can't use: {item.name}")
            if not item.is_file():
                raise GamingError(f"{item.name} is missing on the USB drive. {source.name} needs it.")
            if len(items) > 1:
                grouped.add(item)
            name = item.relative_to(source.parent).as_posix()
            before = seen_names.setdefault(name.casefold(), item)
            if before != item:
                raise GamingError(f"Duplicate destination filename: {name}")
            target = destination / name
            if any(known == item for known, _target in resolved_files):
                continue
            total_bytes += item.stat().st_size
            if total_bytes > 50 * 1024**3:
                raise GamingError("Import exceeds the 50 GiB safety limit")
            resolved_files.append((item, target))
    free = shutil.disk_usage(config.data_root).free
    if total_bytes + 256 * 1024**2 > free:
        raise GamingError("Not enough free space for the selected import")
    copied = 0
    for index, (source, target) in enumerate(resolved_files, 1):
        target = target.resolve(strict=False)
        try:
            target.relative_to(destination.resolve())
        except ValueError as exc:
            raise GamingError("Import destination escaped the gaming directory") from exc
        JOBS.update(job_id, progress=index - 1, total=len(resolved_files), current=source.name, message=f"Copying {source.name}")
        if target.exists():
            if filecmp.cmp(source, target, shallow=False):
                continue  # already here
            if source in grouped:
                raise GamingError(f"Bothy already has a different {source.name}. Rename the game's files on the USB drive first.")
            base, suffix = target.stem, target.suffix
            counter = 2
            while target.exists():
                target = destination / f"{base} ({counter}){suffix}"
                counter += 1
        target.parent.mkdir(parents=True, exist_ok=True)
        partial = target.with_suffix(target.suffix + ".partial")
        with source.open("rb") as src, partial.open("wb") as dst:
            shutil.copyfileobj(src, dst, 1024 * 1024)
            dst.flush()
            os.fsync(dst.fileno())
        os.replace(partial, target)
        copied += target.stat().st_size
        JOBS.update(job_id, progress=index, total=len(resolved_files), current=source.name)
    scan = scan_library(config) if system != "bios" else None
    conn = connect_db(config)
    add_activity(conn, "import", f"Imported {len(selected)} {system.upper()} file(s) from USB.", {"bytes": copied, "system": system})
    conn.close()
    return {"ok": True, "files": len(selected), "bytes": copied, "scan": scan}


# BOTHY_GAMES_UPLOAD_V1: game and BIOS files sent from the Games page (through the Settings gateway, which checks
# the session). A file goes into its system's folder under the name it had; the library is scanned a few seconds after
# the last upload, so a folder of games is scanned once.
UPLOAD_NAME = re.compile(r"^[^/\\\x00-\x1f]{1,200}$")
UPLOAD_SPARE = 512 * 1024**2  # always leave this much free space
CUE_TRACKS = {".bin", ".img", ".sub"}  # the data tracks a .cue sheet names (indexed through the .cue)
SOUND_TRACKS = {".wav", ".mp3", ".flac", ".ogg"}  # music tracks it can name too
_scan_timer: threading.Timer | None = None
_scan_lock = threading.Lock()


def upload_allowed(system: str, name: str) -> bool:
    suffix = Path(name).suffix.lower()
    if system == "bios":
        return suffix in {".bin", ".rom"}
    definition = SYSTEMS.get(system)
    if not definition or system == "all":
        return False
    return suffix in definition["extensions"] or (system in {"psx", "ps2"} and suffix in CUE_TRACKS)


def upload_target(config: GamingConfig, system: str, name: str) -> Path:
    if system != "bios" and (system not in SYSTEMS or system == "all"):
        raise GamingError("Choose the system this game is for.")
    name = name.strip()
    if not UPLOAD_NAME.match(name) or name.startswith("."):
        raise GamingError("This file name can't be used.")
    if not upload_allowed(system, name):
        label = "BIOS" if system == "bios" else SYSTEMS[system]["short"]
        raise GamingError(f"{name} isn't a {label} file Bothy can use.")
    folder = config.bios_root if system == "bios" else config.rom_root / system
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / name
    stem, suffix, n = target.stem, target.suffix, 2
    while target.exists() or target.with_name("." + target.name + ".partial").exists():
        target = folder / f"{stem} ({n}){suffix}"
        n += 1
    return target


def receive_upload(stream: Any, target: Path, length: int) -> int:
    partial = target.with_name("." + target.name + ".partial")
    received = 0
    try:
        with partial.open("xb") as handle:
            while received < length:
                chunk = stream.read(min(1024 * 1024, length - received))
                if not chunk:
                    raise GamingError("The upload stopped before the whole file arrived.")
                handle.write(chunk)
                received += len(chunk)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(partial, target)
    except BaseException:
        try:
            partial.unlink()
        except OSError:
            pass
        raise
    return received


def scan_soon(config: GamingConfig, delay: float = 4.0) -> None:
    """Scans the library `delay` seconds after the last call; after a scan that is already running, once more."""
    global _scan_timer

    def scan() -> None:
        try:
            launch_job("scan", "Scan game library", lambda job_id: scan_library(config))
        except GamingError:
            scan_soon(config, delay)

    with _scan_lock:
        if _scan_timer is not None:
            _scan_timer.cancel()
        _scan_timer = threading.Timer(delay, scan)
        _scan_timer.daemon = True
        _scan_timer.start()


def ready_retroarch(config: GamingConfig) -> None:
    """Point RetroArch at Bothy's folders before it starts. A problem here must not keep a game from starting."""
    if session_state().get("active"):
        return
    try:
        changed = prepare_retroarch(config)
    except (OSError, ValueError, shutil.Error) as exc:
        print(f"gaming-api could not set RetroArch's folders: {exc}", file=sys.stderr, flush=True)
        return
    if changed:
        print(f"gaming-api set in RetroArch: {', '.join(changed)}", flush=True)


def ready_controllers(config: GamingConfig) -> None:
    """Set up the controllers that are connected. A game starts without this too, with the keyboard."""
    if session_state().get("active"):
        return
    try:
        changed = prepare_controllers(config)
    except (OSError, ValueError, LookupError) as exc:
        print(f"gaming-api could not set up the controllers: {exc!r}", file=sys.stderr, flush=True)
        return
    if changed:
        print(f"gaming-api set up controllers: {', '.join(changed)}", flush=True)


def create_state_backup(config: GamingConfig, job_id: str) -> dict[str, Any]:
    ready_retroarch(config)  # saves RetroArch still keeps in its own folder come along
    stamp = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())
    output = config.backup_root / f"bothy-gaming-state-{stamp}.tar.gz"
    roots = [config.metadata_root, config.saves_root, config.states_root, config.config_root, config.screenshots_root,
             config.artwork_root]
    JOBS.update(job_id, current=output.name, message="Creating gaming state backup")
    with tarfile.open(output, "w:gz", compresslevel=6) as archive:
        for root in roots:
            if root.exists():
                archive.add(root, arcname=root.relative_to(config.data_root), recursive=True)
        manifest = json.dumps(
            {"version": 1, "created_at": utc_now(), "contents": [str(path.relative_to(config.data_root)) for path in roots]},
            indent=2,
        ).encode()
        info = tarfile.TarInfo("bothy-gaming-backup.json")
        info.size = len(manifest)
        info.mtime = int(time.time())
        import io

        archive.addfile(info, io.BytesIO(manifest))
    hasher = hashlib.sha256()
    with output.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            hasher.update(chunk)
    digest = hasher.hexdigest()
    checksum = output.with_suffix(output.suffix + ".sha256")
    checksum.write_text(f"{digest}  {output.name}\n", encoding="utf-8")
    os.chmod(output, 0o600)
    os.chmod(checksum, 0o600)
    conn = connect_db(config)
    add_activity(conn, "backup", f"Created gaming state backup {output.name}.", {"sha256": digest, "size": output.stat().st_size})
    conn.close()
    return {"ok": True, "path": str(output), "name": output.name, "sha256": digest, "size": output.stat().st_size}


class GamingHandler(BaseHTTPRequestHandler):
    server_version = "BothyGaming/1.0"
    protocol_version = "HTTP/1.1"

    @property
    def config(self) -> GamingConfig:
        return self.server.config  # type: ignore[attr-defined]

    def log_message(self, fmt: str, *args: Any) -> None:
        sys.stdout.write(f"gaming-api {self.address_string()} {fmt % args}\n")
        sys.stdout.flush()

    def local_client(self) -> bool:
        proxy = self.headers.get("X-Bothy-Proxy", "")
        if proxy:
            if proxy != "gaming-v1":
                return False
            return is_loopback(self.headers.get("X-Bothy-Client-IP", ""))
        return is_loopback(str(self.client_address[0]))

    def json_response(self, status: int, value: Any) -> None:
        raw = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        if len(raw) > MAX_RESPONSE:
            raw = json.dumps({"ok": False, "error": "response_too_large"}).encode()
            status = 500
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(raw)

    def error_response(self, status: int, message: str, code: str = "error") -> None:
        self.json_response(status, {"ok": False, "error": code, "message": message})

    def read_json(self) -> dict[str, Any]:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as exc:
            raise GamingError("Invalid Content-Length") from exc
        if length < 0 or length > MAX_BODY:
            raise GamingError("Request body is too large")
        raw = self.rfile.read(length) if length else b"{}"
        try:
            value = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise GamingError("Request body is not valid JSON") from exc
        if not isinstance(value, dict):
            raise GamingError("Request body must be a JSON object")
        return value

    def same_origin(self) -> bool:
        fetch_site = self.headers.get("Sec-Fetch-Site", "").lower()
        if fetch_site == "cross-site":
            return False
        origin = self.headers.get("Origin", "").strip()
        if not origin:
            return True
        try:
            parsed = urllib.parse.urlsplit(origin)
        except ValueError:
            return False
        host = self.headers.get("Host", "").lower().rstrip(".")
        return parsed.scheme in {"http", "https"} and parsed.netloc.lower().rstrip(".") == host

    def require_local(self) -> bool:
        if self.local_client() and self.same_origin():
            return True
        message = "This works only on the Bothy's own screen." if not self.local_client() else "Cross-origin Gaming actions are not allowed."
        self.error_response(403, message, "local_only" if not self.local_client() else "bad_origin")
        return False

    def parse_query(self) -> tuple[str, dict[str, list[str]]]:
        parsed = urllib.parse.urlsplit(self.path)
        return parsed.path.rstrip("/") or "/", urllib.parse.parse_qs(parsed.query, keep_blank_values=True)

    def gateway_ok(self) -> bool:
        token = os.environ.get("BOTHY_GATEWAY_TOKEN", "")
        return bool(token) and is_loopback(str(self.client_address[0])) and \
            hmac.compare_digest(self.headers.get("X-Bothy-Gateway", ""), token)

    def do_PUT(self) -> None:  # noqa: N802
        """BOTHY_GAMES_UPLOAD_V1: PUT /api/upload?system=snes&name=Game.sfc with the file as the body; a game's
        picture with system=picture&game=<id>."""
        path, query = self.parse_query()
        if path != "/api/upload":
            self.close_connection = True
            self.error_response(404, "Unknown Gaming Hub endpoint", "not_found")
            return
        if not self.gateway_ok():
            self.close_connection = True
            self.error_response(403, "Uploads come through the Bothy Settings gateway.", "gateway_required")
            return
        # check=1&size=<bytes> without a body: only say whether this file would be taken (the page asks first).
        checking = query.get("check") == ["1"]
        try:
            length = int((query.get("size") or ["-1"])[0] if checking else self.headers.get("Content-Length", "-1"))
        except ValueError:
            length = -1
        try:
            if length < 1:
                raise GamingError("The file is empty.")
            if length > int(self.config.raw.get("max_import_bytes") or 50 * 1024**3):
                raise GamingError("This file is larger than Bothy accepts for games.")
            if length + UPLOAD_SPARE > shutil.disk_usage(self.config.data_root).free:
                raise GamingError("There isn't enough free space on the Bothy for this file.")
            system = (query.get("system") or [""])[0]
            game_id = (query.get("game") or [""])[0]
            target = None
            if system == "picture":
                conn = connect_db(self.config)
                try:
                    game_row(conn, game_id)
                finally:
                    conn.close()
                if length > PICTURE_MAX:
                    raise GamingError("This picture is larger than 4 MB.")
            else:
                target = upload_target(self.config, system, (query.get("name") or [""])[0])
        except GamingError as exc:
            # Refused before reading the file: answer first, then take in a little more of it, so the answer
            # reaches the gateway before the connection closes.
            self.close_connection = True
            self.error_response(400, str(exc), "invalid_request")
            if checking:
                return
            try:
                self.connection.settimeout(3)
                left = min(max(length, 0), 8 * 1024 * 1024)
                while left > 0:
                    chunk = self.rfile.read(min(65536, left))
                    if not chunk:
                        break
                    left -= len(chunk)
            except OSError:
                pass
            return
        if checking:
            self.json_response(200, {"ok": True, "check": True, "name": target.name if target else ""})
            return
        try:
            if target is None:
                raw = self.rfile.read(length)
                if len(raw) != length:
                    raise GamingError("The upload stopped before the whole file arrived.")
                row = set_picture(self.config, game_id, raw)
                self.json_response(201, {"ok": True, "game": row_to_game(row, self.config, detect_engines(self.config))})
                return
            size = receive_upload(self.rfile, target, length)
        except GamingError as exc:
            self.close_connection = True
            self.error_response(400, str(exc), "invalid_request")
            return
        except OSError as exc:
            self.close_connection = True
            self.error_response(500, f"The file couldn't be saved: {exc.strerror or exc}", "write_failed")
            return
        conn = connect_db(self.config)
        add_activity(conn, "upload", f"Uploaded {target.name} ({system.upper()}).", {"bytes": size, "system": system})
        conn.close()
        if system != "bios":
            scan_soon(self.config)
        self.json_response(201, {"ok": True, "name": target.name, "system": system, "size": size})

    def do_GET(self) -> None:  # noqa: N802
        try:
            consume_session_result(self.config)
            path, query = self.parse_query()
            if path in {"/health", "/api/health"}:
                self.json_response(200, {"ok": True, "version": VERSION, "marker": MARKER})
            elif path == "/api/status":
                self.handle_status()
            elif path == "/api/library":
                self.handle_library(query)
            elif path == "/api/game":
                self.handle_game(query)
            elif path == "/api/activity":
                self.handle_activity()
            elif path == "/api/jobs":
                self.json_response(200, {"ok": True, "jobs": JOBS.list()})
            elif path == "/api/usb":
                self.json_response(200, {"ok": True, "mounts": find_mounts(self.config), "local_actions": self.local_client()})
            elif path == "/api/usb/files":
                mount_id = (query.get("mount_id") or [""])[0]
                system = (query.get("system") or [""])[0]
                self.json_response(200, {"ok": True, "files": usb_candidates(self.config, mount_id, system)})
            elif path == "/api/artwork":
                self.handle_artwork(query)
            else:
                self.error_response(404, "Unknown Gaming Hub endpoint", "not_found")
        except GamingError as exc:
            self.error_response(400, str(exc), "invalid_request")
        except Exception as exc:  # noqa: BLE001
            traceback.print_exc()
            self.error_response(500, str(exc), "internal_error")

    def do_POST(self) -> None:  # noqa: N802
        try:
            path, _query = self.parse_query()
            body = self.read_json()
            if not self.same_origin():
                self.error_response(403, "Cross-origin Gaming actions are not allowed.", "bad_origin")
                return
            if path == "/api/favorite":
                game_id = str(body.get("id") or "")
                favorite = bool(body.get("favorite"))
                conn = connect_db(self.config)
                cursor = conn.execute("UPDATE games SET favorite=?,updated_at=? WHERE id=?", (1 if favorite else 0, utc_now(), game_id))
                conn.close()
                if not cursor.rowcount:
                    raise GamingError("Game was not found")
                self.json_response(200, {"ok": True, "id": game_id, "favorite": favorite})
                return
            if path == "/api/import" and self.gateway_ok() and isinstance(body.get("items"), list):
                mount_id = str(body.get("mount_id") or "")
                items = body["items"]
                job = launch_job("import", "Add games from USB", lambda job_id: import_items(self.config, job_id, mount_id, items))
                self.json_response(202, {"ok": True, "job": job})
                return
            if path == "/api/stop" and self.gateway_ok():
                # The Bothy's own page is closed while a game runs, so this is how a game is stopped in practice.
                self.json_response(200, helper_request("stop", timeout=45))
                return
            if path in {"/api/delete", "/api/picture/remove"}:
                # For good, so with the Settings PIN, on the Bothy's own screen too.
                if not self.gateway_ok():
                    self.error_response(403, "This needs the Bothy Settings gateway.", "gateway_required")
                elif path == "/api/delete":
                    self.json_response(200, {"ok": True, **delete_game(self.config, str(body.get("id") or ""))})
                else:
                    row = set_picture(self.config, str(body.get("id") or ""), None)
                    self.json_response(200, {"ok": True, "game": row_to_game(row, self.config, detect_engines(self.config))})
                return
            if not self.require_local():
                return
            if path == "/api/import" and isinstance(body.get("items"), list):
                mount_id = str(body.get("mount_id") or "")
                items = body["items"]
                job = launch_job("import", "Add games from USB", lambda job_id: import_items(self.config, job_id, mount_id, items))
                self.json_response(202, {"ok": True, "job": job})
                return
            if path == "/api/scan":
                job = launch_job("scan", "Scan game library", self.scan_worker)
                self.json_response(202, {"ok": True, "job": job})
            elif path == "/api/launch":
                self.handle_launch(body)
            elif path == "/api/menu":
                ready_retroarch(self.config)
                ready_controllers(self.config)
                response = helper_request("menu", {"delay_seconds": 1.4})
                self.json_response(202, response)
            elif path == "/api/stop":
                self.json_response(200, helper_request("stop", timeout=45))
            elif path == "/api/import":
                mount_id = str(body.get("mount_id") or "")
                system = str(body.get("system") or "")
                files = body.get("files")
                if not isinstance(files, list) or not all(isinstance(item, str) for item in files):
                    raise GamingError("files must be a list of USB paths")
                job = launch_job("import", "Import games from USB", lambda job_id: copy_import(self.config, job_id, mount_id, system, files))
                self.json_response(202, {"ok": True, "job": job})
            elif path == "/api/backup":
                job = launch_job("backup", "Create gaming state backup", lambda job_id: create_state_backup(self.config, job_id))
                self.json_response(202, {"ok": True, "job": job})
            else:
                self.error_response(404, "Unknown Gaming Hub endpoint", "not_found")
        except GamingError as exc:
            self.error_response(400, str(exc), "invalid_request")
        except Exception as exc:  # noqa: BLE001
            traceback.print_exc()
            self.error_response(500, str(exc), "internal_error")

    def scan_worker(self, job_id: str) -> dict[str, Any]:
        def progress(**values: Any) -> None:
            JOBS.update(job_id, progress=values["index"], total=values["total"], current=values["current"], message="Scanning library")

        return scan_library(self.config, progress=progress)

    def handle_status(self) -> None:
        conn = connect_db(self.config)
        try:
            counts = library_counts(conn)
            total = sum(counts.values())
            last_scan_raw = get_setting(conn, "last_scan", "")
            last_session = json.loads(get_setting(conn, "last_session", "null"))
            try:
                last_scan = json.loads(last_scan_raw) if last_scan_raw else None
            except json.JSONDecodeError:
                last_scan = None
        finally:
            conn.close()
        engines = detect_engines(self.config)
        status = {
            "ok": True,
            "version": VERSION,
            "marker": MARKER,
            "local_actions": self.local_client(),
            "data_root": str(self.config.data_root),
            "rom_root": str(self.config.rom_root),
            "systems": {key: {**value, "extensions": list(value.get("extensions", ())), "core_candidates": list(value.get("core_candidates", ())) } for key, value in SYSTEMS.items() if key != "all"},
            "counts": counts,
            "game_count": total,
            "engines": engines,
            "diagnostics": {"xwayland": bool(shutil.which("Xwayland"))},
            "bios": detect_bios(self.config),
            "controllers": detect_controllers(),
            "disk": disk_status(self.config),
            "session": session_state(),
            "last_scan": last_scan,
            "last_session": last_session,
            "jobs": JOBS.list()[:8],
            "install_command": "sudo bothy-gaming-install-emulators",
            "backup_root": str(self.config.backup_root),
        }
        self.json_response(200, status)

    def handle_library(self, query: dict[str, list[str]]) -> None:
        system = (query.get("system") or ["all"])[0]
        if system not in SYSTEMS:
            raise GamingError("Unknown system filter")
        text = (query.get("q") or [""])[0].strip()[:120]
        favorite = (query.get("favorite") or ["0"])[0] in {"1", "true", "yes"}
        recent = (query.get("recent") or ["0"])[0] in {"1", "true", "yes"}
        try:
            limit = min(250, max(1, int((query.get("limit") or ["120"])[0])))
            offset = max(0, int((query.get("offset") or ["0"])[0]))
        except ValueError as exc:
            raise GamingError("Invalid pagination") from exc
        where = ["missing=0"]
        values: list[Any] = []
        if system != "all":
            where.append("system=?")
            values.append(system)
        if text:
            where.append("title LIKE ? ESCAPE '\\'")
            escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            values.append(f"%{escaped}%")
        if favorite:
            where.append("favorite=1")
        # The id at the end keeps the order the same from one page of the list to the next.
        order = ("last_played IS NULL, last_played DESC, title COLLATE NOCASE" if recent else "favorite DESC,title COLLATE NOCASE") + ",id"
        conn = connect_db(self.config)
        try:
            total = int(conn.execute(f"SELECT COUNT(*) FROM games WHERE {' AND '.join(where)}", values).fetchone()[0])
            rows = conn.execute(
                f"SELECT * FROM games WHERE {' AND '.join(where)} ORDER BY {order} LIMIT ? OFFSET ?",
                [*values, limit, offset],
            ).fetchall()
        finally:
            conn.close()
        engines = detect_engines(self.config)
        self.json_response(200, {"ok": True, "games": [row_to_game(row, self.config, engines) for row in rows], "total": total, "limit": limit, "offset": offset})

    def handle_game(self, query: dict[str, list[str]]) -> None:
        game_id = (query.get("id") or [""])[0]
        conn = connect_db(self.config)
        try:
            row = game_row(conn, game_id)
        finally:
            conn.close()
        files = game_files(self.config, str(row["system"]), str(row["relpath"]))
        self.json_response(200, {"ok": True, "game": row_to_game(row, self.config, detect_engines(self.config)),
                                 "files": [item.name for item in files],
                                 "files_size_label": human_size(sum(item.stat().st_size for item in files))})

    def handle_activity(self) -> None:
        conn = connect_db(self.config)
        try:
            rows = conn.execute("SELECT created_at,kind,message,details_json FROM activity ORDER BY id DESC LIMIT 100").fetchall()
        finally:
            conn.close()
        values = []
        for row in rows:
            try:
                details = json.loads(row["details_json"])
            except json.JSONDecodeError:
                details = {}
            values.append({"created_at": row["created_at"], "kind": row["kind"], "message": row["message"], "details": details})
        self.json_response(200, {"ok": True, "activity": values})

    def handle_artwork(self, query: dict[str, list[str]]) -> None:
        game_id = (query.get("id") or [""])[0]
        conn = connect_db(self.config)
        try:
            row = conn.execute("SELECT artwork_relpath FROM games WHERE id=?", (game_id,)).fetchone()
        finally:
            conn.close()
        if not row or not row[0]:
            self.send_error(404)
            return
        path = (self.config.data_root / str(row[0])).resolve()
        try:
            path.relative_to(self.config.artwork_root.resolve())
        except ValueError:
            self.send_error(403)
            return
        if not path.is_file() or path.is_symlink():
            self.send_error(404)
            return
        if path.stat().st_size > 16 * 1024 * 1024:
            self.send_error(413)
            return
        raw = path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(path.name)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "private, max-age=3600")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(raw)

    def handle_launch(self, body: dict[str, Any]) -> None:
        game_id = str(body.get("id") or "")
        conn = connect_db(self.config)
        try:
            row = conn.execute("SELECT id,system,relpath,title FROM games WHERE id=? AND missing=0", (game_id,)).fetchone()
        finally:
            conn.close()
        if not row:
            raise GamingError("Game was not found")
        resolve_game_path(self.config, str(row["system"]), str(row["relpath"]))
        ready_retroarch(self.config)
        ready_controllers(self.config)
        response = helper_request(
            "launch",
            {
                "game_id": row["id"],
                "system": row["system"],
                "relpath": row["relpath"],
                "title": row["title"],
                "delay_seconds": 1.4,
            },
        )
        conn = connect_db(self.config)
        add_activity(conn, "launch", f"Launching {row['title']}.", {"game_id": row["id"], "system": row["system"]})
        conn.close()
        self.json_response(202, response)


class GamingServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address: tuple[str, int], config: GamingConfig):
        super().__init__(address, GamingHandler)
        self.config = config


def main() -> int:
    parser = argparse.ArgumentParser(description="Bothy Gaming Hub API")
    parser.add_argument("--config", default=str(Path("/etc/bothy-gaming.json")))
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    config = load_config(Path(args.config))
    ensure_layout(config)
    if args.self_test:
        conn = connect_db(config)
        conn.execute("SELECT 1").fetchone()
        conn.close()
        print(json.dumps({"ok": True, "version": VERSION, "data_root": str(config.data_root), "systems": len(SYSTEMS) - 1}))
        return 0
    # Keep the first page load responsive: scan in a background thread only when no prior scan exists.
    conn = connect_db(config)
    first_scan = not bool(get_setting(conn, "last_scan", ""))
    conn.close()
    if first_scan:
        try:
            launch_job("scan", "Initial game library scan", lambda job_id: scan_library(config, progress=lambda **values: JOBS.update(job_id, progress=values["index"], total=values["total"], current=values["current"], message="Scanning library")))
        except GamingError:
            pass
    server = GamingServer((config.host, config.port), config)
    print(f"Bothy Gaming Hub v{VERSION} listening on {config.host}:{config.port}", flush=True)
    try:
        server.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
