#!/usr/bin/env python3
"""Bothy Knowledge Hub media upload and streaming service.

This service intentionally has no third-party Python dependencies. It stores
metadata in an atomic JSON index and streams large uploads directly to disk.
"""
import hashlib
import hmac
import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import threading
import traceback
import time
import uuid
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, Optional, Set, Tuple
from urllib.parse import parse_qs, quote, unquote, urlparse

sys.path.insert(0, "/usr/local/lib/bothy")
import bothy_conf  # noqa: E402  (deck settings: content folder, desktop user)

VERSION = "1.5.0"
BIND = os.environ.get("KNOWLEDGE_MEDIA_BIND", "0.0.0.0")
PORT = int(os.environ.get("KNOWLEDGE_MEDIA_PORT", "8097"))
ROOT = Path(os.environ.get("KNOWLEDGE_MEDIA_ROOT", bothy_conf.content("knowledge/media"))).resolve()
VIDEOS = ROOT / "videos"
INDEX = ROOT / "index.json"
# Changes (uploads, removals, URL imports, the YouTube session file, scans) come only through the Settings gateway,
# which checks the Settings session and CSRF token and adds this token (/etc/bothy-api-gateway/knowledge-media.env).
# Reading (the list, the videos, the status) stays open, through nginx's read-only /api/knowledge-media/.
GATEWAY_TOKEN = os.environ.get("BOTHY_GATEWAY_TOKEN", "")
MAX_BYTES = int(os.environ.get("KNOWLEDGE_MEDIA_MAX_BYTES", str(8 * 1024**3)))
RESERVE_BYTES = int(os.environ.get("KNOWLEDGE_MEDIA_RESERVE_BYTES", str(64 * 1024**2)))
YTDLP = Path(os.environ.get("KNOWLEDGE_MEDIA_YTDLP", "/usr/local/bin/yt-dlp")).resolve()
DENO = Path(os.environ.get("KNOWLEDGE_MEDIA_DENO", "/usr/local/bin/deno")).resolve()
YOUTUBE_MAX_DURATION = int(os.environ.get("KNOWLEDGE_MEDIA_YOUTUBE_MAX_DURATION", str(6 * 60 * 60)))
YOUTUBE_JOB_HISTORY = max(4, int(os.environ.get("KNOWLEDGE_MEDIA_YOUTUBE_JOB_HISTORY", "20")))
AUTH_ROOT = ROOT / "auth"
YOUTUBE_COOKIES = Path(os.environ.get(
    "KNOWLEDGE_MEDIA_YOUTUBE_COOKIES",
    str(AUTH_ROOT / "youtube-cookies.txt"),
)).resolve()
MAX_COOKIE_BYTES = int(os.environ.get("KNOWLEDGE_MEDIA_MAX_COOKIE_BYTES", str(2 * 1024**2)))
CHUNK = 1024 * 1024

CATEGORY_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
ID_RE = re.compile(r"^[a-f0-9]{32}$")
SAFE_EXTENSIONS = {
    ".mp4": "video/mp4",
    ".m4v": "video/mp4",
    ".webm": "video/webm",
    ".ogv": "video/ogg",
    ".ogg": "video/ogg",
    ".mov": "video/quicktime",
    ".mkv": "video/x-matroska",
    # Audio, for the Video and audio module of Knowledge entries (bird calls, radio procedure, ...).
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".opus": "audio/ogg",
    ".wav": "audio/wav",
    ".flac": "audio/flac",
}
INDEX_LOCK = threading.RLock()
JOB_LOCK = threading.RLock()
DOWNLOAD_JOBS: Dict[str, Dict[str, Any]] = {}
DOWNLOAD_PROCESSES: Dict[str, subprocess.Popen] = {}
DOWNLOADER_STATUS_CACHE: Dict[str, Any] = {"checked": 0.0, "data": {}}
YOUTUBE_HOSTS = {
    "youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com",
    "youtu.be",
}
TERMINAL_JOB_STATES = {"complete", "failed", "cancelled"}
COOKIE_HEADER_LINES = {"# HTTP Cookie File", "# Netscape HTTP Cookie File"}
COOKIE_ALLOWED_SUFFIXES = ("youtube.com", "google.com")
COOKIE_AUTH_NAMES = {
    "SID", "HSID", "SSID", "APISID", "SAPISID", "SIDCC", "LOGIN_INFO",
    "__SECURE-1PSID", "__SECURE-3PSID", "__SECURE-1PAPISID",
    "__SECURE-3PAPISID", "__SECURE-1PSIDTS", "__SECURE-3PSIDTS",
    "__SECURE-1PSIDCC", "__SECURE-3PSIDCC",
}


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def human_title(filename: str) -> str:
    stem = Path(filename).stem
    stem = re.sub(r"[_\.]+", " ", stem)
    stem = re.sub(r"\s+", " ", stem).strip()
    return stem or "Untitled video"


def safe_filename(filename: str) -> str:
    filename = Path(filename.replace("\\", "/")).name
    ext = Path(filename).suffix.lower()
    stem = Path(filename).stem
    stem = re.sub(r"[^A-Za-z0-9._ -]+", "-", stem)
    stem = re.sub(r"\s+", "-", stem).strip("-._")[:96] or "video"
    return f"{stem}{ext}"


def clean_text(value: str, limit: int) -> str:
    value = value.replace("\x00", " ").replace("\r", " ").strip()
    value = re.sub(r"[\t ]+", " ", value)
    return value[:limit]


def unlink_if_exists(path: Path) -> None:
    try:
        path.unlink()
    except FileNotFoundError:
        pass


def ensure_layout() -> None:
    ensure_layout_without_index_recursion()
    if not INDEX.exists():
        write_index({"version": 1, "updatedAt": utc_now(), "items": []})


def default_index() -> Dict[str, Any]:
    return {"version": 1, "updatedAt": utc_now(), "items": []}


def load_index() -> Dict[str, Any]:
    ensure_layout_without_index_recursion()
    try:
        raw = json.loads(INDEX.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError, OSError):
        return default_index()
    if not isinstance(raw, dict) or not isinstance(raw.get("items"), list):
        return default_index()
    raw.setdefault("version", 1)
    raw.setdefault("updatedAt", utc_now())
    return raw


def secure_cookie_permissions() -> None:
    try:
        AUTH_ROOT.mkdir(parents=True, exist_ok=True)
        os.chmod(AUTH_ROOT, 0o700)
    except OSError:
        pass
    try:
        if YOUTUBE_COOKIES.is_file():
            os.chmod(YOUTUBE_COOKIES, 0o600)
    except OSError:
        pass


def ensure_layout_without_index_recursion() -> None:
    ROOT.mkdir(parents=True, exist_ok=True)
    VIDEOS.mkdir(parents=True, exist_ok=True)
    AUTH_ROOT.mkdir(parents=True, exist_ok=True)
    secure_cookie_permissions()


def write_index(data: Dict[str, Any]) -> None:
    ensure_layout_without_index_recursion()
    data = dict(data)
    data["version"] = 1
    data["updatedAt"] = utc_now()
    temp = INDEX.with_name(f".{INDEX.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    payload = json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    with temp.open("w", encoding="utf-8") as handle:
        handle.write(payload)
        handle.flush()
        try:
            os.fsync(handle.fileno())
        except OSError:
            # Some removable/FUSE filesystems do not implement fsync fully.
            # Atomic replace below still prevents a partially written index.
            pass
    os.replace(temp, INDEX)


def item_path(item: Dict[str, Any]) -> Path:
    category = str(item.get("category", ""))
    stored = str(item.get("storedName", ""))
    if not CATEGORY_RE.fullmatch(category) or Path(stored).name != stored:
        raise ValueError("Invalid media index entry")
    path = (VIDEOS / category / stored).resolve()
    category_root = (VIDEOS / category).resolve()
    if path.parent != category_root:
        raise ValueError("Media path escapes category folder")
    return path


def public_item(item: Dict[str, Any]) -> Dict[str, Any]:
    result = dict(item)
    result["streamPath"] = f"/media/{item['id']}"
    result["downloadPath"] = f"/download/{item['id']}"
    result["exists"] = item_path(item).is_file()
    return result


def disk_status() -> Dict[str, int]:
    usage = shutil.disk_usage(ROOT)
    return {"total": usage.total, "used": usage.used, "free": usage.free}


def origin_allowed(origin: Optional[str], host_header: Optional[str]) -> bool:
    if not origin:
        return True
    try:
        parsed = urlparse(origin)
        origin_host = (parsed.hostname or "").lower().rstrip(".")
        request_host = (host_header or "").split(":", 1)[0].strip("[]").lower().rstrip(".")
        if parsed.scheme not in {"http", "https"}:
            return False
        if origin_host in {"localhost", "127.0.0.1", "::1"}:
            return True
        return bool(origin_host and request_host and origin_host == request_host)
    except Exception:
        return False


def _cookie_domain_allowed(domain: str) -> bool:
    domain = domain.lower().lstrip(".")
    return any(domain == suffix or domain.endswith("." + suffix) for suffix in COOKIE_ALLOWED_SUFFIXES)


def normalize_cookie_payload(raw: bytes) -> Tuple[bytes, Dict[str, Any]]:
    if not raw or len(raw) > MAX_COOKIE_BYTES:
        raise ValueError("cookies.txt is empty or exceeds the 2 MiB limit")
    if b"\x00" in raw:
        raise ValueError("cookies.txt contains invalid binary data")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ValueError("cookies.txt must be UTF-8 text in Netscape format")
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    lines = text.split("\n")
    if not lines or lines[0].strip() not in COOKIE_HEADER_LINES:
        raise ValueError("The first line must be '# Netscape HTTP Cookie File' or '# HTTP Cookie File'")

    kept = ["# Netscape HTTP Cookie File", "# Stored locally by Bothy Knowledge Media. Treat this file like a password."]
    cookie_count = 0
    youtube_count = 0
    auth_names = set()
    dropped = 0
    for number, original in enumerate(lines[1:], start=2):
        line = original.strip("\n")
        if not line.strip():
            continue
        if line.startswith("#") and not line.startswith("#HttpOnly_"):
            continue
        parts = line.split("\t")
        if len(parts) != 7:
            raise ValueError("Invalid Netscape cookie row on line %d" % number)
        domain_field = parts[0]
        domain = domain_field[len("#HttpOnly_"):] if domain_field.startswith("#HttpOnly_") else domain_field
        if not _cookie_domain_allowed(domain):
            dropped += 1
            continue
        name = parts[5].strip()
        if not name:
            raise ValueError("Cookie name is missing on line %d" % number)
        cookie_count += 1
        if domain.lower().lstrip(".").endswith("youtube.com"):
            youtube_count += 1
        upper_name = name.upper()
        if upper_name in COOKIE_AUTH_NAMES or "SID" in upper_name or upper_name == "LOGIN_INFO":
            auth_names.add(upper_name)
        kept.append("\t".join(parts))

    if cookie_count < 1 or youtube_count < 1:
        raise ValueError("No youtube.com cookies were found. Export only the YouTube session in Netscape cookies.txt format")
    if not auth_names:
        raise ValueError("The file contains YouTube cookies but no recognised signed-in session cookies. Export again after signing in")
    payload = ("\n".join(kept) + "\n").encode("utf-8")
    return payload, {
        "cookieCount": cookie_count,
        "youtubeCookieCount": youtube_count,
        "authenticationCookieCount": len(auth_names),
        "droppedOtherSiteCookies": dropped,
    }


def youtube_auth_status() -> Dict[str, Any]:
    status: Dict[str, Any] = {
        "supported": True,
        "configured": False,
        "valid": False,
        "path": str(YOUTUBE_COOKIES),
        "maxBytes": MAX_COOKIE_BYTES,
        "updatedAt": "",
        "size": 0,
        "cookieCount": 0,
    }
    try:
        secure_cookie_permissions()
        if not YOUTUBE_COOKIES.is_file():
            return status
        stat = YOUTUBE_COOKIES.stat()
        status["configured"] = True
        status["size"] = stat.st_size
        status["updatedAt"] = datetime.fromtimestamp(stat.st_mtime, timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
        _, details = normalize_cookie_payload(YOUTUBE_COOKIES.read_bytes())
        status.update(details)
        status["valid"] = True
    except (OSError, ValueError) as exc:
        status["error"] = clean_text(str(exc), 300)
    return status


def write_youtube_cookies(raw: bytes) -> Dict[str, Any]:
    normalized, details = normalize_cookie_payload(raw)
    ensure_layout_without_index_recursion()
    YOUTUBE_COOKIES.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(YOUTUBE_COOKIES.parent, 0o700)
    except OSError:
        pass
    temp = YOUTUBE_COOKIES.with_name(".%s.%s.%s.tmp" % (YOUTUBE_COOKIES.name, os.getpid(), threading.get_ident()))
    try:
        with temp.open("xb") as handle:
            handle.write(normalized)
            handle.flush()
            try:
                os.fsync(handle.fileno())
            except OSError:
                pass
        os.chmod(temp, 0o600)
        os.replace(temp, YOUTUBE_COOKIES)
        os.chmod(YOUTUBE_COOKIES, 0o600)
    finally:
        unlink_if_exists(temp)
    with JOB_LOCK:
        DOWNLOADER_STATUS_CACHE["checked"] = 0.0
        DOWNLOADER_STATUS_CACHE["data"] = {}
    status = youtube_auth_status()
    status.update(details)
    return status


def remove_youtube_cookies() -> Dict[str, Any]:
    unlink_if_exists(YOUTUBE_COOKIES)
    with JOB_LOCK:
        DOWNLOADER_STATUS_CACHE["checked"] = 0.0
        DOWNLOADER_STATUS_CACHE["data"] = {}
    return youtube_auth_status()


def command_version(path: Path, *args: str) -> str:
    if not path.is_file() or not os.access(str(path), os.X_OK):
        return ""
    try:
        result = subprocess.run(
            [str(path), *args],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=8,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return ""
    first = (result.stdout or "").strip().splitlines()
    return first[0][:120] if result.returncode == 0 and first else ""


def downloader_status(force: bool = False) -> Dict[str, Any]:
    now = time.monotonic()
    with JOB_LOCK:
        cached = DOWNLOADER_STATUS_CACHE.get("data") or {}
        if not force and cached and now - float(DOWNLOADER_STATUS_CACHE.get("checked", 0.0)) < 300:
            return dict(cached)
    ytdlp_version = command_version(YTDLP, "--version")
    deno_version = command_version(DENO, "--version")
    data = {
        "available": bool(ytdlp_version),
        "path": str(YTDLP),
        "version": ytdlp_version,
        "jsRuntimeAvailable": bool(deno_version),
        "jsRuntime": "deno" if deno_version else "",
        "jsRuntimeVersion": deno_version,
        "fullYouTubeSupport": bool(ytdlp_version and deno_version),
        "singleVideoOnly": True,
        "maxDurationSeconds": YOUTUBE_MAX_DURATION,
        "maxDownloadBytes": MAX_BYTES,
        "qualityOptions": [360, 720],
        "authentication": youtube_auth_status(),
    }
    with JOB_LOCK:
        DOWNLOADER_STATUS_CACHE["checked"] = now
        DOWNLOADER_STATUS_CACHE["data"] = dict(data)
    return data


def validate_youtube_url(value: str) -> str:
    value = clean_text(value, 2000)
    try:
        parsed = urlparse(value)
    except Exception:
        raise ValueError("Invalid YouTube URL")
    if parsed.scheme not in {"http", "https"}:
        raise ValueError("Only http or https YouTube URLs are accepted")
    host = (parsed.hostname or "").lower().rstrip(".")
    if host not in YOUTUBE_HOSTS:
        raise ValueError("Only YouTube video links are accepted")
    path = parsed.path.rstrip("/")
    if host == "youtu.be":
        video_id = path.strip("/")
        if not re.fullmatch(r"[A-Za-z0-9_-]{6,20}", video_id):
            raise ValueError("Paste a single youtu.be video link")
        return value
    if path == "/watch":
        video_id = parse_qs(parsed.query).get("v", [""])[-1]
        if not re.fullmatch(r"[A-Za-z0-9_-]{6,20}", video_id):
            raise ValueError("The YouTube watch link has no valid video ID")
        return value
    if re.fullmatch(r"/(shorts|embed|live)/[A-Za-z0-9_-]{6,20}", path):
        return value
    raise ValueError("Paste a single YouTube watch, Shorts, live-video, embed, or youtu.be link")


def quality_selector(quality: str) -> str:
    # Prefer a single H.264/AAC MP4 because it is the most reliable format in
    # Chromium on small ARM boards. Fall back to another combined MP4 or WebM;
    # never request separate streams, so ffmpeg and re-encoding are unnecessary.
    if quality == "360":
        return "best[ext=mp4][height<=360][vcodec^=avc1][acodec^=mp4a]/best[ext=mp4][height<=360][vcodec!=none][acodec!=none]/best[ext=webm][height<=360][vcodec!=none][acodec!=none]"
    return "best[ext=mp4][height<=720][vcodec^=avc1][acodec^=mp4a]/best[ext=mp4][height<=720][vcodec!=none][acodec!=none]/best[ext=webm][height<=720][vcodec!=none][acodec!=none]/best[ext=mp4][height<=360][vcodec!=none][acodec!=none]"


def ytdlp_base_args() -> list:
    args = [
        str(YTDLP),
        "--ignore-config",
        "--no-playlist",
        "--no-warnings",
        "--no-colors",
        "--no-cache-dir",
        "--socket-timeout", "20",
        "--retries", "3",
        "--fragment-retries", "3",
    ]
    if DENO.is_file() and os.access(str(DENO), os.X_OK):
        args.extend(["--js-runtimes", "deno:%s" % DENO])
    auth = youtube_auth_status()
    if auth.get("valid"):
        args.extend(["--cookies", str(YOUTUBE_COOKIES)])
    return args


def public_job(job: Dict[str, Any]) -> Dict[str, Any]:
    allowed = {
        "id", "category", "section", "title", "language", "notes", "quality",
        "url", "status", "phase", "message", "percent", "speed", "eta",
        "downloadedBytes", "totalBytes", "createdAt", "startedAt", "completedAt",
        "mediaId", "sourceTitle", "uploader", "videoId", "duration", "error",
        "cancelRequested", "authenticationUsed",
    }
    return {key: job.get(key) for key in allowed if key in job}


def prune_jobs() -> None:
    with JOB_LOCK:
        terminal = [job for job in DOWNLOAD_JOBS.values() if job.get("status") in TERMINAL_JOB_STATES]
        terminal.sort(key=lambda job: str(job.get("completedAt") or job.get("createdAt") or ""), reverse=True)
        keep_ids = {str(job.get("id")) for job in terminal[:YOUTUBE_JOB_HISTORY]}
        for job_id, job in list(DOWNLOAD_JOBS.items()):
            if job.get("status") in TERMINAL_JOB_STATES and job_id not in keep_ids:
                DOWNLOAD_JOBS.pop(job_id, None)
                DOWNLOAD_PROCESSES.pop(job_id, None)


def active_job() -> Optional[Dict[str, Any]]:
    with JOB_LOCK:
        for job in DOWNLOAD_JOBS.values():
            if job.get("status") not in TERMINAL_JOB_STATES:
                return dict(job)
    return None


def update_job(job_id: str, **changes: Any) -> None:
    with JOB_LOCK:
        job = DOWNLOAD_JOBS.get(job_id)
        if not job:
            return
        job.update(changes)
    if changes.get("status") in TERMINAL_JOB_STATES:
        prune_jobs()


def cancel_requested(job_id: str) -> bool:
    with JOB_LOCK:
        return bool(DOWNLOAD_JOBS.get(job_id, {}).get("cancelRequested"))


def remove_job_files(category: str, media_id: str) -> None:
    category_dir = VIDEOS / category
    if not category_dir.is_dir():
        return
    for path in category_dir.glob(media_id + "-*"):
        try:
            if path.is_file():
                path.unlink()
        except OSError:
            pass
    for path in category_dir.glob("." + media_id + "*"):
        try:
            if path.is_file():
                path.unlink()
        except OSError:
            pass


def error_tail(value: str, limit: int = 900) -> str:
    lines = [line.strip() for line in (value or "").splitlines() if line.strip()]
    text = " | ".join(lines[-5:])
    text = re.sub(r"(?:\s*\|\s*null)+$", "", text, flags=re.IGNORECASE).strip()
    lower = text.lower()
    auth = youtube_auth_status()
    if "sign in to confirm you" in lower and "not a bot" in lower:
        if auth.get("valid"):
            return "YouTube rejected the saved session. Replace the YouTube cookies.txt file with a fresh private-window export, then retry"
        return "YouTube requires a signed-in session for this connection. Open Media → Import link → YouTube access and add a fresh cookies.txt file"
    if "cookies" in lower and any(token in lower for token in ("expired", "invalid", "not valid", "no longer valid")):
        return "The saved YouTube session has expired. Replace cookies.txt with a fresh export, then retry"
    return text[-limit:] or "yt-dlp did not provide an error message"


def run_capture_for_job(job_id: str, args: list, timeout: int) -> Tuple[int, str]:
    process = subprocess.Popen(
        args,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
        env={**os.environ, "HOME": "/tmp", "DENO_DIR": "/tmp/bothy-deno-cache"},
    )
    with JOB_LOCK:
        DOWNLOAD_PROCESSES[job_id] = process
    try:
        output, _ = process.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        process.kill()
        output, _ = process.communicate()
        return 124, (output or "") + "\nTimed out"
    finally:
        with JOB_LOCK:
            DOWNLOAD_PROCESSES.pop(job_id, None)
        secure_cookie_permissions()
    return process.returncode, output or ""


def parse_progress_line(job_id: str, line: str) -> None:
    if not line.startswith("BOTHY_PROGRESS\t"):
        return
    parts = line.rstrip("\r\n").split("\t")
    while len(parts) < 8:
        parts.append("")
    _, status, downloaded, total, estimate, percent, speed, eta = parts[:8]
    def as_int(value: str) -> int:
        try:
            return max(0, int(value))
        except (TypeError, ValueError):
            return 0
    total_bytes = as_int(total) or as_int(estimate)
    try:
        percent_value = float(percent.strip().replace("%", ""))
    except (TypeError, ValueError):
        percent_value = 0.0
    update_job(
        job_id,
        status="downloading",
        phase=status or "downloading",
        percent=max(0.0, min(100.0, percent_value)),
        downloadedBytes=as_int(downloaded),
        totalBytes=total_bytes,
        speed=clean_text(speed, 80),
        eta=clean_text(eta, 80),
        message="Downloading video",
    )


def run_youtube_job(job_id: str) -> None:
    with JOB_LOCK:
        job = dict(DOWNLOAD_JOBS.get(job_id) or {})
    if not job:
        return
    category = str(job.get("category"))
    media_id = job_id
    category_dir = VIDEOS / category
    category_dir.mkdir(parents=True, exist_ok=True)
    try:
        if cancel_requested(job_id):
            raise InterruptedError("Download cancelled")
        auth_used = bool(youtube_auth_status().get("valid"))
        update_job(job_id, status="probing", phase="probing", startedAt=utc_now(), message="Reading YouTube metadata", authenticationUsed=auth_used)
        probe_args = ytdlp_base_args() + ["--quiet", "--dump-single-json", "--skip-download", str(job.get("url"))]
        code, output = run_capture_for_job(job_id, probe_args, 180)
        if cancel_requested(job_id):
            raise InterruptedError("Download cancelled")
        if code != 0:
            raise RuntimeError(error_tail(output))
        try:
            metadata = json.loads(output)
        except json.JSONDecodeError as exc:
            raise RuntimeError("Could not read video metadata: %s" % exc)
        if not isinstance(metadata, dict):
            raise RuntimeError("YouTube returned invalid metadata")
        live_status = str(metadata.get("live_status") or "")
        if metadata.get("is_live") or live_status in {"is_live", "is_upcoming"}:
            raise RuntimeError("Live or upcoming streams are not supported; use a finished single video")
        duration = int(metadata.get("duration") or 0)
        if YOUTUBE_MAX_DURATION > 0 and duration > YOUTUBE_MAX_DURATION:
            raise RuntimeError("Video is longer than the configured maximum duration")
        estimated = int(metadata.get("filesize") or metadata.get("filesize_approx") or 0)
        if estimated and estimated > MAX_BYTES:
            raise RuntimeError("Selected video exceeds the configured download limit")
        if estimated and disk_status()["free"] < estimated + RESERVE_BYTES:
            raise RuntimeError("Not enough free space for this video")
        video_id = clean_text(str(metadata.get("id") or ""), 80)
        with INDEX_LOCK:
            index = load_index()
            duplicate = next((item for item in index["items"] if item.get("category") == category and video_id and item.get("sourceVideoId") == video_id), None)
        if duplicate:
            raise RuntimeError("This YouTube video is already stored in this category")
        source_title = clean_text(str(metadata.get("title") or "Untitled YouTube video"), 240)
        uploader = clean_text(str(metadata.get("uploader") or metadata.get("channel") or ""), 180)
        update_job(
            job_id,
            sourceTitle=source_title,
            uploader=uploader,
            videoId=video_id,
            duration=duration,
            message="Starting video download",
            percent=0.0,
        )
        if cancel_requested(job_id):
            raise InterruptedError("Download cancelled")
        template = str(category_dir / (media_id + "-%(title).120B.%(ext)s"))
        progress_template = "download:BOTHY_PROGRESS\t%(progress.status)s\t%(progress.downloaded_bytes)s\t%(progress.total_bytes)s\t%(progress.total_bytes_estimate)s\t%(progress._percent_str)s\t%(progress._speed_str)s\t%(progress._eta_str)s"
        args = ytdlp_base_args() + [
            "--no-simulate",
            "--newline",
            "--progress",
            "--concurrent-fragments", "1",
            "--max-filesize", str(MAX_BYTES),
            "--format", quality_selector(str(job.get("quality") or "720")),
            "--restrict-filenames",
            "--output", template,
            "--progress-template", progress_template,
            str(job.get("url")),
        ]
        process = subprocess.Popen(
            args,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
            env={**os.environ, "HOME": "/tmp", "DENO_DIR": "/tmp/bothy-deno-cache"},
        )
        with JOB_LOCK:
            DOWNLOAD_PROCESSES[job_id] = process
        output_lines = []
        abort_reason = ""
        assert process.stdout is not None
        for line in process.stdout:
            output_lines.append(line)
            if len(output_lines) > 80:
                output_lines = output_lines[-80:]
            parse_progress_line(job_id, line)
            with JOB_LOCK:
                downloaded_now = int(DOWNLOAD_JOBS.get(job_id, {}).get("downloadedBytes") or 0)
            if downloaded_now > MAX_BYTES:
                abort_reason = "Download exceeded the configured size limit"
                process.terminate()
                break
            try:
                if disk_status()["free"] < RESERVE_BYTES:
                    abort_reason = "Download stopped because the media disk is nearly full"
                    process.terminate()
                    break
            except OSError:
                pass
            if cancel_requested(job_id):
                process.terminate()
                break
        try:
            code = process.wait(timeout=12)
        except subprocess.TimeoutExpired:
            process.kill()
            code = process.wait(timeout=5)
        finally:
            with JOB_LOCK:
                DOWNLOAD_PROCESSES.pop(job_id, None)
            secure_cookie_permissions()
        if cancel_requested(job_id):
            raise InterruptedError("Download cancelled")
        if abort_reason:
            raise RuntimeError(abort_reason)
        if code != 0:
            raise RuntimeError(error_tail("".join(output_lines)))
        update_job(job_id, status="indexing", phase="indexing", percent=100.0, message="Adding video to the Media library")
        candidates = [
            path for path in category_dir.glob(media_id + "-*")
            if path.is_file() and path.suffix.lower() in SAFE_EXTENSIONS and not path.name.endswith(".part")
        ]
        if not candidates:
            raise RuntimeError("Download finished but no supported video file was created")
        candidates.sort(key=lambda path: (path.stat().st_mtime, path.stat().st_size), reverse=True)
        destination = candidates[0]
        for extra in candidates[1:]:
            unlink_if_exists(extra)
        stat = destination.stat()
        if stat.st_size > MAX_BYTES:
            raise RuntimeError("Downloaded video exceeds the configured size limit")
        ext = destination.suffix.lower()
        display_title = clean_text(str(job.get("title") or source_title), 160) or source_title
        original_name = safe_filename(display_title + ext)
        item = {
            "id": media_id,
            "category": category,
            "section": clean_text(str(job.get("section") or ""), 80),
            "title": display_title,
            "language": clean_text(str(job.get("language") or "neutral"), 16),
            "notes": clean_text(str(job.get("notes") or ""), 1200),
            "originalName": original_name,
            "storedName": destination.name,
            "extension": ext,
            "mime": SAFE_EXTENSIONS[ext],
            "size": stat.st_size,
            "sha256": "",
            "createdAt": utc_now(),
            "source": "youtube-import",
            "sourceUrl": clean_text(str(job.get("url") or ""), 2000),
            "sourceVideoId": video_id,
            "sourceTitle": source_title,
            "sourceUploader": uploader,
            "duration": duration,
            "quality": str(job.get("quality") or "720"),
        }
        with INDEX_LOCK:
            index = load_index()
            index["items"].append(item)
            write_index(index)
        update_job(
            job_id,
            status="complete",
            phase="complete",
            message="Video imported",
            percent=100.0,
            mediaId=media_id,
            completedAt=utc_now(),
        )
    except InterruptedError:
        remove_job_files(category, media_id)
        update_job(
            job_id,
            status="cancelled",
            phase="cancelled",
            message="Download cancelled",
            error="",
            completedAt=utc_now(),
        )
    except Exception as exc:
        remove_job_files(category, media_id)
        update_job(
            job_id,
            status="failed",
            phase="failed",
            message="YouTube import failed",
            error=clean_text(str(exc), 1200),
            completedAt=utc_now(),
        )


def start_youtube_job(payload: Dict[str, Any]) -> Dict[str, Any]:
    info = downloader_status(force=True)
    if not info.get("available"):
        raise RuntimeError("yt-dlp is not installed or executable")
    url = validate_youtube_url(str(payload.get("url") or ""))
    category = clean_text(str(payload.get("category") or ""), 64).lower()
    section = clean_text(str(payload.get("section") or ""), 80)
    title = clean_text(str(payload.get("title") or ""), 160)
    language = clean_text(str(payload.get("language") or "neutral"), 16).lower()
    notes = clean_text(str(payload.get("notes") or ""), 1200)
    quality = clean_text(str(payload.get("quality") or "720"), 8)
    rights_confirmed = payload.get("rightsConfirmed") is True
    if not CATEGORY_RE.fullmatch(category):
        raise ValueError("Invalid category")
    if language not in {"neutral", "en", "de"}:
        raise ValueError("Invalid language")
    if quality not in {"360", "720"}:
        raise ValueError("Invalid quality selection")
    if not rights_confirmed:
        raise ValueError("Confirm that you own the video or have permission to download it")
    with JOB_LOCK:
        for existing in DOWNLOAD_JOBS.values():
            if existing.get("status") not in TERMINAL_JOB_STATES:
                raise RuntimeError("Another YouTube download is already running")
        job_id = uuid.uuid4().hex
        job = {
            "id": job_id,
            "category": category,
            "section": section,
            "title": title,
            "language": language,
            "notes": notes,
            "quality": quality,
            "url": url,
            "status": "queued",
            "phase": "queued",
            "message": "Queued",
            "percent": 0.0,
            "speed": "",
            "eta": "",
            "downloadedBytes": 0,
            "totalBytes": 0,
            "createdAt": utc_now(),
            "cancelRequested": False,
        }
        DOWNLOAD_JOBS[job_id] = job
    thread = threading.Thread(target=run_youtube_job, args=(job_id,), name="youtube-import-" + job_id[:8], daemon=True)
    thread.start()
    return public_job(job)


def request_job_cancel(job_id: str) -> Optional[Dict[str, Any]]:
    with JOB_LOCK:
        job = DOWNLOAD_JOBS.get(job_id)
        if not job:
            return None
        if job.get("status") in TERMINAL_JOB_STATES:
            return public_job(job)
        job["cancelRequested"] = True
        job["status"] = "cancelling"
        job["phase"] = "cancelling"
        job["message"] = "Cancelling download"
        process = DOWNLOAD_PROCESSES.get(job_id)
        if process and process.poll() is None:
            try:
                process.terminate()
            except OSError:
                pass
        return public_job(job)


class KnowledgeMediaHandler(BaseHTTPRequestHandler):
    server_version = "BothyKnowledgeMedia/1.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: Any) -> None:
        sys.stderr.write("%s - - [%s] %s\n" % (self.client_address[0], self.log_date_time_string(), fmt % args))

    def _cors(self) -> None:
        origin = self.headers.get("Origin")
        if origin and origin_allowed(origin, self.headers.get("Host")):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, PUT, POST, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Knowledge-Media-Client")
        self.send_header("Access-Control-Expose-Headers", "Accept-Ranges, Content-Length, Content-Range")

    def _reject_origin(self) -> bool:
        origin = self.headers.get("Origin")
        if origin and not origin_allowed(origin, self.headers.get("Host")):
            self._json(HTTPStatus.FORBIDDEN, {"ok": False, "error": "Origin not allowed"}, cors=False)
            return True
        return False

    def _reject_change(self) -> bool:
        """Refuse a change that didn't come through the Settings gateway (or any request from a foreign page)."""
        if self._reject_origin():
            return True
        supplied = self.headers.get("X-Bothy-Gateway", "")
        if not GATEWAY_TOKEN or not hmac.compare_digest(supplied.encode(), GATEWAY_TOKEN.encode()):
            self._json(HTTPStatus.FORBIDDEN, {"ok": False, "error": "Changes go through the Settings gateway (Settings PIN).",
                                              "authentication_required": True})
            return True
        return False

    def _json(self, status: int, payload: Dict[str, Any], *, cors: bool = True) -> None:
        body = (json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
        self.send_response(status)
        if cors:
            self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _query(self) -> Dict[str, str]:
        values = parse_qs(urlparse(self.path).query, keep_blank_values=True)
        return {key: value[-1] if value else "" for key, value in values.items()}

    def _read_json(self, limit: int = 65536) -> Dict[str, Any]:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ValueError("Invalid Content-Length")
        if length < 1 or length > limit:
            raise ValueError("Invalid request size")
        raw = self.rfile.read(length)
        try:
            payload = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise ValueError("Request body must be valid JSON")
        if not isinstance(payload, dict):
            raise ValueError("JSON request must be an object")
        return payload

    def _find_item(self, media_id: str) -> Tuple[Optional[Dict[str, Any]], Optional[Dict[str, Any]]]:
        if not ID_RE.fullmatch(media_id):
            return None, None
        with INDEX_LOCK:
            index = load_index()
            for item in index["items"]:
                if item.get("id") == media_id:
                    return index, item
        return None, None

    def do_OPTIONS(self) -> None:
        if self._reject_origin():
            return
        self.send_response(HTTPStatus.NO_CONTENT)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_HEAD(self) -> None:
        self._dispatch_get(head_only=True)

    def do_GET(self) -> None:
        self._dispatch_get(head_only=False)

    def _dispatch_get(self, head_only: bool) -> None:
        if self._reject_origin():
            return
        path = urlparse(self.path).path
        if path in {"/", "/health", "/api/status"}:
            with INDEX_LOCK:
                index = load_index()
            current_download = active_job()
            self._json(HTTPStatus.OK, {
                "ok": True,
                "service": "bothy-knowledge-media",
                "version": VERSION,
                "bind": BIND,
                "port": PORT,
                "root": str(ROOT),
                "videoRoot": str(VIDEOS),
                "maxUploadBytes": MAX_BYTES,
                "itemCount": len(index["items"]),
                "disk": disk_status(),
                "updatedAt": index.get("updatedAt"),
                "downloader": downloader_status(),
                "activeDownload": public_job(current_download) if current_download else None,
            })
            return
        if path == "/api/youtube/auth":
            self._json(HTTPStatus.OK, {"ok": True, "authentication": youtube_auth_status()})
            return
        if path == "/api/items":
            category = self._query().get("category", "")
            if category and not CATEGORY_RE.fullmatch(category):
                self._json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "Invalid category"})
                return
            with INDEX_LOCK:
                index = load_index()
                items = [public_item(item) for item in index["items"] if not category or item.get("category") == category]
            items.sort(key=lambda item: str(item.get("createdAt", "")), reverse=True)
            self._json(HTTPStatus.OK, {"ok": True, "items": items, "updatedAt": index.get("updatedAt")})
            return
        if path == "/api/youtube/jobs":
            category = self._query().get("category", "")
            if category and not CATEGORY_RE.fullmatch(category):
                self._json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "Invalid category"})
                return
            with JOB_LOCK:
                jobs = [public_job(job) for job in DOWNLOAD_JOBS.values() if not category or job.get("category") == category]
            jobs.sort(key=lambda job: str(job.get("createdAt", "")), reverse=True)
            self._json(HTTPStatus.OK, {"ok": True, "jobs": jobs, "downloader": downloader_status()})
            return
        job_match = re.fullmatch(r"/api/youtube/job/([a-f0-9]{32})", path)
        if job_match:
            with JOB_LOCK:
                job = DOWNLOAD_JOBS.get(job_match.group(1))
                payload = public_job(job) if job else None
            if not payload:
                self._json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Download job not found"})
                return
            self._json(HTTPStatus.OK, {"ok": True, "job": payload})
            return
        match = re.fullmatch(r"/(media|download)/([a-f0-9]{32})", path)
        if match:
            self._serve_media(match.group(2), attachment=match.group(1) == "download", head_only=head_only)
            return
        self._json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Not found"})

    def _serve_media(self, media_id: str, *, attachment: bool, head_only: bool) -> None:
        _, item = self._find_item(media_id)
        if not item:
            self._json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Media item not found"})
            return
        try:
            path = item_path(item)
        except ValueError:
            self._json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": "Invalid media index entry"})
            return
        if not path.is_file():
            self._json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Media file is missing"})
            return

        size = path.stat().st_size
        start, end = 0, max(0, size - 1)
        status = HTTPStatus.OK
        range_header = self.headers.get("Range")
        if range_header:
            match = re.fullmatch(r"bytes=(\d*)-(\d*)", range_header.strip())
            if not match:
                self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                self._cors()
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            first, last = match.groups()
            if first == "" and last:
                length = min(int(last), size)
                start = size - length
            elif first:
                start = int(first)
                if last:
                    end = min(int(last), size - 1)
            if start >= size or start > end:
                self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                self._cors()
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            status = HTTPStatus.PARTIAL_CONTENT

        length = end - start + 1 if size else 0
        mime = str(item.get("mime") or mimetypes.guess_type(path.name)[0] or "application/octet-stream")
        display_name = str(item.get("originalName") or path.name)
        disposition = "attachment" if attachment else "inline"
        encoded = quote(display_name, safe="")

        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", mime)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        if status == HTTPStatus.PARTIAL_CONTENT:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Disposition", f"{disposition}; filename*=UTF-8''{encoded}")
        self.send_header("Cache-Control", "private, max-age=3600")
        self.end_headers()
        if head_only or not length:
            return
        try:
            with path.open("rb") as handle:
                handle.seek(start)
                remaining = length
                while remaining:
                    chunk = handle.read(min(CHUNK, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_PUT(self) -> None:
        if self._reject_change():
            return
        path = urlparse(self.path).path
        if path == "/api/youtube/auth/cookies":
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                length = -1
            if length < 1:
                self._json(HTTPStatus.LENGTH_REQUIRED, {"ok": False, "error": "Content-Length is required"})
                return
            if length > MAX_COOKIE_BYTES:
                self._json(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, {"ok": False, "error": "cookies.txt exceeds the 2 MiB limit"})
                return
            try:
                status = write_youtube_cookies(self.rfile.read(length))
            except (OSError, ValueError) as exc:
                self._json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc), "authentication": youtube_auth_status()})
                return
            self._json(HTTPStatus.CREATED, {"ok": True, "authentication": status})
            return
        if path != "/api/upload":
            self._json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Not found"})
            return
        query = self._query()
        category = clean_text(query.get("category", ""), 64).lower()
        # name= is what the Settings gateway's upload helper sends (protected-api-v1.js); filename= the older page.
        filename = unquote(clean_text(query.get("name") or query.get("filename", ""), 240))
        title = clean_text(query.get("title", ""), 160)
        section = clean_text(query.get("section", ""), 80)
        language = clean_text(query.get("language", "neutral"), 16).lower()
        notes = clean_text(query.get("notes", ""), 1200)

        if not CATEGORY_RE.fullmatch(category):
            self._json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "Invalid category"})
            return
        if not filename:
            self._json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "Filename is required"})
            return
        ext = Path(filename).suffix.lower()
        if ext not in SAFE_EXTENSIONS:
            self._json(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, {"ok": False, "error": "Unsupported video type"})
            return
        if language not in {"neutral", "en", "de"}:
            self._json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "Invalid language"})
            return
        try:
            content_length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            content_length = -1
        if query.get("check") == "1":
            # check=1&size=<bytes>, no body: only say whether this file would be taken, so a refused one isn't sent.
            try:
                content_length = int(query.get("size", ""))
            except ValueError:
                content_length = -1
            if content_length >= 1 and content_length <= MAX_BYTES and disk_status()["free"] >= content_length + RESERVE_BYTES:
                self._json(HTTPStatus.OK, {"ok": True})
                return
        if content_length < 1:
            self._json(HTTPStatus.LENGTH_REQUIRED, {"ok": False, "error": "Content-Length is required"})
            return
        if content_length > MAX_BYTES:
            self._json(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, {"ok": False, "error": "Video exceeds the configured upload limit", "maxUploadBytes": MAX_BYTES})
            return
        if disk_status()["free"] < content_length + RESERVE_BYTES:
            self._json(HTTPStatus.INSUFFICIENT_STORAGE, {"ok": False, "error": "Not enough free space for this upload"})
            return

        media_id = uuid.uuid4().hex
        category_dir = VIDEOS / category
        category_dir.mkdir(parents=True, exist_ok=True)
        original_name = Path(filename.replace("\\", "/")).name[:240]
        stored_name = f"{media_id}-{safe_filename(original_name)}"
        destination = category_dir / stored_name
        temp = category_dir / f".{media_id}.upload.part"
        digest = hashlib.sha256()
        remaining = content_length
        try:
            with temp.open("xb") as handle:
                while remaining:
                    data = self.rfile.read(min(CHUNK, remaining))
                    if not data:
                        raise OSError("Upload ended before Content-Length bytes were received")
                    handle.write(data)
                    digest.update(data)
                    remaining -= len(data)
                handle.flush()
                try:
                    os.fsync(handle.fileno())
                except OSError:
                    pass
            os.replace(temp, destination)
        except Exception as exc:
            try:
                unlink_if_exists(temp)
            except OSError:
                pass
            self._json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": f"Upload failed: {exc}"})
            return

        mime = self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
        if not mime.startswith(("video/", "audio/")):
            mime = SAFE_EXTENSIONS[ext]
        item = {
            "id": media_id,
            "category": category,
            "section": section,
            "title": title or human_title(original_name),
            "language": language,
            "notes": notes,
            "originalName": original_name,
            "storedName": stored_name,
            "extension": ext,
            "mime": mime,
            "size": content_length,
            "sha256": digest.hexdigest(),
            "createdAt": utc_now(),
            "source": "browser-upload",
        }
        with INDEX_LOCK:
            index = load_index()
            index["items"].append(item)
            write_index(index)
        self._json(HTTPStatus.CREATED, {"ok": True, "item": public_item(item)})

    def do_POST(self) -> None:
        if self._reject_change():
            return
        path = urlparse(self.path).path
        if path == "/api/scan":
            category = clean_text(self._query().get("category", ""), 64).lower()
            if not CATEGORY_RE.fullmatch(category):
                self._json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "Invalid category"})
                return
            result = scan_category(category)
            self._json(HTTPStatus.OK, {"ok": True, **result})
            return
        if path == "/api/youtube":
            try:
                payload = self._read_json()
                job = start_youtube_job(payload)
            except ValueError as exc:
                self._json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
                return
            except RuntimeError as exc:
                status = HTTPStatus.CONFLICT if "already running" in str(exc).lower() else HTTPStatus.SERVICE_UNAVAILABLE
                self._json(status, {"ok": False, "error": str(exc), "downloader": downloader_status()})
                return
            self._json(HTTPStatus.ACCEPTED, {"ok": True, "job": job, "downloader": downloader_status()})
            return
        self._json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Not found"})

    def do_DELETE(self) -> None:
        if self._reject_change():
            return
        path = urlparse(self.path).path
        if path == "/api/youtube/auth/cookies":
            self._json(HTTPStatus.OK, {"ok": True, "authentication": remove_youtube_cookies()})
            return
        job_match = re.fullmatch(r"/api/youtube/job/([a-f0-9]{32})", path)
        if job_match:
            job = request_job_cancel(job_match.group(1))
            if not job:
                self._json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Download job not found"})
                return
            self._json(HTTPStatus.OK, {"ok": True, "job": job})
            return
        match = re.fullmatch(r"/api/item/([a-f0-9]{32})", path)
        if not match:
            self._json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Not found"})
            return
        media_id = match.group(1)
        with INDEX_LOCK:
            index = load_index()
            item = next((entry for entry in index["items"] if entry.get("id") == media_id), None)
            if not item:
                self._json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Media item not found"})
                return
            try:
                path_obj = item_path(item)
                unlink_if_exists(path_obj)
            except (OSError, ValueError) as exc:
                self._json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": f"Could not remove media file: {exc}"})
                return
            index["items"] = [entry for entry in index["items"] if entry.get("id") != media_id]
            write_index(index)
        self._json(HTTPStatus.OK, {"ok": True, "removed": media_id})


def scan_category(category: str) -> Dict[str, Any]:
    category_dir = VIDEOS / category
    category_dir.mkdir(parents=True, exist_ok=True)
    with INDEX_LOCK:
        index = load_index()
        existing_by_stored = {
            (str(item.get("category")), str(item.get("storedName"))): item
            for item in index["items"]
        }
        added = 0
        seen: Set[Tuple[str, str]] = set()
        for path in sorted(category_dir.iterdir()):
            if not path.is_file() or path.name.startswith(".") or path.suffix.lower() not in SAFE_EXTENSIONS:
                continue
            key = (category, path.name)
            seen.add(key)
            if key in existing_by_stored:
                item = existing_by_stored[key]
                stat = path.stat()
                item["size"] = stat.st_size
                item.setdefault("mime", SAFE_EXTENSIONS[path.suffix.lower()])
                item.setdefault("createdAt", datetime.fromtimestamp(stat.st_mtime, timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"))
                continue
            stat = path.stat()
            # Folder scans should stay fast even for multi-gigabyte videos.
            # Browser uploads are hashed while streaming; manually copied files
            # are indexed from their path, size, and modification time instead.
            media_id = uuid.uuid4().hex
            item = {
                "id": media_id,
                "category": category,
                "section": "",
                "title": human_title(path.name),
                "language": "neutral",
                "notes": "",
                "originalName": path.name,
                "storedName": path.name,
                "extension": path.suffix.lower(),
                "mime": SAFE_EXTENSIONS[path.suffix.lower()],
                "size": stat.st_size,
                "sha256": "",
                "createdAt": datetime.fromtimestamp(stat.st_mtime, timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
                "source": "folder-scan",
            }
            index["items"].append(item)
            existing_by_stored[key] = item
            added += 1

        removed = 0
        retained = []
        for item in index["items"]:
            if item.get("category") != category:
                retained.append(item)
                continue
            key = (category, str(item.get("storedName")))
            if key in seen:
                retained.append(item)
            else:
                try:
                    if item_path(item).is_file():
                        retained.append(item)
                    else:
                        removed += 1
                except ValueError:
                    removed += 1
        index["items"] = retained
        write_index(index)
        category_items = [public_item(item) for item in retained if item.get("category") == category]
    category_items.sort(key=lambda item: str(item.get("createdAt", "")), reverse=True)
    return {"added": added, "removed": removed, "items": category_items}


class KnowledgeMediaServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def self_test() -> None:
    ensure_layout()
    probe = ROOT / (".media-write-test-%s" % os.getpid())
    try:
        probe.write_text("ok\n", encoding="utf-8")
        if probe.read_text(encoding="utf-8") != "ok\n":
            raise RuntimeError("storage write test returned unexpected data")
    finally:
        unlink_if_exists(probe)
    with INDEX_LOCK:
        index = load_index()
        write_index(index)
    print(json.dumps({
        "ok": True,
        "service": "bothy-knowledge-media",
        "version": VERSION,
        "root": str(ROOT),
        "videoRoot": str(VIDEOS),
        "authRoot": str(AUTH_ROOT),
        "youtubeCookies": str(YOUTUBE_COOKIES),
        "itemCount": len(index.get("items", [])),
    }, separators=(",", ":")))


def main() -> None:
    if "--self-test" in sys.argv[1:]:
        self_test()
        return
    ensure_layout()
    server = KnowledgeMediaServer((BIND, PORT), KnowledgeMediaHandler)
    print("Bothy Knowledge Media %s listening on %s:%s" % (VERSION, BIND, PORT), flush=True)
    print("Media root: %s" % ROOT, flush=True)
    try:
        server.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
