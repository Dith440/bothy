#!/usr/bin/env python3
# BOTHY_RELEASE2A_GATEWAY_GUARD_V1
# BOTHY_RELEASE4B_MEDIA_RELIABILITY_V1
"""Bothy Media Vault API.

Small, dependency-free media index and range-capable file server for a small offline computer.
The service is intentionally read-only with respect to the configured media root.
"""
from __future__ import annotations

import argparse
import contextlib
import glob
import errno
import hashlib
import hmac
import html
import json
import logging
import mimetypes
import os
import queue
import re
import shutil
import sqlite3
import subprocess
import threading
import time
import urllib.parse
from dataclasses import dataclass
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Iterable
import sys

sys.path.insert(0, "/usr/local/lib/bothy")
import bothy_conf  # noqa: E402  (deck settings: content folder, desktop user)

APP_VERSION = "1.2.0-release4b"
DEFAULT_CONFIG = "/etc/bothy-media/config.json"
GATEWAY_MARKER = os.environ.get("BOTHY_GATEWAY_TOKEN", "")
LOG = logging.getLogger("bothy-media")

VIDEO_EXTS = {".mp4", ".m4v", ".mov", ".webm", ".mkv", ".avi", ".ts", ".m2ts", ".mts", ".mpg", ".mpeg"}
AUDIO_EXTS = {".mp3", ".m4a", ".aac", ".ogg", ".opus", ".wav", ".flac"}
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".avif"}
SUBTITLE_EXTS = {".vtt", ".srt"}
DIRECT_PLAY_EXTS = {".mp4", ".m4v", ".mov", ".webm", ".mp3", ".m4a", ".aac", ".ogg", ".opus", ".wav", ".flac", ".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"}
# Media Trash empties itself after this many days, like the Notes and Waypoints trash.
TRASH_DAYS = 30
SKIP_DIRS = {".git", ".trash", ".trashes", "@eadir", "lost+found", "system volume information", "$recycle.bin"}
CATEGORY_DIRS = {
    "movie": {"movie", "movies", "film", "films", "filme"},
    "series": {"series", "tv", "shows", "show", "serien"},
    "photo": {"photo", "photos", "picture", "pictures", "bilder", "images"},
    "music": {"music", "musik", "audio"},
    "recording": {"recording", "recordings", "aufnahme", "aufnahmen"},
}
ART_NAMES = ("poster", "cover", "folder", "thumb", "thumbnail", "backdrop", "fanart")
EPISODE_RE = re.compile(r"(?i)(?P<series>.*?)[ ._\-]+s(?P<season>\d{1,2})e(?P<episode>\d{1,3})(?:[ ._\-]+(?P<title>.*))?$")
YEAR_RE = re.compile(r"(?:^|[ ._\-(])((?:19|20)\d{2})(?:$|[ ._\-)])")
SEASON_DIR_RE = re.compile(r"(?i)(?:season|staffel)[ ._\-]*(\d{1,2})")

ITEM_COLUMNS = (
    "id", "relpath", "kind", "title", "sort_title", "year", "series_title", "season", "episode",
    "episode_title", "duration", "width", "height", "video_codec", "audio_codec", "container",
    "size", "mtime", "art_relpath", "added_at", "updated_at",
)
ITEM_COLUMN_SQL = ",".join(ITEM_COLUMNS)
ITEM_PLACEHOLDERS = ",".join("?" for _ in ITEM_COLUMNS)
ITEM_TABLE_SQL = """
CREATE TABLE items (
    id TEXT PRIMARY KEY,
    relpath TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    sort_title TEXT NOT NULL,
    year INTEGER,
    series_title TEXT,
    season INTEGER,
    episode INTEGER,
    episode_title TEXT,
    duration REAL DEFAULT 0,
    width INTEGER DEFAULT 0,
    height INTEGER DEFAULT 0,
    video_codec TEXT,
    audio_codec TEXT,
    container TEXT,
    size INTEGER DEFAULT 0,
    mtime REAL DEFAULT 0,
    art_relpath TEXT,
    added_at REAL NOT NULL,
    updated_at REAL NOT NULL
);
CREATE INDEX idx_items_kind ON items(kind);
CREATE INDEX idx_items_series ON items(series_title, season, episode);
CREATE INDEX idx_items_title ON items(sort_title);
"""


class ScanCancelled(RuntimeError):
    pass


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def safe_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


# BOTHY_MEDIA_UPLOAD_V1: files sent from the Media page (through the Settings gateway, which checks the session).
# Each kind of upload goes into its own folder of the library, under the name it had, and the library is scanned.
UPLOAD_FOLDERS = {"movie": "movies", "series": "series", "music": "music", "photo": "photos", "recording": "recordings"}
UPLOAD_TYPES = {
    "movie": VIDEO_EXTS | SUBTITLE_EXTS | IMAGE_EXTS,
    "series": VIDEO_EXTS | SUBTITLE_EXTS | IMAGE_EXTS,
    "recording": VIDEO_EXTS | AUDIO_EXTS | SUBTITLE_EXTS,
    "music": AUDIO_EXTS | IMAGE_EXTS,
    "photo": IMAGE_EXTS,
}
UPLOAD_MAX = 64 * 1024**3
UPLOAD_SPARE = 512 * 1024**2  # always leave this much free space
UPLOAD_NAME = re.compile(r"^[^/\\\x00-\x1f]{1,200}$")


def upload_target(root: Path, category: str, name: str) -> Path:
    """Where an upload goes: <library>/<folder>/<name>, with " (2)" and so on when that name is taken."""
    if category not in UPLOAD_FOLDERS:
        raise ValueError("Choose what kind of media this is.")
    name = name.strip()
    if not UPLOAD_NAME.match(name) or name.startswith(".") or name in {".", ".."}:
        raise ValueError("This file name can't be used.")
    suffix = Path(name).suffix.lower()
    if suffix not in UPLOAD_TYPES[category]:
        kinds = {"photo": "pictures", "music": "music files"}.get(category, "videos")
        raise ValueError(f"{name} isn't one of the {kinds} Bothy can play here.")
    folder = (root / UPLOAD_FOLDERS[category]).resolve()
    if os.path.commonpath((str(root.resolve()), str(folder))) != str(root.resolve()):
        raise ValueError("The media folder isn't inside the library.")
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / name
    stem, n = Path(name).stem, 2
    while target.exists() or target.with_name("." + target.name + ".partial").exists():
        target = folder / f"{stem} ({n}){suffix}"
        n += 1
    return target


# BOTHY_MEDIA_PLAYBACK_V3: what a browser can't play is repackaged or converted while it plays.
# Browsers play H.264, VP8/VP9 and AV1 video; Chromium on the device has no H.265 (HEVC) decoder, so such a film
# played with sound and no picture. "direct": the file as it is (with seeking by byte range). "remux": the video is
# fine but the container isn't (H.264 in MKV, AVI, TS) - repacked as fragmented MP4, almost no CPU. "convert": the
# video is re-encoded to H.264 while playing (a Pi 5 does 1080p at about 1.7x real time).
BROWSER_VIDEO = {"h264", "vp8", "vp9", "av1"}
BROWSER_AUDIO = {"aac", "mp3", "opus", "vorbis", "flac"}
COPY_AUDIO_TO_MP4 = {"aac", "mp3"}
PLAY_CONTAINERS = {".mp4", ".m4v", ".mov", ".webm"}


def play_mode(ext: str, video_codec: str, audio_codec: str) -> str:
    video, audio = (video_codec or "").lower(), (audio_codec or "").lower()
    if not video:  # music, recordings and photos play as they are
        return "direct"
    if video in BROWSER_VIDEO and ext in PLAY_CONTAINERS and (not audio or audio in BROWSER_AUDIO):
        return "direct"
    return "remux" if video in BROWSER_VIDEO else "convert"


def stream_command(ffmpeg: str, path: Path, mode: str, start: float, audio_codec: str) -> list[str]:
    cmd = [ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin"]
    if start > 0:
        cmd += ["-ss", f"{start:.3f}"]
    cmd += ["-i", str(path), "-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn", "-map_chapters", "-1", "-map_metadata", "-1"]
    if mode == "convert":
        cmd += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
                "-vf", "scale='trunc(min(1920,iw)/2)*2':-2", "-g", "50"]
    else:
        cmd += ["-c:v", "copy"]
    if (audio_codec or "").lower() in COPY_AUDIO_TO_MP4:
        cmd += ["-c:a", "copy"]
    else:
        cmd += ["-c:a", "aac", "-b:a", "192k", "-ac", "2"]
    return cmd + ["-f", "mp4", "-movflags", "frag_keyframe+empty_moov+default_base_moof", "pipe:1"]


def discard_body(handler: Any, length: int, limit: int = 8 * 1024 * 1024) -> None:
    """After an early answer: read (and drop) up to `limit` bytes of the rest, then close the connection."""
    handler.close_connection = True
    try:
        handler.connection.settimeout(3)
        left = min(length, limit)
        while left > 0:
            chunk = handler.rfile.read(min(65536, left))
            if not chunk:
                break
            left -= len(chunk)
    except OSError:
        pass


def receive_upload(stream: Any, target: Path, length: int) -> int:
    """Writes `length` bytes from the request into a hidden partial file, then puts it in place."""
    partial = target.with_name("." + target.name + ".partial")
    received = 0
    try:
        with partial.open("xb") as handle:
            while received < length:
                chunk = stream.read(min(1024 * 1024, length - received))
                if not chunk:
                    raise ValueError("The upload stopped before the whole file arrived.")
                handle.write(chunk)
                received += len(chunk)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(partial, target)
    except BaseException:
        with contextlib.suppress(OSError):
            partial.unlink()
        raise
    return received


def safe_float(value: Any, default: float = 0.0) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def safe_bool(value: Any, default: bool = False) -> bool:
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        lowered = value.strip().casefold()
        if lowered in {"1", "true", "yes", "on"}:
            return True
        if lowered in {"0", "false", "no", "off"}:
            return False
        return default
    return bool(value)


def clean_title(raw: str) -> str:
    value = raw.replace("_", " ").replace(".", " ")
    value = re.sub(r"\s+", " ", value).strip(" -_")
    return value or "Untitled"


def title_sort_key(title: str) -> str:
    lowered = title.casefold().strip()
    for prefix in ("the ", "a ", "an ", "der ", "die ", "das ", "ein ", "eine "):
        if lowered.startswith(prefix):
            return lowered[len(prefix):]
    return lowered


def item_id(relpath: str) -> str:
    return hashlib.sha1(relpath.encode("utf-8", "surrogateescape")).hexdigest()[:20]


def series_id(name: str) -> str:
    return "series-" + hashlib.sha1(name.encode("utf-8", "surrogateescape")).hexdigest()[:16]


def format_bytes(value: int) -> str:
    size = float(max(0, value))
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if size < 1024 or unit == "TB":
            return f"{size:.0f} {unit}" if unit in {"B", "KB"} else f"{size:.1f} {unit}"
        size /= 1024
    return f"{size:.1f} TB"


@dataclass(frozen=True)
class Config:
    media_root: Path
    bind: str
    port: int
    database: Path
    artwork_dir: Path
    scan_interval_minutes: int
    max_items_per_request: int
    thumbnail_width: int
    scan_on_startup: bool
    thumbnail_on_scan: bool
    thumbnail_delay_ms: int

    @classmethod
    def load(cls, path: str) -> "Config":
        data: dict[str, Any] = {}
        try:
            with open(path, "r", encoding="utf-8") as handle:
                data = json.load(handle)
        except FileNotFoundError:
            LOG.warning("Config %s does not exist; using defaults", path)
        return cls(
            media_root=Path(data.get("media_root", bothy_conf.content("media"))).resolve(),
            bind=str(os.environ.get("BOTHY_MEDIA_BIND") or data.get("bind", "127.0.0.1")),
            port=max(1, min(65535, safe_int(data.get("port"), 8097))),
            database=Path(data.get("database", "/var/lib/bothy-media/media.db")),
            artwork_dir=Path(data.get("artwork_dir", "/var/lib/bothy-media/artwork")),
            scan_interval_minutes=max(0, safe_int(data.get("scan_interval_minutes"), 0)),
            max_items_per_request=max(24, min(2000, safe_int(data.get("max_items_per_request"), 500))),
            thumbnail_width=max(240, min(960, safe_int(data.get("thumbnail_width"), 384))),
            scan_on_startup=safe_bool(data.get("scan_on_startup"), False),
            thumbnail_on_scan=safe_bool(data.get("thumbnail_on_scan"), False),
            thumbnail_delay_ms=max(0, min(5000, safe_int(data.get("thumbnail_delay_ms"), 140))),
        )


class MediaVault:
    def __init__(self, config: Config):
        self.config = config
        self.root = config.media_root
        self.db_path = config.database
        self.artwork_dir = config.artwork_dir
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.artwork_dir.mkdir(parents=True, exist_ok=True)
        self.scan_lock = threading.Lock()
        self.scan_paused = threading.Event()
        self.scan_cancel = threading.Event()
        self.scan_state: dict[str, Any] = {
            "running": False,
            "started_at": None,
            "finished_at": None,
            "current": "",
            "phase": "idle",
            "seen": 0,
            "updated": 0,
            "added": 0,
            "changed": 0,
            "unchanged": 0,
            "skipped": 0,
            "removed": 0,
            "cancel_requested": False,
            "cancelled": False,
            "errors": [],
            "error": "",
        }
        self.thumb_queue: queue.Queue[str] = queue.Queue(maxsize=1500)
        self.thumb_enqueued: set[str] = set()
        self.thumb_lock = threading.Lock()
        self.stream_lock = threading.Lock()
        self.active_streams = 0
        self.stream_idle = threading.Event()
        self.stream_idle.set()
        self.ffprobe = shutil.which("ffprobe")
        self.ffmpeg = shutil.which("ffmpeg")
        self._init_db()
        threading.Thread(target=self._thumbnail_worker, name="media-thumbnails", daemon=True).start()

    def connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=30)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA synchronous=NORMAL")
        conn.execute("PRAGMA temp_store=MEMORY")
        conn.execute("PRAGMA busy_timeout=5000")
        conn.execute("PRAGMA foreign_keys=ON")
        return conn

    def _init_db(self) -> None:
        with self.connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS items (
                    id TEXT PRIMARY KEY,
                    relpath TEXT NOT NULL UNIQUE,
                    kind TEXT NOT NULL,
                    title TEXT NOT NULL,
                    sort_title TEXT NOT NULL,
                    year INTEGER,
                    series_title TEXT,
                    season INTEGER,
                    episode INTEGER,
                    episode_title TEXT,
                    duration REAL DEFAULT 0,
                    width INTEGER DEFAULT 0,
                    height INTEGER DEFAULT 0,
                    video_codec TEXT,
                    audio_codec TEXT,
                    container TEXT,
                    size INTEGER DEFAULT 0,
                    mtime REAL DEFAULT 0,
                    art_relpath TEXT,
                    added_at REAL NOT NULL,
                    updated_at REAL NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_items_kind ON items(kind);
                CREATE INDEX IF NOT EXISTS idx_items_series ON items(series_title, season, episode);
                CREATE INDEX IF NOT EXISTS idx_items_title ON items(sort_title);
                CREATE TABLE IF NOT EXISTS progress (
                    item_id TEXT PRIMARY KEY,
                    position REAL DEFAULT 0,
                    duration REAL DEFAULT 0,
                    completed INTEGER DEFAULT 0,
                    updated_at REAL NOT NULL
                );
                CREATE TABLE IF NOT EXISTS favorites (
                    item_id TEXT PRIMARY KEY,
                    created_at REAL NOT NULL
                );
                CREATE TABLE IF NOT EXISTS trash (
                    id TEXT PRIMARY KEY, relpath TEXT NOT NULL, created REAL NOT NULL,
                    size INTEGER NOT NULL, data TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS meta (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                """
            )
            conn.execute("INSERT OR REPLACE INTO meta(key,value) VALUES('schema_version','1')")

    def _under_root(self, path: Path) -> bool:
        try:
            return os.path.commonpath((str(self.root), str(path.resolve()))) == str(self.root)
        except (OSError, ValueError):
            return False

    def path_for_row(self, row: sqlite3.Row | dict[str, Any]) -> Path:
        relpath = str(row["relpath"])
        candidate = (self.root / relpath).resolve()
        if not self._under_root(candidate):
            raise ValueError("Path escapes media root")
        return candidate

    def _kind_from_path(self, relpath: Path) -> str | None:
        ext = relpath.suffix.lower()
        parts = [part.casefold() for part in relpath.parts]
        first = parts[0] if parts else ""
        category: str | None = None
        for name, aliases in CATEGORY_DIRS.items():
            if first in aliases:
                category = name
                break
        if ext in IMAGE_EXTS:
            return "photo" if category in {None, "photo"} else None
        if ext in AUDIO_EXTS:
            return "recording" if category == "recording" else "music"
        if ext in VIDEO_EXTS:
            if category == "series":
                return "episode"
            if category == "recording":
                return "recording"
            return "movie" if category in {None, "movie"} else "movie"
        return None

    def _parse_names(self, relpath: Path, kind: str) -> dict[str, Any]:
        stem = relpath.stem
        title = clean_title(stem)
        year_match = YEAR_RE.search(stem)
        year = safe_int(year_match.group(1), 0) if year_match else None
        series_title = None
        season = None
        episode = None
        episode_title = None

        if kind == "episode":
            match = EPISODE_RE.match(stem)
            if match:
                parsed_series = clean_title(match.group("series"))
                parsed_episode_title = clean_title(match.group("title") or "")
                series_title = parsed_series if parsed_series != "Untitled" else None
                season = safe_int(match.group("season"), 0)
                episode = safe_int(match.group("episode"), 0)
                episode_title = parsed_episode_title if parsed_episode_title != "Untitled" else f"Episode {episode}"
            parts = relpath.parts
            # Typical layout: series/Show Name/Season 01/file.ext
            if not series_title and len(parts) >= 3:
                series_title = clean_title(parts[1])
            if season is None:
                for part in reversed(parts[:-1]):
                    season_match = SEASON_DIR_RE.search(part)
                    if season_match:
                        season = safe_int(season_match.group(1), 0)
                        break
            if episode is None:
                simple_episode = re.search(r"(?i)(?:episode|ep|e)[ ._\-]*(\d{1,3})", stem)
                episode = safe_int(simple_episode.group(1), 0) if simple_episode else 0
            if not episode_title:
                episode_title = title
            title = episode_title

        if kind == "movie" and year_match:
            title = clean_title(stem[:year_match.start()] or stem)

        if kind in {"photo", "recording"}:
            # Keep sortable date-like names readable without inventing metadata.
            title = clean_title(stem)

        return {
            "title": title,
            "sort_title": title_sort_key(title),
            "year": year,
            "series_title": series_title,
            "season": season,
            "episode": episode,
            "episode_title": episode_title,
        }

    def _find_art(self, file_path: Path, kind: str) -> str | None:
        if kind == "photo":
            return str(file_path.relative_to(self.root))
        search_dirs: list[Path] = [file_path.parent]
        if kind == "episode":
            parent = file_path.parent
            for _ in range(3):
                if parent == self.root or not self._under_root(parent):
                    break
                search_dirs.append(parent)
                parent = parent.parent
        for directory in search_dirs:
            try:
                entries = list(directory.iterdir())
            except (OSError, PermissionError):
                continue
            lower_map = {entry.name.casefold(): entry for entry in entries if entry.is_file()}
            for stem in ART_NAMES:
                for ext in IMAGE_EXTS:
                    candidate = lower_map.get(stem + ext)
                    if candidate and self._under_root(candidate):
                        return str(candidate.relative_to(self.root))
        return None

    def _probe(self, file_path: Path) -> dict[str, Any]:
        result: dict[str, Any] = {
            "duration": 0.0,
            "width": 0,
            "height": 0,
            "video_codec": "",
            "audio_codec": "",
            "container": file_path.suffix.lower().lstrip("."),
            "tag_title": "",
        }
        if not self.ffprobe or file_path.suffix.lower() not in VIDEO_EXTS | AUDIO_EXTS | IMAGE_EXTS:
            return result
        cmd = [
            self.ffprobe,
            "-v", "error",
            "-show_entries", "format=duration,format_name:format_tags=title:stream=codec_type,codec_name,width,height",
            "-of", "json",
            str(file_path),
        ]
        try:
            completed = subprocess.run(cmd, capture_output=True, text=True, timeout=25, check=False)
            if completed.returncode != 0:
                return result
            data = json.loads(completed.stdout or "{}")
            fmt = data.get("format") or {}
            result["duration"] = safe_float(fmt.get("duration"), 0.0)
            # The filename extension is more useful to the UI than ffprobe's generic 'mov' label for MP4.
            if not result["container"]:
                result["container"] = str(fmt.get("format_name") or "").split(",", 1)[0]
            result["tag_title"] = str((fmt.get("tags") or {}).get("title") or "").strip()
            for stream in data.get("streams") or []:
                if stream.get("codec_type") == "video" and not result["video_codec"]:
                    result["video_codec"] = str(stream.get("codec_name") or "")
                    result["width"] = safe_int(stream.get("width"), 0)
                    result["height"] = safe_int(stream.get("height"), 0)
                elif stream.get("codec_type") == "audio" and not result["audio_codec"]:
                    result["audio_codec"] = str(stream.get("codec_name") or "")
        except (OSError, subprocess.SubprocessError, json.JSONDecodeError):
            LOG.debug("ffprobe failed for %s", file_path, exc_info=True)
        return result

    def _iter_media_files(self) -> Iterable[tuple[Path, Path, str]]:
        if not self.root.is_dir():
            return
        for current, dirs, files in os.walk(self.root, followlinks=False):
            dirs[:] = [d for d in dirs if not d.startswith(".") and d.casefold() not in SKIP_DIRS]
            current_path = Path(current)
            for filename in files:
                if filename.startswith("."):
                    continue
                path = current_path / filename
                try:
                    relpath = path.relative_to(self.root)
                except ValueError:
                    continue
                kind = self._kind_from_path(relpath)
                if kind:
                    yield path, relpath, kind

    def _new_stage_database(self) -> tuple[Path, sqlite3.Connection]:
        stage = self.db_path.with_name(f".{self.db_path.name}.scan-{os.getpid()}-{time.time_ns()}.sqlite3")
        conn = sqlite3.connect(stage, timeout=30)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=DELETE")
        conn.execute("PRAGMA synchronous=NORMAL")
        conn.execute("PRAGMA temp_store=MEMORY")
        conn.executescript(ITEM_TABLE_SQL)
        return stage, conn

    @staticmethod
    def _remove_database_files(path: Path) -> None:
        for candidate in (path, Path(str(path) + "-wal"), Path(str(path) + "-shm")):
            try:
                candidate.unlink(missing_ok=True)
            except OSError:
                pass

    def _record_scan_error(self, relpath: str, message: str) -> None:
        self.scan_state["skipped"] = safe_int(self.scan_state.get("skipped")) + 1
        errors = self.scan_state.setdefault("errors", [])
        if isinstance(errors, list) and len(errors) < 20:
            errors.append({"path": relpath[:300], "error": str(message)[:300]})

    def cancel_scan(self) -> bool:
        if not self.scan_state.get("running"):
            return False
        self.scan_state["cancel_requested"] = True
        self.scan_cancel.set()
        return True

    def scan_async(self, reason: str = "manual") -> bool:
        if self.scan_state.get("running"):
            return False
        self.scan_cancel.clear()
        thread = threading.Thread(target=self.scan, kwargs={"reason": reason}, name="media-scan", daemon=True)
        thread.start()
        return True

    def scan(self, reason: str = "manual") -> None:
        if not self.scan_lock.acquire(blocking=False):
            return
        self.scan_cancel.clear()
        self.scan_paused.clear()
        self.scan_state.update({
            "running": True,
            "started_at": utc_now(),
            "finished_at": None,
            "current": "",
            "phase": "indexing",
            "seen": 0,
            "updated": 0,
            "added": 0,
            "changed": 0,
            "unchanged": 0,
            "skipped": 0,
            "removed": 0,
            "cancel_requested": False,
            "cancelled": False,
            "errors": [],
            "error": "",
            "reason": reason,
        })
        started = time.time()
        stage_path: Path | None = None
        stage_conn: sqlite3.Connection | None = None
        changed_ids: list[str] = []
        old_ids: set[str] = set()
        seen_ids: set[str] = set()
        summary: dict[str, Any] = {}
        try:
            if not self.root.is_dir():
                raise FileNotFoundError(f"Media root not found: {self.root}")
            with self.connect() as live:
                existing = {row["relpath"]: row for row in live.execute("SELECT * FROM items")}
                old_ids = {str(row["id"]) for row in existing.values()}
            stage_path, stage_conn = self._new_stage_database()
            now = time.time()
            insert_sql = f"INSERT INTO items({ITEM_COLUMN_SQL}) VALUES({ITEM_PLACEHOLDERS})"
            for path, relpath, kind in self._iter_media_files():
                while self.scan_paused.is_set() and not self.scan_cancel.wait(0.25):
                    pass
                if self.scan_cancel.is_set():
                    raise ScanCancelled("Library scan cancelled")
                rel = relpath.as_posix()
                self.scan_state["current"] = rel
                self.scan_state["seen"] += 1
                old = existing.get(rel)
                try:
                    stat = path.stat()
                except (OSError, PermissionError) as exc:
                    self._record_scan_error(rel, exc)
                    if old is not None:
                        stage_conn.execute(insert_sql, tuple(old[column] for column in ITEM_COLUMNS))
                        seen_ids.add(str(old["id"]))
                    continue
                ident = item_id(rel)
                seen_ids.add(ident)
                unchanged = old and safe_int(old["size"]) == stat.st_size and abs(safe_float(old["mtime"]) - stat.st_mtime) < 0.001
                if unchanged:
                    stage_conn.execute(insert_sql, tuple(old[column] for column in ITEM_COLUMNS))
                    self.scan_state["unchanged"] += 1
                else:
                    try:
                        naming = self._parse_names(relpath, kind)
                        probe = self._probe(path)
                        if probe.get("tag_title") and kind not in {"episode", "photo"}:
                            naming["title"] = clean_title(str(probe["tag_title"]))
                            naming["sort_title"] = title_sort_key(naming["title"])
                        art_relpath = self._find_art(path, kind)
                        added_at = safe_float(old["added_at"], now) if old is not None else now
                        values = (
                            ident, rel, kind, naming["title"], naming["sort_title"], naming["year"],
                            naming["series_title"], naming["season"], naming["episode"], naming["episode_title"],
                            probe["duration"], probe["width"], probe["height"], probe["video_codec"],
                            probe["audio_codec"], probe["container"], stat.st_size, stat.st_mtime,
                            art_relpath, added_at, now,
                        )
                        stage_conn.execute(insert_sql, values)
                        changed_ids.append(ident)
                        self.scan_state["updated"] += 1
                        if old is None:
                            self.scan_state["added"] += 1
                        else:
                            self.scan_state["changed"] += 1
                    except Exception as exc:
                        self._record_scan_error(rel, exc)
                        if old is not None:
                            stage_conn.execute(insert_sql, tuple(old[column] for column in ITEM_COLUMNS))
                        else:
                            seen_ids.discard(ident)
                if self.scan_state["seen"] % 50 == 0:
                    stage_conn.commit()
            if self.scan_cancel.is_set():
                raise ScanCancelled("Library scan cancelled")
            stage_conn.commit()
            self.scan_state["phase"] = "committing"
            removed = len(old_ids - seen_ids)
            summary = {
                "reason": reason,
                "seen": safe_int(self.scan_state.get("seen")),
                "added": safe_int(self.scan_state.get("added")),
                "changed": safe_int(self.scan_state.get("changed")),
                "unchanged": safe_int(self.scan_state.get("unchanged")),
                "skipped": safe_int(self.scan_state.get("skipped")),
                "removed": removed,
                "errors": list(self.scan_state.get("errors") or []),
                "cancelled": False,
            }
            with self.connect() as live:
                live.execute("ATTACH DATABASE ? AS scan_stage", (str(stage_path),))
                try:
                    live.execute("BEGIN IMMEDIATE")
                    live.execute("DELETE FROM items")
                    live.execute(f"INSERT INTO items({ITEM_COLUMN_SQL}) SELECT {ITEM_COLUMN_SQL} FROM scan_stage.items")
                    live.execute("DELETE FROM progress WHERE item_id NOT IN (SELECT id FROM items)")
                    live.execute("DELETE FROM favorites WHERE item_id NOT IN (SELECT id FROM items)")
                    finished = utc_now()
                    elapsed = round(time.time() - started, 2)
                    summary["finished_at"] = finished
                    summary["elapsed_seconds"] = elapsed
                    live.execute("INSERT OR REPLACE INTO meta(key,value) VALUES('last_scan',?)", (finished,))
                    live.execute("INSERT OR REPLACE INTO meta(key,value) VALUES('last_scan_reason',?)", (reason,))
                    live.execute("INSERT OR REPLACE INTO meta(key,value) VALUES('last_scan_summary',?)", (json.dumps(summary, ensure_ascii=False, separators=(",", ":")),))
                    live.commit()
                finally:
                    try:
                        live.execute("DETACH DATABASE scan_stage")
                    except sqlite3.Error:
                        pass
            self.scan_state["removed"] = removed
            for ident in changed_ids:
                if self.config.thumbnail_on_scan:
                    self.queue_thumbnail(ident)
        except ScanCancelled as exc:
            summary = {
                "reason": reason,
                "seen": safe_int(self.scan_state.get("seen")),
                "added": 0,
                "changed": 0,
                "unchanged": safe_int(self.scan_state.get("unchanged")),
                "skipped": safe_int(self.scan_state.get("skipped")),
                "removed": 0,
                "errors": list(self.scan_state.get("errors") or []),
                "cancelled": True,
                "message": str(exc),
                "finished_at": utc_now(),
                "elapsed_seconds": round(time.time() - started, 2),
            }
            self.scan_state["cancelled"] = True
        except Exception as exc:
            LOG.exception("Library scan failed")
            self.scan_state["error"] = str(exc)
            summary = {
                "reason": reason,
                "seen": safe_int(self.scan_state.get("seen")),
                "added": 0,
                "changed": 0,
                "unchanged": safe_int(self.scan_state.get("unchanged")),
                "skipped": safe_int(self.scan_state.get("skipped")),
                "removed": 0,
                "errors": list(self.scan_state.get("errors") or []),
                "cancelled": False,
                "error": str(exc),
                "finished_at": utc_now(),
                "elapsed_seconds": round(time.time() - started, 2),
            }
        finally:
            if stage_conn is not None:
                try:
                    stage_conn.close()
                except sqlite3.Error:
                    pass
            if stage_path is not None:
                self._remove_database_files(stage_path)
            self.scan_state["running"] = False
            self.scan_state["current"] = ""
            self.scan_state["phase"] = "idle"
            self.scan_state["finished_at"] = summary.get("finished_at") or utc_now()
            self.scan_state["elapsed_seconds"] = summary.get("elapsed_seconds", round(time.time() - started, 2))
            self.scan_state["last_summary"] = summary
            self.scan_cancel.clear()
            self.scan_paused.clear()
            self.scan_lock.release()

    def queue_thumbnail(self, ident: str) -> None:
        if not self.ffmpeg:
            return
        if self.cached_art(ident):
            return
        with self.thumb_lock:
            if ident in self.thumb_enqueued:
                return
            self.thumb_enqueued.add(ident)
        try:
            self.thumb_queue.put_nowait(ident)
        except queue.Full:
            with self.thumb_lock:
                self.thumb_enqueued.discard(ident)

    def _thumbnail_worker(self) -> None:
        while True:
            ident = self.thumb_queue.get()
            try:
                # Video playback always wins over cosmetic thumbnail work.
                self.stream_idle.wait()
                if self.config.thumbnail_delay_ms:
                    time.sleep(self.config.thumbnail_delay_ms / 1000.0)
                self._create_thumbnail(ident)
            except Exception:
                LOG.debug("Thumbnail generation failed for %s", ident, exc_info=True)
            finally:
                with self.thumb_lock:
                    self.thumb_enqueued.discard(ident)
                self.thumb_queue.task_done()

    def thumbnail_cache_path(self, ident: str) -> Path:
        return self.artwork_dir / f"{ident}-w{self.config.thumbnail_width}.jpg"

    def begin_stream(self) -> None:
        with self.stream_lock:
            self.active_streams += 1
            self.stream_idle.clear()

    def end_stream(self) -> None:
        with self.stream_lock:
            self.active_streams = max(0, self.active_streams - 1)
            if self.active_streams == 0:
                self.stream_idle.set()

    def item_count(self) -> int:
        with self.connect() as conn:
            row = conn.execute("SELECT COUNT(*) AS n FROM items").fetchone()
        return safe_int(row["n"] if row else 0)

    def _create_thumbnail(self, ident: str) -> None:
        if not self.ffmpeg:
            return
        with self.connect() as conn:
            row = conn.execute("SELECT * FROM items WHERE id=?", (ident,)).fetchone()
        if not row:
            return
        cache = self.thumbnail_cache_path(ident)
        if cache.exists():
            return
        try:
            media_path = self.path_for_row(row)
        except ValueError:
            return
        source = media_path
        if row["art_relpath"]:
            candidate = (self.root / row["art_relpath"]).resolve()
            if self._under_root(candidate) and candidate.is_file():
                source = candidate
        ext = source.suffix.lower()
        temp = cache.with_suffix(".tmp.jpg")
        scale = f"scale='min({self.config.thumbnail_width},iw)':-2"
        cmd = [self.ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-threads", "1", "-filter_threads", "1"]
        if ext in VIDEO_EXTS:
            duration = safe_float(row["duration"], 0.0)
            seek = min(max(3.0, duration * 0.08), max(3.0, duration - 1.0)) if duration else 4.0
            cmd += ["-ss", f"{seek:.2f}", "-i", str(source), "-frames:v", "1"]
        else:
            cmd += ["-i", str(source), "-frames:v", "1"]
        cmd += ["-vf", scale, "-q:v", "5", "-y", str(temp)]
        completed = subprocess.run(cmd, capture_output=True, timeout=40, check=False)
        if completed.returncode == 0 and temp.exists() and temp.stat().st_size > 0:
            temp.replace(cache)
        else:
            with contextlib.suppress(FileNotFoundError):
                temp.unlink()

    def _mount_info(self) -> dict[str, str]:
        root = str(self.root)
        best: tuple[int, str, str] = (0, "", "")
        try:
            with open("/proc/self/mounts", "r", encoding="utf-8") as handle:
                for line in handle:
                    parts = line.split()
                    if len(parts) < 3:
                        continue
                    device, mountpoint, fs_type = parts[:3]
                    mountpoint = mountpoint.replace("\\040", " ")
                    if root == mountpoint or root.startswith(mountpoint.rstrip("/") + "/"):
                        if len(mountpoint) > best[0]:
                            best = (len(mountpoint), device, fs_type)
        except OSError:
            pass
        return {"device": best[1] or "--", "filesystem": best[2] or "--"}

    def clear_previews(self) -> dict[str, int]:
        # Only Bothy-generated images, never uploads, database files or work in progress.
        removed = freed = 0
        for path in self.artwork_dir.iterdir():
            if not re.fullmatch(r"[a-f0-9]{20}(?:-w[0-9]+)?[.]jpg", path.name):
                continue
            if path.is_symlink() or not path.is_file():
                continue
            try:
                size = path.stat().st_size
                path.unlink()
                removed += 1
                freed += size
            except FileNotFoundError:
                continue
        return {"removed": removed, "bytes": freed}

    def _cache_stats(self) -> dict[str, Any]:
        db_bytes = 0
        for candidate in (self.db_path, Path(str(self.db_path) + "-wal"), Path(str(self.db_path) + "-shm")):
            try:
                db_bytes += candidate.stat().st_size
            except OSError:
                pass
        artwork_bytes = 0
        artwork_files = 0
        try:
            for item in self.artwork_dir.iterdir():
                if not item.is_file():
                    continue
                artwork_files += 1
                try:
                    artwork_bytes += item.stat().st_size
                except OSError:
                    pass
        except OSError:
            pass
        return {
            "database_bytes": db_bytes,
            "database_display": format_bytes(db_bytes),
            "artwork_bytes": artwork_bytes,
            "artwork_display": format_bytes(artwork_bytes),
            "artwork_files": artwork_files,
        }

    def _last_scan_summary(self, conn: sqlite3.Connection) -> dict[str, Any] | None:
        row = conn.execute("SELECT value FROM meta WHERE key='last_scan_summary'").fetchone()
        if not row:
            return None
        try:
            value = json.loads(row["value"] if isinstance(row, sqlite3.Row) else row[0])
            return value if isinstance(value, dict) else None
        except (TypeError, json.JSONDecodeError):
            return None

    def status(self) -> dict[str, Any]:
        counts = {"movie": 0, "episode": 0, "photo": 0, "music": 0, "recording": 0, "series": 0, "total": 0}
        last_scan = None
        last_scan_summary = None
        with self.connect() as conn:
            for row in conn.execute("SELECT kind,COUNT(*) AS n FROM items GROUP BY kind"):
                counts[row["kind"]] = safe_int(row["n"])
                counts["total"] += safe_int(row["n"])
            row = conn.execute("SELECT COUNT(DISTINCT series_title) AS n FROM items WHERE kind='episode' AND series_title IS NOT NULL").fetchone()
            counts["series"] = safe_int(row["n"] if row else 0)
            meta = conn.execute("SELECT value FROM meta WHERE key='last_scan'").fetchone()
            last_scan = meta["value"] if meta else None
            last_scan_summary = self._last_scan_summary(conn)
        storage: dict[str, Any] = {"total": 0, "used": 0, "free": 0, "percent": 0, "free_display": "--"}
        if self.root.exists():
            try:
                usage = shutil.disk_usage(self.root)
                storage = {
                    "total": usage.total,
                    "used": usage.used,
                    "free": usage.free,
                    "percent": round((usage.used / usage.total) * 100) if usage.total else 0,
                    "free_display": format_bytes(usage.free),
                    "total_display": format_bytes(usage.total),
                }
            except OSError:
                pass
        return {
            "ok": True,
            "version": APP_VERSION,
            "service": "online",
            "media_root": str(self.root),
            "root_exists": self.root.is_dir(),
            "root_readable": os.access(self.root, os.R_OK | os.X_OK) if self.root.exists() else False,
            "read_only": True,
            "counts": counts,
            "storage": storage,
            "mount": self._mount_info(),
            "last_scan": last_scan,
            "last_scan_summary": last_scan_summary,
            "scan": dict(self.scan_state),
            "scan_capabilities": {"atomic": True, "cancel": True, "pause": True, "error_limit": 20},
            "cache": self._cache_stats(),
            "ffprobe": bool(self.ffprobe),
            "ffmpeg": bool(self.ffmpeg),
            "thumbnail_queue": self.thumb_queue.qsize(),
            "active_streams": self.active_streams,
            "converting": (converter := getattr(self, "converter", None)) is not None and converter.poll() is None,
            "scan_paused": self.scan_paused.is_set(),
            "performance_mode": True,
            "time": utc_now(),
        }

    def _row_to_item(self, row: sqlite3.Row) -> dict[str, Any]:
        ext = Path(row["relpath"]).suffix.lower()
        progress_position = safe_float(row["progress_position"] if "progress_position" in row.keys() else 0.0)
        progress_duration = safe_float(row["progress_duration"] if "progress_duration" in row.keys() else 0.0)
        duration = safe_float(row["duration"])
        denominator = progress_duration or duration
        progress_percent = min(100, round((progress_position / denominator) * 100, 1)) if denominator > 0 else 0
        return {
            "id": row["id"],
            "kind": row["kind"],
            "title": row["title"],
            "year": row["year"],
            "series_title": row["series_title"],
            "season": row["season"],
            "episode": row["episode"],
            "episode_title": row["episode_title"],
            "duration": duration,
            "width": safe_int(row["width"]),
            "height": safe_int(row["height"]),
            "video_codec": row["video_codec"] or "",
            "audio_codec": row["audio_codec"] or "",
            "container": row["container"] or ext.lstrip("."),
            "size": safe_int(row["size"]),
            "size_display": format_bytes(safe_int(row["size"])),
            "mtime": safe_float(row["mtime"]),
            "favorite": bool(row["favorite"] if "favorite" in row.keys() else 0),
            "progress": {
                "position": progress_position,
                "duration": denominator,
                "percent": progress_percent,
                "completed": bool(row["progress_completed"] if "progress_completed" in row.keys() else 0),
            },
            "direct_play": ext in DIRECT_PLAY_EXTS,
            "play_mode": play_mode(ext, row["video_codec"] or "", row["audio_codec"] or ""),
            "play_url": f"/api/play/{row['id']}",
            "file_url": f"/api/file/{row['id']}",
            "art_url": f"/api/art/{row['id']}?v={int(safe_float(row['updated_at']))}",
        }

    def _base_select(self) -> str:
        return """
            SELECT i.*,
                   CASE WHEN f.item_id IS NULL THEN 0 ELSE 1 END AS favorite,
                   COALESCE(p.position,0) AS progress_position,
                   COALESCE(p.duration,0) AS progress_duration,
                   COALESCE(p.completed,0) AS progress_completed,
                   COALESCE(p.updated_at,0) AS progress_updated
            FROM items i
            LEFT JOIN favorites f ON f.item_id=i.id
            LEFT JOIN progress p ON p.item_id=i.id
        """

    def list_items(self, kind: str, query: str, limit: int, offset: int, favorites_only: bool = False) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        if kind and kind not in {"all", "series"}:
            clauses.append("i.kind=?")
            params.append(kind)
        if query:
            clauses.append("(i.title LIKE ? OR i.series_title LIKE ? OR i.relpath LIKE ?)")
            pattern = f"%{query}%"
            params.extend([pattern, pattern, pattern])
        if favorites_only:
            clauses.append("f.item_id IS NOT NULL")
        where = " WHERE " + " AND ".join(clauses) if clauses else ""
        sql = self._base_select() + where + " ORDER BY i.mtime DESC, i.sort_title LIMIT ? OFFSET ?"
        params.extend([limit, offset])
        with self.connect() as conn:
            rows = conn.execute(sql, params).fetchall()
        return [self._row_to_item(row) for row in rows]

    def list_series(self, query: str, limit: int, offset: int) -> list[dict[str, Any]]:
        params: list[Any] = []
        where = "WHERE i.kind='episode' AND i.series_title IS NOT NULL AND i.series_title<>''"
        if query:
            where += " AND (i.series_title LIKE ? OR i.title LIKE ?)"
            pattern = f"%{query}%"
            params.extend([pattern, pattern])
        sql = f"""
            SELECT i.series_title,
                   COUNT(*) AS episode_count,
                   COUNT(DISTINCT COALESCE(i.season,0)) AS season_count,
                   MAX(i.mtime) AS mtime,
                   MIN(i.year) AS year,
                   (SELECT i2.id FROM items i2 WHERE i2.series_title=i.series_title ORDER BY CASE WHEN i2.art_relpath IS NOT NULL THEN 0 ELSE 1 END, i2.season, i2.episode LIMIT 1) AS art_item_id,
                   SUM(CASE WHEN p.completed=1 THEN 1 ELSE 0 END) AS completed_count
            FROM items i
            LEFT JOIN progress p ON p.item_id=i.id
            {where}
            GROUP BY i.series_title
            ORDER BY mtime DESC, i.series_title
            LIMIT ? OFFSET ?
        """
        params.extend([limit, offset])
        with self.connect() as conn:
            rows = conn.execute(sql, params).fetchall()
        result: list[dict[str, Any]] = []
        for row in rows:
            episode_count = safe_int(row["episode_count"])
            completed = safe_int(row["completed_count"])
            result.append({
                "id": series_id(row["series_title"]),
                "kind": "series",
                "title": row["series_title"],
                "series_title": row["series_title"],
                "year": row["year"],
                "episode_count": episode_count,
                "season_count": safe_int(row["season_count"]),
                "mtime": safe_float(row["mtime"]),
                "progress": {
                    "position": completed,
                    "duration": episode_count,
                    "percent": round((completed / episode_count) * 100, 1) if episode_count else 0,
                    "completed": episode_count > 0 and completed >= episode_count,
                },
                "art_url": f"/api/art/{row['art_item_id']}?v={int(safe_float(row['mtime']))}" if row["art_item_id"] else "",
            })
        return result

    def mixed_items(self, query: str, limit: int) -> list[dict[str, Any]]:
        # A deliberately compact mixed dashboard: one card per series plus non-episode media.
        clauses = ["i.kind<>'episode'"]
        params: list[Any] = []
        if query:
            clauses.append("(i.title LIKE ? OR i.relpath LIKE ?)")
            pattern = f"%{query}%"
            params.extend([pattern, pattern])
        sql = self._base_select() + " WHERE " + " AND ".join(clauses) + " ORDER BY i.mtime DESC, i.sort_title LIMIT ?"
        params.append(limit)
        with self.connect() as conn:
            rows = conn.execute(sql, params).fetchall()
        regular = [self._row_to_item(row) for row in rows]
        series = self.list_series(query, limit, 0)
        combined = regular + series
        combined.sort(key=lambda item: (safe_float(item.get("mtime")), str(item.get("title", ""))), reverse=True)
        return combined[:limit]

    def item_detail(self, ident: str) -> dict[str, Any] | None:
        with self.connect() as conn:
            row = conn.execute(self._base_select() + " WHERE i.id=?", (ident,)).fetchone()
        if not row:
            return None
        item = self._row_to_item(row)
        item["subtitles"] = self.subtitle_tracks(row)
        item["relpath"] = row["relpath"]
        return item

    def series_detail(self, name: str) -> dict[str, Any] | None:
        with self.connect() as conn:
            rows = conn.execute(
                self._base_select() + " WHERE i.kind='episode' AND i.series_title=? ORDER BY COALESCE(i.season,0), COALESCE(i.episode,0), i.sort_title",
                (name,),
            ).fetchall()
        if not rows:
            return None
        episodes = [self._row_to_item(row) for row in rows]
        seasons: dict[str, list[dict[str, Any]]] = {}
        for episode in episodes:
            key = str(episode.get("season") or 0)
            seasons.setdefault(key, []).append(episode)
        return {
            "id": series_id(name),
            "kind": "series",
            "title": name,
            "episode_count": len(episodes),
            "season_count": len(seasons),
            "art_url": episodes[0].get("art_url", ""),
            "seasons": seasons,
        }

    def continue_items(self, limit: int = 12) -> list[dict[str, Any]]:
        sql = self._base_select() + """
            WHERE p.position>5 AND p.completed=0
            ORDER BY p.updated_at DESC
            LIMIT ?
        """
        with self.connect() as conn:
            rows = conn.execute(sql, (limit,)).fetchall()
        return [self._row_to_item(row) for row in rows]

    def subtitle_tracks(self, row: sqlite3.Row) -> list[dict[str, str]]:
        try:
            media_path = self.path_for_row(row)
        except ValueError:
            return []
        tracks: list[dict[str, str]] = []
        try:
            siblings = list(media_path.parent.iterdir())
        except OSError:
            return tracks
        stem = media_path.stem.casefold()
        candidates = [p for p in siblings if p.is_file() and p.suffix.lower() in SUBTITLE_EXTS and p.stem.casefold().startswith(stem)]
        for idx, path in enumerate(sorted(candidates, key=lambda p: p.name.casefold())):
            suffix = path.stem[len(media_path.stem):].strip(" ._-")
            label = clean_title(suffix) if suffix else "Subtitles"
            tracks.append({"label": label, "srclang": self._guess_language(suffix), "url": f"/api/subtitle/{row['id']}/{idx}"})
        return tracks

    @staticmethod
    def _guess_language(text: str) -> str:
        value = text.casefold()
        if any(token in value for token in ("de", "deu", "ger", "german", "deutsch")):
            return "de"
        if any(token in value for token in ("en", "eng", "english")):
            return "en"
        return "und"

    def subtitle_file(self, ident: str, index: int) -> tuple[Path, bool] | None:
        with self.connect() as conn:
            row = conn.execute("SELECT * FROM items WHERE id=?", (ident,)).fetchone()
        if not row:
            return None
        try:
            media_path = self.path_for_row(row)
        except ValueError:
            return None
        try:
            siblings = list(media_path.parent.iterdir())
        except OSError:
            return None
        stem = media_path.stem.casefold()
        candidates = [p for p in siblings if p.is_file() and p.suffix.lower() in SUBTITLE_EXTS and p.stem.casefold().startswith(stem)]
        candidates.sort(key=lambda p: p.name.casefold())
        if index < 0 or index >= len(candidates):
            return None
        return candidates[index], candidates[index].suffix.lower() == ".srt"

    def update_progress(self, ident: str, position: float, duration: float, completed: bool) -> None:
        with self.connect() as conn:
            exists = conn.execute("SELECT 1 FROM items WHERE id=?", (ident,)).fetchone()
            if not exists:
                raise KeyError("Unknown media item")
            conn.execute(
                """
                INSERT INTO progress(item_id,position,duration,completed,updated_at) VALUES(?,?,?,?,?)
                ON CONFLICT(item_id) DO UPDATE SET position=excluded.position,duration=excluded.duration,
                    completed=excluded.completed,updated_at=excluded.updated_at
                """,
                (ident, max(0.0, position), max(0.0, duration), 1 if completed else 0, time.time()),
            )

    def set_favorite(self, ident: str, enabled: bool) -> None:
        with self.connect() as conn:
            exists = conn.execute("SELECT 1 FROM items WHERE id=?", (ident,)).fetchone()
            if not exists:
                raise KeyError("Unknown media item")
            if enabled:
                conn.execute("INSERT OR REPLACE INTO favorites(item_id,created_at) VALUES(?,?)", (ident, time.time()))
            else:
                conn.execute("DELETE FROM favorites WHERE item_id=?", (ident,))

    def row_for_id(self, ident: str) -> sqlite3.Row | None:
        with self.connect() as conn:
            return conn.execute("SELECT * FROM items WHERE id=?", (ident,)).fetchone()

    def claim_converter(self, proc: subprocess.Popen) -> None:
        """One conversion at a time: a new one (often the same film after a jump) stops the one before."""
        with self.stream_lock:
            old = getattr(self, "converter", None)
            self.converter = proc
        if old is not None and old.poll() is None:
            old.kill()

    def release_converter(self, proc: subprocess.Popen) -> None:
        with self.stream_lock:
            if getattr(self, "converter", None) is proc:
                self.converter = None

    def trash_list(self) -> dict[str, Any]:
        with self.connect() as conn:
            rows = conn.execute("SELECT id, relpath, created, size FROM trash ORDER BY created DESC")
            return {"ok": True, "days": TRASH_DAYS, "items": [dict(row) for row in rows]}

    def empty_old_trash(self, now: float | None = None) -> int:
        """Remove Trash entries older than TRASH_DAYS. Entries whose folder is missing (an unplugged drive) stay."""
        cutoff = (time.time() if now is None else now) - TRASH_DAYS * 86400
        with self.connect() as conn:
            tokens = [row[0] for row in conn.execute("SELECT id FROM trash WHERE created < ?", (cutoff,))]
        removed = 0
        for token in tokens:
            try:
                self.recover(token, purge=True)
                removed += 1
            except (KeyError, ValueError, OSError) as exc:
                LOG.debug("Media Trash entry %s kept for now: %s", token, exc)
        if removed:
            LOG.info("Media Trash: removed %d item(s) older than %d days", removed, TRASH_DAYS)
        return removed

    def delete_item(self, ident: str) -> dict[str, Any]:
        """Keep originals on the same filesystem in a hidden folder until restored or purged."""
        if not self.scan_lock.acquire(False):
            raise ValueError("Wait for the media scan to finish.")
        try:
            row = self.row_for_id(ident)
            if not row:
                raise KeyError("Unknown media item")
            path = self.path_for_row(row)
            if path != self.root / row["relpath"] or not path.is_file():
                raise ValueError("Only regular media files can be moved to Trash.")
            files = [path] + [p for p in path.parent.glob(glob.escape(path.stem) + ".*")
                              if p.suffix.lower() in SUBTITLE_EXTS and not p.is_symlink() and p.is_file()]
            token = os.urandom(10).hex()
            folder = path.parent / (".bothy-trash-" + token)
            folder.mkdir(mode=0o700)
            with self.connect() as conn:
                # Commit the recovery record before touching any file.
                data = {"names": [p.name for p in files], "item": dict(row)}
                for table in ("favorites", "progress"):
                    value = conn.execute(f"SELECT * FROM {table} WHERE item_id=?", (ident,)).fetchone()
                    if value:
                        data[table] = dict(value)
                conn.execute("INSERT INTO trash VALUES (?,?,?,?,?)", (token, row["relpath"], time.time(),
                             sum(p.stat().st_size for p in files), json.dumps(data)))
                conn.commit()
                try:
                    for p in files:
                        p.rename(folder / p.name)
                    for table, column in (("progress", "item_id"), ("favorites", "item_id"), ("items", "id")):
                        conn.execute(f"DELETE FROM {table} WHERE {column}=?", (ident,))
                    conn.commit()
                except Exception:
                    conn.rollback()
                    for p in files:
                        if (folder / p.name).exists() and not os.path.lexists(p):
                            (folder / p.name).rename(p)
                    if not any(folder.iterdir()):
                        folder.rmdir()
                        conn.execute("DELETE FROM trash WHERE id=?", (token,))
                        conn.commit()
                    raise
            return {"ok": True, "id": ident, "trash_id": token}
        finally:
            self.scan_lock.release()

    def recover(self, token: str, purge: bool = False) -> dict[str, Any]:
        if not re.fullmatch("[a-f0-9]{20}", token):
            raise ValueError("Invalid Trash id")
        if not self.scan_lock.acquire(False):
            raise ValueError("Wait for the media scan to finish.")
        try:
            with self.connect() as conn:
                record = conn.execute("SELECT * FROM trash WHERE id=?", (token,)).fetchone()
                if not record:
                    raise KeyError("Unknown Trash item")
                data = json.loads(record["data"])
                parent = (self.root / record["relpath"]).parent
                folder = parent / (".bothy-trash-" + token)
                if not self._under_root(folder) or folder.resolve() != folder or not folder.is_dir():
                    raise ValueError("Trash folder unavailable")
                pairs = []
                for name in data["names"]:
                    source, target = folder / name, parent / name
                    if Path(name).name != name or source.is_symlink() or not source.is_file():
                        raise ValueError("Trash entry is incomplete")
                    if not purge and os.path.lexists(target) and not source.samefile(target):
                        raise ValueError("A file with this name already exists.")
                    pairs.append((source, target))
                if not purge:
                    # Exclusive links never replace a newer file. Keep the originals until all links exist.
                    created = []
                    try:
                        for source, target in pairs:
                            if not os.path.lexists(target):
                                try:
                                    os.link(source, target, follow_symlinks=False)
                                    created.append(target)
                                except OSError as exc:
                                    # FAT and some removable drives cannot create hard links.
                                    if exc.errno not in (errno.EPERM, errno.EOPNOTSUPP, errno.EACCES, errno.EINVAL):
                                        raise
                                    with source.open("rb") as src, target.open("xb") as dst:
                                        created.append(target)
                                        shutil.copyfileobj(src, dst, 1024 * 1024)
                                        dst.flush()
                                        os.fsync(dst.fileno())
                        for table in ("items", "favorites", "progress"):
                            values = data.get("item" if table == "items" else table)
                            if values:
                                keys = [r[1] for r in conn.execute(f"PRAGMA table_info({table})") if r[1] in values]
                                conn.execute(f"INSERT OR REPLACE INTO {table} ({','.join(keys)}) VALUES ({','.join('?' for _ in keys)})",
                                             [values[k] for k in keys])
                        conn.commit()
                    except Exception:
                        for p in created:
                            p.unlink()
                        raise
                for source, _ in pairs:
                    source.unlink()
                folder.rmdir()
                conn.execute("DELETE FROM trash WHERE id=?", (token,))
            return {"ok": True}
        finally:
            self.scan_lock.release()

    def cached_art(self, ident: str) -> Path | None:
        optimized = self.thumbnail_cache_path(ident)
        if optimized.is_file():
            return optimized
        # Existing v1 thumbnails remain valid and avoid needless regeneration.
        legacy = self.artwork_dir / f"{ident}.jpg"
        return legacy if legacy.is_file() else None

    def source_art(self, row: sqlite3.Row) -> Path | None:
        if row["art_relpath"]:
            path = (self.root / row["art_relpath"]).resolve()
            if self._under_root(path) and path.is_file():
                return path
        return None

    def placeholder_svg(self, row: sqlite3.Row) -> bytes:
        ident = str(row["id"])
        digest = hashlib.sha1(ident.encode()).digest()
        hue = 155 + (digest[0] % 38)
        hue2 = 175 + (digest[1] % 42)
        title = html.escape(str(row["series_title"] or row["title"] or "MEDIA"))
        kind = html.escape(str(row["kind"] or "media").upper())
        svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
        <defs>
          <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="hsl({hue} 38% 13%)"/><stop offset="1" stop-color="hsl({hue2} 44% 5%)"/></linearGradient>
          <radialGradient id="r" cx="20%" cy="0%" r="85%"><stop stop-color="hsla({hue} 80% 60% / .28)"/><stop offset="1" stop-color="hsla({hue} 80% 25% / 0)"/></radialGradient>
        </defs>
        <rect width="960" height="540" fill="url(#g)"/><rect width="960" height="540" fill="url(#r)"/>
        <g opacity=".16" stroke="#68e5c5" fill="none"><path d="M-40 430L220 170l170 170L640 90l350 350" stroke-width="2"/><circle cx="720" cy="150" r="110"/><circle cx="720" cy="150" r="72"/><path d="M0 470h960M0 500h960M80 0v540M160 0v540M800 0v540M880 0v540"/></g>
        <circle cx="110" cy="92" r="9" fill="#68e5c5" opacity=".25"/><circle cx="110" cy="92" r="6" fill="#68e5c5"/>
        <text x="140" y="102" fill="#68e5c5" font-family="system-ui,sans-serif" font-size="24" font-weight="800" letter-spacing="5">{kind}</text>
        <text x="70" y="420" fill="#e5fff6" font-family="system-ui,sans-serif" font-size="52" font-weight="900">{title[:32]}</text>
        <text x="72" y="466" fill="#9fc5bd" font-family="ui-monospace,monospace" font-size="20" letter-spacing="4">OFFLINE MEDIA VAULT</text>
        </svg>"""
        return svg.encode("utf-8")


class MediaRequestHandler(BaseHTTPRequestHandler):
    server_version = "BothyMedia/1.1-performance"
    protocol_version = "HTTP/1.1"

    @property
    def vault(self) -> MediaVault:
        return self.server.vault  # type: ignore[attr-defined]

    def log_message(self, fmt: str, *args: Any) -> None:
        # Hundreds of image/range access lines in journald add measurable I/O on a small device.
        LOG.debug("%s - %s", self.address_string(), fmt % args)

    def gateway_ok(self) -> bool:
        return bool(GATEWAY_MARKER) and self.client_address[0] in {"127.0.0.1", "::1"} and hmac.compare_digest(self.headers.get("X-Bothy-Gateway", ""), GATEWAY_MARKER)

    def _cors(self) -> None:
        # Same-origin nginx routes need no CORS. Expose range metadata normally.
        self.send_header("X-Content-Type-Options", "nosniff")

    def send_json(self, payload: Any, status: int = 200) -> None:
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self._cors()
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_error_json(self, status: int, message: str) -> None:
        self.send_json({"ok": False, "error": message}, status)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self.send_header("Content-Length", "0")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()

    def do_HEAD(self) -> None:  # noqa: N802
        self._dispatch_get(head_only=True)

    def do_GET(self) -> None:  # noqa: N802
        self._dispatch_get(head_only=False)

    def _dispatch_get(self, head_only: bool) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        path = parsed.path.rstrip("/") or "/"
        query = urllib.parse.parse_qs(parsed.query)
        try:
            if path in {"/", "/health", "/api/status"}:
                self.send_json(self.vault.status())
                return
            if path == "/api/items":
                kind = (query.get("kind") or ["all"])[0].casefold()
                text = (query.get("q") or [""])[0].strip()[:200]
                limit = max(1, min(self.vault.config.max_items_per_request, safe_int((query.get("limit") or [120])[0], 120)))
                offset = max(0, safe_int((query.get("offset") or [0])[0], 0))
                if kind == "series":
                    items = self.vault.list_series(text, limit, offset)
                elif kind == "all":
                    items = self.vault.mixed_items(text, limit)
                elif kind == "favorite":
                    items = self.vault.list_items("all", text, limit, offset, favorites_only=True)
                else:
                    items = self.vault.list_items(kind, text, limit, offset)
                self.send_json({"ok": True, "items": items, "count": len(items)})
                return
            if path == "/api/continue":
                limit = max(1, min(40, safe_int((query.get("limit") or [12])[0], 12)))
                items = self.vault.continue_items(limit)
                self.send_json({"ok": True, "items": items, "count": len(items)})
                return
            if path == "/api/series":
                name = (query.get("name") or [""])[0]
                detail = self.vault.series_detail(name)
                if not detail:
                    self.send_error_json(404, "Series not found")
                else:
                    self.send_json({"ok": True, "item": detail})
                return
            if path.startswith("/api/item/"):
                ident = path.rsplit("/", 1)[-1]
                detail = self.vault.item_detail(ident)
                if not detail:
                    self.send_error_json(404, "Media item not found")
                else:
                    self.send_json({"ok": True, "item": detail})
                return
            if path.startswith("/api/play/"):
                ident = path.rsplit("/", 1)[-1]
                row = self.vault.row_for_id(ident)
                if not row:
                    self.send_error_json(404, "Media item not found")
                    return
                try:
                    file_path = self.vault.path_for_row(row)
                except ValueError:
                    self.send_error_json(403, "Invalid media path")
                    return
                mode = play_mode(file_path.suffix.lower(), row["video_codec"] or "", row["audio_codec"] or "")
                if mode == "direct":
                    self.vault.begin_stream()
                    try:
                        self.send_file(file_path, head_only=head_only, allow_range=True)
                    finally:
                        self.vault.end_stream()
                    return
                start = max(0.0, safe_float((query.get("start") or ["0"])[0], 0.0))
                self.send_live(file_path, mode, start, row["audio_codec"] or "", head_only)
                return
            if path.startswith("/api/file/"):
                ident = path.rsplit("/", 1)[-1]
                row = self.vault.row_for_id(ident)
                if not row:
                    self.send_error_json(404, "Media item not found")
                    return
                try:
                    file_path = self.vault.path_for_row(row)
                except ValueError:
                    self.send_error_json(403, "Invalid media path")
                    return
                self.vault.begin_stream()
                try:
                    self.send_file(file_path, head_only=head_only, allow_range=True)
                finally:
                    self.vault.end_stream()
                return
            if path.startswith("/api/art/"):
                ident = path.rsplit("/", 1)[-1]
                row = self.vault.row_for_id(ident)
                if not row:
                    self.send_error_json(404, "Artwork not found")
                    return
                cached = self.vault.cached_art(ident)
                if cached:
                    self.send_file(cached, head_only=head_only, allow_range=False, cache_seconds=604800)
                    return
                source = self.vault.source_art(row)
                self.vault.queue_thumbnail(ident)
                # Never push a multi-megabyte source photo/poster into every card while
                # ffmpeg is preparing its small cache entry. A tiny placeholder keeps
                # scrolling responsive; media-v2.js retries the URL in the background.
                if source and not self.vault.ffmpeg:
                    self.send_file(source, head_only=head_only, allow_range=False, cache_seconds=3600)
                    return
                svg = self.vault.placeholder_svg(row)
                self.send_response(200)
                self.send_header("Content-Type", "image/svg+xml; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self.send_header("X-Bothy-Art", "pending")
                self.send_header("Content-Length", str(len(svg)))
                self._cors()
                self.end_headers()
                if not head_only:
                    self.wfile.write(svg)
                return
            if path.startswith("/api/subtitle/"):
                parts = path.split("/")
                if len(parts) < 5:
                    self.send_error_json(404, "Subtitle not found")
                    return
                ident, index_text = parts[-2], parts[-1]
                subtitle = self.vault.subtitle_file(ident, safe_int(index_text, -1))
                if not subtitle:
                    self.send_error_json(404, "Subtitle not found")
                    return
                subtitle_path, convert_srt = subtitle
                if convert_srt:
                    self.send_converted_srt(subtitle_path, head_only=head_only)
                else:
                    self.send_file(subtitle_path, head_only=head_only, allow_range=False, content_type="text/vtt; charset=utf-8")
                return
            self.send_error_json(404, "Not found")
        except BrokenPipeError:
            return
        except Exception as exc:
            LOG.exception("GET failed for %s", self.path)
            self.send_error_json(500, str(exc))

    def do_PUT(self) -> None:  # noqa: N802
        """BOTHY_MEDIA_UPLOAD_V1: PUT /api/upload?category=movie&name=Film.mp4 with the file as the body."""
        if not self.gateway_ok():
            self.send_error_json(403, "authenticated gateway required")
            return
        parsed = urllib.parse.urlsplit(self.path)
        if (parsed.path.rstrip("/") or "/") != "/api/upload":
            self.send_error_json(404, "not found")
            return
        query = urllib.parse.parse_qs(parsed.query)
        # check=1&size=<bytes> without a body: only say whether this file would be taken (the page asks first).
        checking = query.get("check") == ["1"]
        length = safe_int((query.get("size") or ["-1"])[0], -1) if checking else safe_int(self.headers.get("Content-Length"), -1)
        try:
            if length < 1:
                raise ValueError("The file is empty.")
            if length > UPLOAD_MAX:
                raise ValueError("Files up to 64 GB can be uploaded.")
            root = self.vault.root
            if length + UPLOAD_SPARE > shutil.disk_usage(root).free:
                raise ValueError("There isn't enough free space on the Bothy for this file.")
            target = upload_target(root, (query.get("category") or [""])[0], (query.get("name") or [""])[0])
        except ValueError as exc:
            # Refused before reading the file: answer first, then take in a little more of it, so the answer
            # reaches the gateway before the connection closes.
            self.send_error_json(400, str(exc))
            if not checking:
                discard_body(self, max(length, 0))
            return
        if checking:
            self.send_json({"ok": True, "check": True, "name": target.name})
            return
        try:
            size = receive_upload(self.rfile, target, length)
        except ValueError as exc:
            self.close_connection = True
            self.send_error_json(400, str(exc))
            return
        except OSError as exc:
            self.close_connection = True
            LOG.warning("upload failed: %s", exc)
            self.send_error_json(500, f"The file couldn't be saved: {exc.strerror or exc}")
            return
        started = self.vault.scan_async("upload")
        relpath = str(target.relative_to(self.vault.root))
        LOG.info("uploaded %s (%d bytes)", relpath, size)
        self.send_json({"ok": True, "path": relpath, "name": target.name, "size": size, "scan_started": started}, 201)

    def do_POST(self) -> None:  # noqa: N802
        if not self.gateway_ok():
            self.send_error_json(403, "authenticated gateway required")
            return
        parsed = urllib.parse.urlsplit(self.path)
        path = parsed.path.rstrip("/") or "/"
        try:
            data = self.read_json_body()
            if path == "/api/scan":
                started = self.vault.scan_async("api")
                self.send_json({"ok": True, "started": started, "scan": dict(self.vault.scan_state)}, 202 if started else 200)
                return
            if path == "/api/cache/clear":
                self.send_json({"ok": True, **self.vault.clear_previews()})
                return
            if path in {"/api/scan/pause", "/api/scan/resume"}:
                scan = self.vault.scan_state
                if not scan["running"] or scan["phase"] != "indexing" or scan["cancel_requested"]:
                    self.send_error_json(409, "Scan is no longer indexing")
                    return
                if path.endswith("/pause"):
                    self.vault.scan_paused.set()
                else:
                    self.vault.scan_paused.clear()
                self.send_json({"ok": True, "paused": self.vault.scan_paused.is_set()})
                return
            if path == "/api/scan/cancel":
                requested = self.vault.cancel_scan()
                self.send_json({"ok": True, "cancel_requested": requested, "scan": dict(self.vault.scan_state)}, 202 if requested else 200)
                return
            if path == "/api/progress":
                ident = str(data.get("id") or "")
                position = safe_float(data.get("position"), 0.0)
                duration = safe_float(data.get("duration"), 0.0)
                completed = bool(data.get("completed")) or (duration > 0 and position >= duration * 0.92)
                self.vault.update_progress(ident, position, duration, completed)
                self.send_json({"ok": True})
                return
            if path == "/api/favorite":
                ident = str(data.get("id") or "")
                enabled = bool(data.get("enabled"))
                self.vault.set_favorite(ident, enabled)
                self.send_json({"ok": True, "favorite": enabled})
                return
            if path == "/api/trash":
                self.send_json(self.vault.trash_list())
                return
            if path in {"/api/trash/restore", "/api/trash/purge"}:
                if path.endswith("/purge") and data.get("confirm") != "DELETE":
                    raise ValueError("Confirm permanent removal")
                self.send_json(self.vault.recover(str(data.get("id", "")), path.endswith("/purge")))
                return
            if path == "/api/delete":
                try:
                    self.send_json(self.vault.delete_item(str(data.get("id") or "")))
                except PermissionError as exc:
                    self.send_error_json(403, str(exc))
                return
            self.send_error_json(404, "Not found")
        except KeyError as exc:
            self.send_error_json(404, str(exc))
        except ValueError as exc:
            self.send_error_json(400, str(exc))
        except Exception as exc:
            LOG.exception("POST failed for %s", self.path)
            self.send_error_json(500, str(exc))

    def send_live(self, file_path: Path, mode: str, start: float, audio_codec: str, head_only: bool) -> None:
        """A repackaged or converted stream (fragmented MP4) from `start` seconds; the player jumps by asking again."""
        ffmpeg = shutil.which("ffmpeg")
        if not ffmpeg:
            self.send_error_json(503, "ffmpeg is missing, so this video can't be converted for playback.")
            return
        self.close_connection = True
        self.send_response(200)
        self.send_header("Content-Type", "video/mp4")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Bothy-Play-Mode", mode)
        self.send_header("Connection", "close")
        self.end_headers()
        if head_only:
            return
        proc = subprocess.Popen(stream_command(ffmpeg, file_path, mode, start, audio_codec),
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL)
        if mode == "convert":
            self.vault.claim_converter(proc)
        self.vault.begin_stream()
        try:
            fd = proc.stdout.fileno()
            while True:
                chunk = os.read(fd, 256 * 1024)
                if not chunk:
                    break
                self.wfile.write(chunk)
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass  # the player went away (closed, or jumped and asked again)
        finally:
            if proc.poll() is None:
                proc.kill()
            proc.wait()
            self.vault.release_converter(proc)
            self.vault.end_stream()

    def read_json_body(self) -> dict[str, Any]:
        length = safe_int(self.headers.get("Content-Length"), 0)
        if length < 0 or length > 1_000_000:
            raise ValueError("Invalid request size")
        raw = self.rfile.read(length) if length else b"{}"
        try:
            data = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ValueError("Invalid JSON") from exc
        if not isinstance(data, dict):
            raise ValueError("JSON object required")
        return data

    def send_file(
        self,
        file_path: Path,
        *,
        head_only: bool,
        allow_range: bool,
        content_type: str | None = None,
        cache_seconds: int = 0,
    ) -> None:
        if not file_path.is_file():
            self.send_error_json(404, "File not found")
            return
        size = file_path.stat().st_size
        mime = content_type or mimetypes.guess_type(file_path.name)[0] or "application/octet-stream"
        start, end = 0, max(0, size - 1)
        status = 200
        range_header = self.headers.get("Range") if allow_range else None
        if range_header:
            match = re.match(r"bytes=(\d*)-(\d*)$", range_header.strip())
            if not match:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self._cors()
                self.end_headers()
                return
            first, last = match.groups()
            if first == "" and last:
                suffix = min(size, safe_int(last, 0))
                start = max(0, size - suffix)
            else:
                start = safe_int(first, 0)
            if last:
                end = min(size - 1, safe_int(last, size - 1))
            if start < 0 or start >= size or end < start:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self._cors()
                self.end_headers()
                return
            status = 206
        length = max(0, end - start + 1)
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(length))
        self.send_header("Accept-Ranges", "bytes" if allow_range else "none")
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Cache-Control", f"public, max-age={cache_seconds}" if cache_seconds else "no-store")
        self.send_header("Content-Disposition", f"inline; filename*=UTF-8''{urllib.parse.quote(file_path.name)}")
        self._cors()
        self.end_headers()
        if head_only or length == 0:
            return
        with open(file_path, "rb") as handle:
            remaining = length
            offset = start
            try:
                # Linux sendfile avoids copying large video ranges through Python.
                self.wfile.flush()
                while remaining > 0:
                    sent = os.sendfile(self.connection.fileno(), handle.fileno(), offset, min(8 * 1024 * 1024, remaining))
                    if not sent:
                        raise OSError("sendfile returned no data")
                    offset += sent
                    remaining -= sent
                return
            except (AttributeError, OSError):
                handle.seek(offset)
            while remaining > 0:
                chunk = handle.read(min(1024 * 1024, remaining))
                if not chunk:
                    break
                self.wfile.write(chunk)
                remaining -= len(chunk)

    def send_converted_srt(self, path: Path, *, head_only: bool) -> None:
        raw = path.read_text(encoding="utf-8-sig", errors="replace")
        body = "WEBVTT\n\n" + re.sub(r"(?m)^(\d{2}:\d{2}:\d{2}),(\d{3}) --> (\d{2}:\d{2}:\d{2}),(\d{3})$", r"\1.\2 --> \3.\4", raw)
        encoded = body.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/vtt; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(encoded)))
        self._cors()
        self.end_headers()
        if not head_only:
            self.wfile.write(encoded)


class MediaHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 64

    def __init__(self, address: tuple[str, int], handler: type[BaseHTTPRequestHandler], vault: MediaVault):
        self.vault = vault
        super().__init__(address, handler)


def trash_keeper(vault: MediaVault) -> None:
    while True:
        try:
            vault.empty_old_trash()
        except Exception:
            LOG.exception("Media Trash clean-up failed")
        time.sleep(3600)


def scheduler(vault: MediaVault) -> None:
    interval = vault.config.scan_interval_minutes
    if interval <= 0:
        return
    while True:
        time.sleep(interval * 60)
        vault.scan_async("scheduled")


def main() -> int:
    parser = argparse.ArgumentParser(description="Bothy Media Vault API")
    parser.add_argument("--config", default=DEFAULT_CONFIG)
    parser.add_argument("--scan-only", action="store_true")
    parser.add_argument("--verbose", action="store_true")
    args = parser.parse_args()
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
    )
    config = Config.load(args.config)
    vault = MediaVault(config)
    if args.scan_only:
        vault.scan("cli")
        print(json.dumps(vault.status(), ensure_ascii=False, indent=2))
        return 0 if not vault.scan_state.get("error") else 1

    # Avoid walking and probing the whole drive at every boot. The first run still
    # indexes an empty database; later scans are manual or explicitly scheduled.
    if config.scan_on_startup or vault.item_count() == 0:
        vault.scan_async("startup")
    threading.Thread(target=scheduler, args=(vault,), name="media-scheduler", daemon=True).start()
    threading.Thread(target=trash_keeper, args=(vault,), name="media-trash", daemon=True).start()
    server = MediaHTTPServer((config.bind, config.port), MediaRequestHandler, vault)
    LOG.info("Bothy Media Vault %s listening on %s:%d; root=%s", APP_VERSION, config.bind, config.port, config.media_root)
    try:
        server.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
