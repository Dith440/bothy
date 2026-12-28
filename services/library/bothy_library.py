#!/usr/bin/env python3
"""Small, streaming Kiwix downloader. All writes require the Settings gateway."""
import ctypes
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import shutil
import stat
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import xml.etree.ElementTree as ET
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import bothy_conf

ROOT = Path(bothy_conf.content("kiwix"))
STATE = Path(os.environ.get("STATE_DIRECTORY", "/var/lib/bothy-library"))
RESULT = Path("/var/lib/bothy-library-index/result.json")
TOKEN = os.environ.get("BOTHY_GATEWAY_TOKEN", "")
CATALOGUE = "https://opds.library.kiwix.org/catalog/v2/entries"
ATOM = {"a": "http://www.w3.org/2005/Atom"}
METAL = {"m": "urn:ietf:params:xml:ns:metalink"}
ACTIVE = {"preparing", "downloading", "verifying", "indexing", "pausing"}
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,239}\.zim\Z")
LOCK = threading.RLock()
CAT_LOCK = threading.BoundedSemaphore(2)
CACHE = {}
CHOICES = {}
CATEGORIES = ("gutenberg", "iFixit", "mooc", "other", "phet", "psiram", "stack_exchange",
              "ted", "vikidia", "wikibooks", "wikipedia", "wikiquote", "wikisource",
              "wikiversity", "wikivoyage", "wiktionary")
CATEGORY_CACHE = (0, CATEGORIES)
JOB = {}
REMOVAL = {}
REMOVAL_ACTIVE = {"deleting", "indexing"}
STOP = threading.Event()


class Problem(Exception):
    def __init__(self, message, code=400):
        super().__init__(message)
        self.code = code


def atomic_json(path, data):
    temp = path.with_name(path.name + ".tmp")
    with temp.open("w", encoding="utf-8") as stream:
        json.dump(data, stream, ensure_ascii=False)
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(temp, path)


def update(**changes):
    with LOCK:
        JOB.update(changes, updated=time.time())
        atomic_json(STATE / "job.json", JOB)


def official(url):
    parsed = urllib.parse.urlsplit(url)
    return (parsed.scheme == "https" and parsed.hostname in {
        "download.kiwix.org", "lb.download.kiwix.org"}
        and not parsed.username and parsed.port in (None, 443)
        and parsed.path.startswith("/zim/") and not parsed.query and not parsed.fragment)


def open_url(url, headers=None):
    # Only catalogue-issued URLs enter here. TLS and checksums authenticate mirrors.
    request = urllib.request.Request(url, headers={"User-Agent": "Bothy Library/1.0", **(headers or {})})
    return urllib.request.urlopen(request, timeout=25)


def xml_url(url, limit):
    with open_url(url) as response:
        if urllib.parse.urlsplit(response.geturl()).scheme != "https":
            raise Problem("The catalogue requires a secure connection.", 502)
        raw = response.read(limit + 1)
    if len(raw) > limit:
        raise Problem("The catalogue response was too large. Please narrow your search.", 502)
    if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
        raise Problem("Invalid catalogue response.", 502)
    return ET.fromstring(raw)


def category_choices():
    global CATEGORY_CACHE
    if CATEGORY_CACHE[0] > time.time():
        return CATEGORY_CACHE[1]
    try:
        feed = xml_url(CATALOGUE.rsplit("/", 1)[0] + "/categories", 256 * 1024)
        names = {entry.findtext("a:title", "", ATOM).strip() for entry in feed.findall("a:entry", ATOM)}
        names = sorted(name for name in names if re.fullmatch(r"[A-Za-z][A-Za-z0-9_-]{0,63}", name))
        if names:
            CATEGORY_CACHE = (time.time() + 3600, tuple(names))
    except (OSError, ValueError, ET.ParseError, Problem):
        # Browsing books still works if the category index is temporarily unavailable.
        CATEGORY_CACHE = (time.time() + 60, CATEGORY_CACHE[1])
    return CATEGORY_CACHE[1]


def catalogue(query):
    q = query.get("q", [""])[0].strip()
    language = query.get("language", ["eng"])[0]
    category = query.get("category", ["all"])[0]
    try:
        start = int(query.get("start", ["0"])[0])
    except ValueError:
        raise Problem("Invalid page.")
    if len(q) > 160 or start < 0 or start > 50000 or not re.fullmatch(r"[a-z]{3}|all", language):
        raise Problem("Invalid search.")
    if not re.fullmatch(r"[A-Za-z][A-Za-z0-9_-]{0,63}", category):
        raise Problem("Invalid category.")
    key = (q, language, category, start)
    with LOCK:
        cached = CACHE.get(key)
        if cached and cached[0] > time.time():
            return cached[1]
    if not CAT_LOCK.acquire(blocking=False):
        raise Problem("The catalogue is busy. Please try again shortly.", 429)
    try:
        params = {"count": 24, "start": start}
        if q:
            params["q"] = q
        if language != "all":
            params["lang"] = language
        if category != "all":
            params["category"] = category
        feed = xml_url(CATALOGUE + "?" + urllib.parse.urlencode(params), 3 * 1024 * 1024)
        items = []
        choices = {}
        for entry in feed.findall("a:entry", ATOM):
            links = [l for l in entry.findall("a:link", ATOM) if l.get("type") == "application/x-zim"]
            if not links:
                continue
            url = links[0].get("href", "")
            if url.endswith(".zim"):  # since December 2026 the catalogue links the book itself; the checksums are beside it
                url += ".meta4"
            if not official(url) or not url.endswith(".zim.meta4"):
                continue
            filename = urllib.parse.urlsplit(url).path.rsplit("/", 1)[-1][:-6]
            if not NAME.fullmatch(filename):
                continue
            ident = hashlib.sha256(url.encode()).hexdigest()[:24]
            item = {"id": ident, "filename": filename, "size": int(links[0].get("length", 0))}
            for field in ("title", "summary", "language", "flavour", "updated", "category"):
                item[field] = (entry.findtext("a:" + field, "", ATOM) or "")[:1600]
            thumbnail = entry.find("a:link[@rel='http://opds-spec.org/image/thumbnail']", ATOM)
            if thumbnail is not None:
                href = urllib.parse.urljoin(CATALOGUE, thumbnail.get("href", ""))
                if href.startswith("https://opds.library.kiwix.org/catalog/v2/illustration/"):
                    item["thumbnail"] = href
            items.append(item)
            choices[ident] = (time.time() + 3600, dict(item, meta4=url))
        total = int(feed.findtext("a:totalResults", str(len(items)), ATOM))
        result = {"ok": True, "items": items, "total": total, "start": start, "categories": category_choices(),
                  "next": start + 24 if start + 24 < total else None}
        with LOCK:
            now = time.time()
            for ident in list(CHOICES):
                if CHOICES[ident][0] < now:
                    del CHOICES[ident]
            CHOICES.update(choices)
            while len(CHOICES) > 1000:
                del CHOICES[next(iter(CHOICES))]
            CACHE[key] = (now + 180, result)
            while len(CACHE) > 32:
                del CACHE[next(iter(CACHE))]
        return result
    finally:
        CAT_LOCK.release()


def archive_id(relative, info):
    identity = (relative, info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns)
    return hashlib.sha256(json.dumps(identity).encode()).hexdigest()


def archives():
    result = []
    for folder, directories, filenames in os.walk(ROOT, followlinks=False):
        directories[:] = [name for name in directories if not name.startswith(".")]
        for name in filenames:
            if not name.lower().endswith(".zim"):
                continue
            path = Path(folder) / name
            try:
                info = path.stat(follow_symlinks=False)
                if not stat.S_ISREG(info.st_mode):
                    continue
                relative = path.relative_to(ROOT).as_posix()
                result.append({"id": archive_id(relative, info), "file": relative,
                               "filename": name, "size": info.st_size})
            except OSError:
                continue
    return sorted(result, key=lambda item: item["file"].lower())


def inventory():
    books = archives()
    with LOCK:
        job = {k: v for k, v in JOB.items() if k not in {"meta4", "sha256"}}
        removal = dict(REMOVAL)
    return {"ok": True, "files": [book["filename"] for book in books], "archives": books,
            "free": shutil.disk_usage(ROOT).free, "job": job, "removal": removal}


def paths(job):
    name = job.get("filename", "")
    if not NAME.fullmatch(name):
        raise Problem("Invalid archive filename.")
    staging = ROOT / ".bothy-download"
    staging.mkdir(mode=0o700, exist_ok=True)
    if staging.is_symlink() or not staging.is_dir():
        raise Problem("The download folder is not a regular directory.")
    part, dest = staging / (name + ".part"), ROOT / name
    if part.is_symlink() or dest.is_symlink():
        raise Problem("The archive path is not a regular file.")
    if part.exists() and not part.is_file():
        raise Problem("The partial download is not a regular file.")
    return part, dest


def cancelled():
    if STOP.is_set():
        raise Problem("Download paused.")


def publish(part, dest, source_dir=-100, destination_dir=-100):
    # Linux renameat2 also protects files created by a concurrent USB/CLI import.
    # Unlike hard links it works when the content disk uses exFAT.
    libc = ctypes.CDLL(None, use_errno=True)
    rename = libc.renameat2
    rename.argtypes = (ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint)
    rename.restype = ctypes.c_int
    if rename(source_dir, os.fsencode(part), destination_dir, os.fsencode(dest), 1):
        error = ctypes.get_errno()
        raise OSError(error, os.strerror(error), str(dest))


def refresh_index():
    ident = uuid.uuid4().hex
    atomic_json(STATE / "refresh", {"id": ident})
    deadline = time.monotonic() + 150
    while time.monotonic() < deadline:
        time.sleep(1)
        try:
            result = json.loads(RESULT.read_text())
            if result.get("id") == ident:
                if not result.get("ok"):
                    raise Problem("Library could not refresh. Please try again.")
                return
        except (OSError, ValueError):
            pass
    raise Problem("Library refresh timed out. Please try again.")


def reindex():
    update(state="indexing", error="")
    try:
        refresh_index()
    except Problem as exc:
        raise Problem("The book is downloaded, but Library could not refresh. Try 'Add to Library' again.") from exc


def removal_update(**changes):
    with LOCK:
        REMOVAL.update(changes, updated=time.time())
        atomic_json(STATE / "removal.json", REMOVAL)


def removal_worker():
    try:
        refresh_index()
        removal_update(state="ready", error="")
    except Exception:
        removal_update(state="index_failed", error="The file was deleted, but Library could not refresh. Retry the refresh.")


def delete_archive(book):
    # Hold directory descriptors so symlinked parents cannot escape the ZIM root. The root
    # itself is the owner's setting and may be a link to another disk.
    root_fd = os.open(ROOT, os.O_RDONLY | os.O_DIRECTORY)
    descriptors = [root_fd]
    source_fd = root_fd
    pending = uuid.uuid4().hex + ".pending"
    moved = False
    try:
        parts = Path(book["file"]).parts
        for component in parts[:-1]:
            source_fd = os.open(component, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=source_fd)
            descriptors.append(source_fd)
        info = os.stat(parts[-1], dir_fd=source_fd, follow_symlinks=False)
        if not stat.S_ISREG(info.st_mode) or archive_id(book["file"], info) != book["id"]:
            raise Problem("This file changed. Close this dialog and select the book again.", 409)
        try:
            os.mkdir(".bothy-delete", mode=0o700, dir_fd=root_fd)
        except FileExistsError:
            pass
        trash_fd = os.open(".bothy-delete", os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=root_fd)
        descriptors.append(trash_fd)
        publish(parts[-1], pending, source_fd, trash_fd)
        moved = True
        actual = os.stat(pending, dir_fd=trash_fd, follow_symlinks=False)
        # A rename changes ctime; compare the inode, size and content modification time.
        if not stat.S_ISREG(actual.st_mode) or any(getattr(actual, key) != getattr(info, key)
                for key in ("st_dev", "st_ino", "st_size", "st_mtime_ns")):
            raise Problem("This file changed. Close this dialog and select the book again.", 409)
        os.unlink(pending, dir_fd=trash_fd)
        moved = False
    finally:
        if moved:
            # Never overwrite a concurrent import while restoring an interrupted removal.
            try:
                publish(pending, parts[-1], trash_fd, source_fd)
            except OSError:
                pass  # Keep the file in the private holding directory; never delete a mismatch.
        for descriptor in reversed(descriptors):
            os.close(descriptor)


def remove(body):
    with LOCK:
        if JOB.get("state") in ACTIVE or REMOVAL.get("state") in REMOVAL_ACTIVE:
            raise Problem("Wait for the current Library operation to finish, then try again.", 409)
        if body.get("retry") is True:
            if REMOVAL.get("state") != "index_failed":
                raise Problem("There is no Library refresh to retry.", 409)
        else:
            if body.get("confirmed") is not True:
                raise Problem("Confirm the book deletion first.")
            ident = body.get("id", "")
            if not isinstance(ident, str) or not re.fullmatch(r"[a-f0-9]{64}", ident):
                raise Problem("Invalid book identifier.")
            book = next((item for item in archives() if item["id"] == ident), None)
            if not book:
                raise Problem("This file changed or was already deleted. Refresh the Library and try again.", 409)
            delete_archive(book)
            REMOVAL.clear()
            REMOVAL.update(book)
            if JOB.get("filename") == book["file"] and JOB.get("state") in {"ready", "index_failed"}:
                JOB.clear()
                atomic_json(STATE / "job.json", JOB)
        removal_update(state="indexing", error="")
        threading.Thread(target=removal_worker, daemon=True).start()
    return {"ok": True, "removal": dict(REMOVAL)}


def worker():
    published = False
    try:
        with LOCK:
            job = dict(JOB)
        part, dest = paths(job)
        if dest.exists():
            published = True
            reindex()
            update(state="ready", error="")
            return
        update(state="preparing", error="")
        if not official(job.get("meta4", "")) or not job["meta4"].endswith(".zim.meta4"):
            raise Problem("Please search for this book again.")
        metal = xml_url(job["meta4"], 8 * 1024 * 1024)
        entry = metal.find("m:file", METAL)
        if entry is None or entry.get("name") != job["filename"]:
            raise Problem("The download metadata does not match this book.")
        size = int(entry.findtext("m:size", "0", METAL))
        checksum = next((e.text or "" for e in entry.findall("m:hash", METAL)
                         if e.get("type") == "sha-256"), "").strip().lower()
        if size <= 0 or not re.fullmatch(r"[a-f0-9]{64}", checksum):
            raise Problem("This book has no valid size or checksum and cannot be downloaded safely.")
        if job.get("sha256") and job["sha256"] != checksum:
            part.unlink(missing_ok=True)
        offset = part.stat().st_size if part.exists() else 0
        if offset > size:
            part.unlink()
            offset = 0
        if shutil.disk_usage(ROOT).free < max(0, size - offset) + 200 * 1024 * 1024:
            raise Problem("Not enough free space. Bothy keeps at least 200 MB available.")
        update(size=size, sha256=checksum, downloaded=offset)
        cancelled()
        if offset < size:
            headers = {"Range": f"bytes={offset}-"} if offset else {}
            with open_url(job["meta4"][:-6], headers) as response:
                if offset and response.status == 200:
                    offset = 0
                elif offset and not re.match(rf"bytes {offset}-\d+/{size}$", response.headers.get("Content-Range", "")):
                    raise Problem("The server did not resume correctly. Please try again.")
                elif not offset and response.status != 200:
                    raise Problem("Unexpected response from the download server.")
                flags = os.O_CREAT | os.O_WRONLY | os.O_NOFOLLOW | (os.O_APPEND if offset else os.O_TRUNC)
                with os.fdopen(os.open(part, flags, 0o600), "ab" if offset else "wb") as stream:
                    count, last = offset, 0
                    update(state="downloading", downloaded=count)
                    while True:
                        cancelled()
                        chunk = response.read(1024 * 1024)
                        if not chunk:
                            break
                        if count + len(chunk) > size:
                            raise Problem("The download exceeded the expected size.")
                        if shutil.disk_usage(ROOT).free < len(chunk) + 100 * 1024 * 1024:
                            raise Problem("The storage is nearly full. Free some space and resume.")
                        stream.write(chunk)
                        count += len(chunk)
                        if time.monotonic() - last > 1:
                            update(downloaded=count)
                            last = time.monotonic()
                    stream.flush()
                    os.fsync(stream.fileno())
            if count != size:
                raise Problem("The connection ended before the book was complete. Resume to continue.")
        update(state="verifying", downloaded=size)
        digest = hashlib.sha256()
        with part.open("rb") as stream:
            if stream.read(4) != b"ZIM\x04":
                part.unlink()
                raise Problem("The downloaded file is not a ZIM book. Please try again.")
            stream.seek(0)
            while True:
                cancelled()
                chunk = stream.read(1024 * 1024)
                if not chunk:
                    break
                digest.update(chunk)
        if digest.hexdigest() != checksum:
            part.unlink()
            raise Problem("The download failed its integrity check. Please download it again.")
        cancelled()
        if dest.exists():
            raise Problem("A file with this name already exists. It has been kept unchanged.")
        os.chmod(part, 0o644)
        publish(part, dest)
        published = True
        reindex()
        update(state="ready", error="")
    except Exception as exc:
        if published:
            state = "index_failed"
        elif STOP.is_set():
            state = "paused"
        else:
            state = "failed"
        # Preserve the partial file on interruption; never expose it to Kiwix.
        try:
            part, _ = paths(JOB)
            count = part.stat().st_size if part.exists() else JOB.get("downloaded", 0)
            update(state=state, error=str(exc)[:300], downloaded=count)
        except Exception:
            update(state=state, error="Download interrupted. Please try again.")


def start(body, resume=False):
    with LOCK:
        if JOB.get("state") in ACTIVE or REMOVAL.get("state") in REMOVAL_ACTIVE:
            raise Problem("Another book is being downloaded. Pause it first.", 409)
        if resume:
            if not JOB or JOB.get("state") not in {"paused", "failed", "index_failed"}:
                raise Problem("There is no download to resume.", 409)
        else:
            item = CHOICES.get(str(body.get("id", "")))
            if not item or item[0] < time.time():
                raise Problem("This catalogue result expired. Search for the book again.", 409)
            candidate = item[1]
            part, dest = paths(candidate)
            if dest.exists() or candidate["filename"] in inventory()["files"]:
                raise Problem("This edition is already in your Library.", 409)
            # A different paused book must be explicitly discarded before replacing it.
            if JOB.get("state") in {"paused", "failed"} and JOB.get("filename") != candidate["filename"]:
                raise Problem("Discard the paused download before starting another book.", 409)
            JOB.clear()
            JOB.update(candidate, downloaded=part.stat().st_size if part.exists() else 0)
        STOP.clear()
        update(state="preparing", error="")
        threading.Thread(target=worker, daemon=True).start()
    return {"ok": True}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def reply(self, code, data):
        raw = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        try:
            self.wfile.write(raw)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_GET(self):
        try:
            url = urllib.parse.urlsplit(self.path)
            if url.path == "/api/catalogue":
                result = catalogue(urllib.parse.parse_qs(url.query))
            elif url.path == "/api/downloads":
                result = inventory()
            else:
                raise Problem("Not found.", 404)
            self.reply(200, result)
        except Problem as exc:
            self.reply(exc.code, {"ok": False, "error": str(exc)})
        except Exception:
            self.reply(502, {"ok": False, "error": "Kiwix catalogue is unavailable. Check the internet connection and try again."})

    def do_POST(self):
        try:
            if not TOKEN or not hmac.compare_digest(self.headers.get("X-Bothy-Gateway", ""), TOKEN):
                raise Problem("Administrator session required.", 403)
            length = int(self.headers.get("Content-Length", "0"))
            if length < 0 or length > 1024:
                raise Problem("Request too large.", 413)
            body = json.loads(self.rfile.read(length) or b"{}")
            if not isinstance(body, dict):
                raise Problem("Expected an object.")
            if self.path == "/api/download":
                result = start(body)
            elif self.path == "/api/resume":
                result = start(body, resume=True)
            elif self.path == "/api/remove":
                result = remove(body)
            elif self.path == "/api/pause":
                with LOCK:
                    if JOB.get("state") not in {"preparing", "downloading", "verifying", "pausing"}:
                        raise Problem("This download cannot be paused right now.", 409)
                    STOP.set()
                    update(state="pausing")
                result = {"ok": True}
            elif self.path == "/api/discard":
                with LOCK:
                    if JOB.get("state") in ACTIVE:
                        raise Problem("Pause the download before discarding it.", 409)
                    if JOB:
                        part, _ = paths(JOB)
                        part.unlink(missing_ok=True)
                    JOB.clear()
                    atomic_json(STATE / "job.json", JOB)
                result = {"ok": True}
            else:
                raise Problem("Not found.", 404)
            self.reply(200, result)
        except Problem as exc:
            self.reply(exc.code, {"ok": False, "error": str(exc)})
        except (ValueError, TypeError):
            self.reply(400, {"ok": False, "error": "Invalid request."})
        except OSError:
            self.reply(500, {"ok": False, "error": "The download folder is unavailable or not writable."})


def load_state():
    ROOT.mkdir(parents=True, exist_ok=True)
    STATE.mkdir(parents=True, exist_ok=True)
    try:
        saved = json.loads((STATE / "job.json").read_text())
        if isinstance(saved, dict) and NAME.fullmatch(saved.get("filename", "")):
            JOB.update(saved)
            if JOB.get("state") in ACTIVE:
                update(state="paused", error="Bothy restarted. Resume to continue.")
    except (OSError, ValueError, TypeError):
        pass
    try:
        saved = json.loads((STATE / "removal.json").read_text())
        if isinstance(saved, dict) and re.fullmatch(r"[a-f0-9]{64}", saved.get("id", "")):
            REMOVAL.update(saved)
            if REMOVAL.get("state") in REMOVAL_ACTIVE:
                removal_update(state="index_failed", error="Bothy restarted. Refresh the Library to finish the removal.")
    except (OSError, ValueError, TypeError):
        pass


def main():
    load_state()
    server = ThreadingHTTPServer(("127.0.0.1", 8108), Handler)
    server.daemon_threads = True
    server.serve_forever()


if __name__ == "__main__":
    main()
