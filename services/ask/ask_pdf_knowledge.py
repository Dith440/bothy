#!/usr/bin/env python3
"""Low-memory local PDF knowledge index and search helpers for Cyberdeck Ask AI."""
from __future__ import annotations

import hashlib
import json
import os
import re
import sqlite3
import subprocess
import tempfile
import time
import unicodedata
import urllib.parse
from pathlib import Path
from typing import Any, Iterable
import sys

sys.path.insert(0, "/usr/local/lib/cyberdeck")
import cyberdeck_conf  # noqa: E402  (deck settings: content folder, desktop user)

CONFIG_PATH = Path(os.environ.get("CYBERDECK_PDF_INDEX_CONFIG", "/etc/cyberdeck-pdf-index.json"))
STATE_DIR = Path(os.environ.get("CYBERDECK_PDF_INDEX_STATE", "/var/lib/cyberdeck-pdf-index"))
DB_PATH = STATE_DIR / "index.sqlite3"
STATUS_PATH = STATE_DIR / "status.json"
LOCK_PATH = Path("/run/cyberdeck-pdf-index.lock")
SCHEMA_VERSION = 1
WORD_RE = re.compile(r"[0-9A-Za-zÀ-ÖØ-öø-ÿÄÖÜäöüß]+")
RANGE_RE = re.compile(r"bytes=(\d*)-(\d*)$")

STOPWORDS = {
    "de": {
        "aber", "als", "am", "an", "auch", "auf", "aus", "bei", "bin", "bis", "das", "dem", "den", "der", "des", "die", "ein", "eine", "einen", "einer", "eines", "er", "es", "etwas", "fur", "fuer", "für", "hat", "ich", "im", "in", "ist", "kann", "man", "mit", "nach", "oder", "sich", "sind", "so", "tun", "und", "vom", "von", "vor", "warum", "was", "welche", "welcher", "welches", "wenn", "wer", "wie", "wird", "wo", "zu", "zum", "zur"
    },
    "en": {
        "a", "an", "and", "are", "as", "at", "be", "can", "do", "does", "for", "from", "how", "i", "in", "is", "it", "of", "on", "or", "should", "the", "to", "what", "when", "where", "which", "who", "why", "with", "you"
    },
}

ALIASES = {
    "de": {
        "wasser": {"wasser", "trinkwasser", "wasseraufbereitung", "wasserdesinfektion", "aufbereitung", "water", "drinking", "potable", "purify", "purification", "disinfect", "disinfection", "boil", "boiling", "filter", "filtering"},
        "trinkbar": {"trinkbar", "trinkwasser", "wasseraufbereitung", "desinfektion", "abkochen", "filtern", "water", "drinking", "potable", "purify", "purification", "disinfect", "disinfection", "boil", "boiling", "filter", "filtering"},
        "feuer": {"feuer", "zuender", "zunder", "entzuenden", "brand"},
        "verbrennung": {"verbrennung", "verbruehung", "brandverletzung"},
        "wunde": {"wunde", "verletzung", "blutung", "wundversorgung"},
        "nahrung": {"nahrung", "lebensmittel", "essen", "konservierung"},
        "orientierung": {"orientierung", "navigation", "kompass", "karte", "peilung"},
    },
    "en": {
        "water": {"water", "drinking", "potable", "purification", "disinfection", "boiling", "filtering", "wasser", "trinkwasser", "wasseraufbereitung", "wasserdesinfektion", "abkochen", "filtern"},
        "purify": {"purify", "purification", "disinfect", "boil", "filter", "potable", "wasser", "trinkwasser", "wasseraufbereitung", "desinfektion", "abkochen", "filtern"},
        "fire": {"fire", "tinder", "ignition", "kindling", "feuer", "zuender", "zunder", "entzuenden"},
        "burn": {"burn", "scald", "burns", "verbrennung", "verbruehung", "brandverletzung"},
        "wound": {"wound", "injury", "bleeding", "firstaid"},
        "food": {"food", "nutrition", "preservation", "storage"},
        "navigation": {"navigation", "compass", "map", "bearing", "orientation"},
    },
}


def _fold(value: str) -> str:
    value = unicodedata.normalize("NFKD", str(value or ""))
    value = "".join(ch for ch in value if not unicodedata.combining(ch))
    return value.casefold()


def _tokens(value: str) -> list[str]:
    return [_fold(item) for item in WORD_RE.findall(value or "") if item]


def _safe_int(value: Any, default: int, minimum: int, maximum: int) -> int:
    try:
        parsed = int(value)
    except Exception:
        return default
    return max(minimum, min(parsed, maximum))


def load_config() -> dict[str, Any]:
    default = {
        "roots": [cyberdeck_conf.CONTENT, cyberdeck_conf.home("Documents"), "/var/www/html/medical/docs", "/var/www/html/knowledge/sources"],
        "exclude_prefixes": [cyberdeck_conf.content("backups"), cyberdeck_conf.content("kiwix"), cyberdeck_conf.content("maps"), cyberdeck_conf.content("media"), cyberdeck_conf.content("cyberdeck-transfer"), cyberdeck_conf.content("cyberdeck-imports"), cyberdeck_conf.content("knowledge/media"), cyberdeck_conf.content("vault"), "/var/lib/cyberdeck-vault"],
        "exclude_names": [".Trash-1000", ".Trashes", "lost+found", "node_modules", "__pycache__"],
        "max_file_bytes": 1024 * 1024 * 1024,
        "chunk_chars": 1600,
        "chunk_overlap": 240,
        "extract_timeout_seconds": 900,
    }
    try:
        raw = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            default.update(raw)
    except FileNotFoundError:
        pass
    roots = []
    for item in default.get("roots", []):
        path = os.path.realpath(os.path.expanduser(str(item)))
        if path not in roots:
            roots.append(path)
    excludes = []
    for item in default.get("exclude_prefixes", []):
        path = os.path.realpath(os.path.expanduser(str(item)))
        if path not in excludes:
            excludes.append(path)
    default["roots"] = roots
    default["exclude_prefixes"] = excludes
    default["exclude_names"] = sorted({str(item) for item in default.get("exclude_names", []) if str(item)})
    default["max_file_bytes"] = _safe_int(default.get("max_file_bytes"), 1024 * 1024 * 1024, 1024, 4 * 1024 * 1024 * 1024)
    default["chunk_chars"] = _safe_int(default.get("chunk_chars"), 1600, 600, 5000)
    default["chunk_overlap"] = _safe_int(default.get("chunk_overlap"), 240, 0, 1000)
    if default["chunk_overlap"] >= default["chunk_chars"]:
        default["chunk_overlap"] = default["chunk_chars"] // 6
    default["extract_timeout_seconds"] = _safe_int(default.get("extract_timeout_seconds"), 900, 30, 3600)
    return default


def _inside(path: str, prefix: str) -> bool:
    try:
        return os.path.commonpath([path, prefix]) == prefix
    except ValueError:
        return False


def path_allowed(path: str, config: dict[str, Any] | None = None) -> bool:
    config = config or load_config()
    real = os.path.realpath(path)
    if not any(_inside(real, root) for root in config["roots"]):
        return False
    if any(_inside(real, prefix) for prefix in config["exclude_prefixes"]):
        return False
    parts = Path(real).parts
    if any(part in config["exclude_names"] for part in parts):
        return False
    return real.lower().endswith(".pdf")


def _connect(read_only: bool = False) -> sqlite3.Connection:
    if read_only:
        connection = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True, timeout=2.0)
    else:
        STATE_DIR.mkdir(parents=True, exist_ok=True)
        connection = sqlite3.connect(DB_PATH, timeout=20.0)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA busy_timeout=2000")
    if not read_only:
        connection.execute("PRAGMA journal_mode=WAL")
        connection.execute("PRAGMA synchronous=NORMAL")
    return connection


def initialize_schema(connection: sqlite3.Connection) -> None:
    connection.executescript(
        """
        CREATE TABLE IF NOT EXISTS meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS documents (
          doc_id TEXT PRIMARY KEY,
          path TEXT NOT NULL UNIQUE,
          title TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          mtime_ns INTEGER NOT NULL,
          page_count INTEGER NOT NULL DEFAULT 0,
          chunk_count INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL,
          error TEXT NOT NULL DEFAULT '',
          indexed_at INTEGER NOT NULL
        );
        CREATE VIRTUAL TABLE IF NOT EXISTS chunks USING fts5(
          doc_id UNINDEXED,
          page UNINDEXED,
          chunk_no UNINDEXED,
          title,
          path UNINDEXED,
          body,
          tokenize='unicode61 remove_diacritics 2'
        );
        CREATE INDEX IF NOT EXISTS documents_path_idx ON documents(path);
        """
    )
    connection.execute("INSERT OR REPLACE INTO meta(key,value) VALUES('schema_version',?)", (str(SCHEMA_VERSION),))
    connection.commit()


def _write_status(payload: dict[str, Any]) -> None:
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    temp = STATUS_PATH.with_suffix(".tmp")
    payload = {"version": 1, "updated_at": int(time.time()), **payload}
    temp.write_text(json.dumps(payload, ensure_ascii=False, sort_keys=True, indent=2) + "\n", encoding="utf-8")
    os.chmod(temp, 0o640)
    os.replace(temp, STATUS_PATH)


def status() -> dict[str, Any]:
    result = {
        "ready": False,
        "building": False,
        "state": "not_built",
        "documents": 0,
        "chunks": 0,
        "no_text": 0,
        "errors": 0,
        "indexed_at": 0,
        "database_bytes": 0,
    }
    try:
        raw = json.loads(STATUS_PATH.read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            result.update(raw)
    except Exception:
        pass
    if DB_PATH.exists():
        try:
            result["database_bytes"] = DB_PATH.stat().st_size
            with _connect(read_only=True) as connection:
                row = connection.execute(
                    "SELECT COUNT(*) AS documents, COALESCE(SUM(chunk_count),0) AS chunks, "
                    "SUM(CASE WHEN status='no_text' THEN 1 ELSE 0 END) AS no_text, "
                    "SUM(CASE WHEN status='error' THEN 1 ELSE 0 END) AS errors, "
                    "COALESCE(MAX(indexed_at),0) AS indexed_at FROM documents"
                ).fetchone()
                if row:
                    result.update({key: int(row[key] or 0) for key in ("documents", "chunks", "no_text", "errors", "indexed_at")})
                    result["ready"] = result["chunks"] > 0
        except Exception as exc:
            result["error"] = str(exc)
    return result


def discover_pdfs(config: dict[str, Any]) -> list[str]:
    found: dict[str, None] = {}
    exclude_names = set(config["exclude_names"])
    max_bytes = int(config["max_file_bytes"])
    for root in config["roots"]:
        if not os.path.isdir(root):
            continue
        for current, dirs, files in os.walk(root, topdown=True, followlinks=False):
            current_real = os.path.realpath(current)
            kept = []
            for directory in dirs:
                candidate = os.path.realpath(os.path.join(current, directory))
                if directory in exclude_names:
                    continue
                if any(_inside(candidate, prefix) for prefix in config["exclude_prefixes"]):
                    continue
                kept.append(directory)
            dirs[:] = kept
            if any(_inside(current_real, prefix) for prefix in config["exclude_prefixes"]):
                dirs[:] = []
                continue
            for filename in files:
                if not filename.lower().endswith(".pdf"):
                    continue
                candidate = os.path.realpath(os.path.join(current, filename))
                if not path_allowed(candidate, config):
                    continue
                try:
                    st = os.stat(candidate)
                except OSError:
                    continue
                if not os.path.isfile(candidate) or st.st_size <= 0 or st.st_size > max_bytes:
                    continue
                found[candidate] = None
    return sorted(found)


def _doc_id(path: str) -> str:
    return hashlib.sha256(path.encode("utf-8", "surrogateescape")).hexdigest()[:24]


def _title(path: str) -> str:
    name = Path(path).stem.replace("_", " ").replace("-", " ")
    name = re.sub(r"\s+", " ", name).strip()
    return name or Path(path).name


def _normalize_page(value: str) -> str:
    value = value.replace("\x00", " ").replace("\r", "\n")
    lines = []
    blank = False
    for raw in value.split("\n"):
        line = re.sub(r"[\t ]+", " ", raw).strip()
        if line:
            lines.append(line)
            blank = False
        elif lines and not blank:
            lines.append("")
            blank = True
    return "\n".join(lines).strip()


def _chunks(text: str, maximum: int, overlap: int) -> Iterable[str]:
    text = text.strip()
    if not text:
        return
    start = 0
    length = len(text)
    while start < length:
        end = min(length, start + maximum)
        if end < length:
            split = max(text.rfind("\n\n", start + maximum // 2, end), text.rfind(". ", start + maximum // 2, end))
            if split > start:
                end = split + (2 if text[split:split + 2] == ". " else 0)
        piece = text[start:end].strip()
        if len(piece) >= 40:
            yield piece
        if end >= length:
            break
        start = max(start + 1, end - overlap)


def _extract(path: str, timeout_seconds: int) -> list[str]:
    with tempfile.TemporaryDirectory(prefix="cyberdeck-pdf-") as temp_dir:
        output = os.path.join(temp_dir, "text.txt")
        completed = subprocess.run(
            ["/usr/bin/pdftotext", "-enc", "UTF-8", "-layout", path, output],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            timeout=timeout_seconds,
            check=False,
            text=True,
        )
        if completed.returncode != 0:
            error = (completed.stderr or "pdftotext failed").strip().replace("\n", " ")[:500]
            raise RuntimeError(error)
        try:
            raw = Path(output).read_text(encoding="utf-8", errors="replace")
        except FileNotFoundError:
            return []
    pages = [_normalize_page(item) for item in raw.split("\f")]
    while pages and not pages[-1]:
        pages.pop()
    return pages


def refresh_index(quiet: bool = False, rebuild: bool = False) -> dict[str, Any]:
    import fcntl

    if not os.path.exists("/usr/bin/pdftotext"):
        raise RuntimeError("pdftotext is missing; install the Debian package poppler-utils")
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    lock_file = open(LOCK_PATH, "a+", encoding="utf-8")
    try:
        fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError as exc:
        lock_file.close()
        raise RuntimeError("a PDF index refresh is already running") from exc
    started = int(time.time())
    config = load_config()
    if rebuild and DB_PATH.exists():
        backup = DB_PATH.with_name(f"index.sqlite3.before-rebuild-{started}")
        os.replace(DB_PATH, backup)
        for suffix in ("-wal", "-shm"):
            try:
                os.remove(str(DB_PATH) + suffix)
            except FileNotFoundError:
                pass
    _write_status({"state": "indexing", "building": True, "ready": DB_PATH.exists(), "started_at": started})
    discovered = discover_pdfs(config)
    counters = {"discovered": len(discovered), "indexed": 0, "unchanged": 0, "no_text": 0, "errors": 0, "removed": 0, "chunks": 0}
    with _connect(read_only=False) as connection:
        initialize_schema(connection)
        existing = {row["path"]: row for row in connection.execute("SELECT * FROM documents")}
        seen = set()
        for number, path in enumerate(discovered, 1):
            seen.add(path)
            st = os.stat(path)
            previous = existing.get(path)
            if previous and int(previous["size_bytes"]) == st.st_size and int(previous["mtime_ns"]) == st.st_mtime_ns and previous["status"] in ("indexed", "no_text"):
                counters["unchanged"] += 1
                counters["chunks"] += int(previous["chunk_count"] or 0)
                continue
            doc_id = _doc_id(path)
            title = _title(path)
            status_name = "indexed"
            error = ""
            page_count = 0
            chunk_rows: list[tuple[Any, ...]] = []
            try:
                pages = _extract(path, int(config["extract_timeout_seconds"]))
                page_count = len(pages)
                for page_number, page_text in enumerate(pages, 1):
                    for chunk_number, body in enumerate(_chunks(page_text, int(config["chunk_chars"]), int(config["chunk_overlap"])), 1):
                        chunk_rows.append((doc_id, page_number, chunk_number, title, path, body))
                if not chunk_rows:
                    status_name = "no_text"
                    counters["no_text"] += 1
                else:
                    counters["indexed"] += 1
            except Exception as exc:
                status_name = "error"
                error = str(exc)[:500]
                counters["errors"] += 1
            connection.execute("DELETE FROM chunks WHERE doc_id=?", (doc_id,))
            if chunk_rows:
                connection.executemany("INSERT INTO chunks(doc_id,page,chunk_no,title,path,body) VALUES(?,?,?,?,?,?)", chunk_rows)
            connection.execute(
                "INSERT OR REPLACE INTO documents(doc_id,path,title,size_bytes,mtime_ns,page_count,chunk_count,status,error,indexed_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
                (doc_id, path, title, st.st_size, st.st_mtime_ns, page_count, len(chunk_rows), status_name, error, int(time.time())),
            )
            connection.commit()
            counters["chunks"] += len(chunk_rows)
            if not quiet:
                print(f"[{number}/{len(discovered)}] {status_name:8s} {path}")
        stale = [row for path, row in existing.items() if path not in seen]
        for row in stale:
            connection.execute("DELETE FROM chunks WHERE doc_id=?", (row["doc_id"],))
            connection.execute("DELETE FROM documents WHERE doc_id=?", (row["doc_id"],))
            counters["removed"] += 1
        connection.commit()
        connection.execute("INSERT OR REPLACE INTO meta(key,value) VALUES('last_refresh',?)", (str(int(time.time())),))
        connection.commit()
        connection.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    os.chmod(DB_PATH, 0o640)
    for suffix in ("-wal", "-shm"):
        file_path = Path(str(DB_PATH) + suffix)
        if file_path.exists():
            os.chmod(file_path, 0o640)
    finished = int(time.time())
    final = status()
    final.update(counters)
    final.update({"state": "ready" if final.get("chunks", 0) else "empty", "building": False, "started_at": started, "finished_at": finished, "duration_seconds": finished - started, "ready": final.get("chunks", 0) > 0})
    _write_status(final)
    fcntl.flock(lock_file.fileno(), fcntl.LOCK_UN)
    lock_file.close()
    return final


def _query_terms(question: str, lang: str) -> tuple[list[str], list[set[str]]]:
    language = "de" if lang == "de" else "en"
    stop = STOPWORDS[language]
    base = []
    for token in _tokens(question):
        if len(token) < 3 or token in stop or token in base:
            continue
        base.append(token)
    groups: list[set[str]] = []
    alias_map = ALIASES[language]
    for token in base[:10]:
        group = {token}
        if token in alias_map:
            group.update(alias_map[token])
        else:
            for canonical, values in alias_map.items():
                if token in values:
                    group.add(canonical)
                    group.update(values)
        groups.append({_fold(item) for item in group if len(_fold(item)) >= 3})
    expanded = []
    for group in groups:
        for item in sorted(group, key=lambda value: (len(value), value)):
            if item not in expanded:
                expanded.append(item)
            if len(expanded) >= 20:
                break
        if len(expanded) >= 20:
            break
    return expanded, groups


def search(question: str, lang: str = "en", max_results: int = 3, max_chars: int = 2400) -> list[dict[str, Any]]:
    if not DB_PATH.exists():
        return []
    terms, groups = _query_terms(question, lang)
    if not terms:
        return []
    match = " OR ".join(f'"{item}"*' for item in terms)
    rows: list[sqlite3.Row]
    try:
        with _connect(read_only=True) as connection:
            rows = connection.execute(
                "SELECT doc_id,page,chunk_no,title,path,body,bm25(chunks,0.0,0.0,0.0,6.0,0.0,10.0) AS rank "
                "FROM chunks WHERE chunks MATCH ? ORDER BY rank LIMIT 60",
                (match,),
            ).fetchall()
    except Exception:
        return []
    scored = []
    for row in rows:
        title_tokens = set(_tokens(row["title"]))
        body_tokens = _tokens(row["body"])
        body_set = set(body_tokens)
        matches = [bool(group & (title_tokens | body_set)) for group in groups]
        if not matches or not any(matches):
            continue
        coverage = sum(matches) / len(matches)
        if len(matches) >= 3 and coverage < 0.5:
            continue
        title_hits = sum(len(group & title_tokens) for group in groups)
        body_hits = sum(min(4, sum(1 for token in body_tokens if token in group)) for group in groups)
        distinct_hits = (title_tokens | body_set) & set(terms)
        if title_hits == 0 and len(distinct_hits) < 2:
            continue
        score = (coverage * 40.0) + (title_hits * 10.0) + (body_hits * 1.5) + (len(distinct_hits) * 2.0) - float(row["rank"] or 0.0)
        scored.append((score, row))
    scored.sort(key=lambda item: item[0], reverse=True)
    selected = []
    per_doc: dict[str, int] = {}
    used_chars = 0
    for score, row in scored:
        doc_id = str(row["doc_id"])
        if per_doc.get(doc_id, 0) >= 2:
            continue
        body = str(row["body"]).strip()
        remaining = max_chars - used_chars
        if remaining < 180:
            break
        body = body[: min(remaining, 1400)]
        page = int(row["page"] or 1)
        title = str(row["title"] or Path(row["path"]).name)
        source = {
            "kind": "pdf",
            "doc_id": doc_id,
            "title": title,
            "section": f"PDF - page {page} - {Path(row['path']).name}",
            "page": page,
            "path": str(row["path"]),
            "text": body,
            "score": round(score, 3),
            "open_url": "/viewer/?" + urllib.parse.urlencode({
                "src": f"/ask/pdf/{doc_id}.pdf",
                "title": title,
                "section": "ask",
                "back": "/ask/",
                "page": str(page),
            }),
        }
        selected.append(source)
        per_doc[doc_id] = per_doc.get(doc_id, 0) + 1
        used_chars += len(body)
        if len(selected) >= max(1, min(int(max_results), 8)):
            break
    return selected


def document_for_id(doc_id: str) -> dict[str, Any] | None:
    if not re.fullmatch(r"[0-9a-f]{24}", str(doc_id or "")) or not DB_PATH.exists():
        return None
    try:
        with _connect(read_only=True) as connection:
            row = connection.execute("SELECT doc_id,path,title,size_bytes,mtime_ns,status FROM documents WHERE doc_id=?", (doc_id,)).fetchone()
    except Exception:
        return None
    if not row or row["status"] not in ("indexed", "no_text"):
        return None
    path = str(row["path"])
    if not path_allowed(path) or not os.path.isfile(path):
        return None
    try:
        st = os.stat(path)
    except OSError:
        return None
    if st.st_size != int(row["size_bytes"]):
        return None
    return {key: row[key] for key in row.keys()}


def serve_pdf(handler: Any, doc_id: str) -> bool:
    document = document_for_id(doc_id)
    if not document:
        return False
    path = document["path"]
    size = os.path.getsize(path)
    start = 0
    end = size - 1
    code = 200
    range_header = handler.headers.get("Range", "").strip()
    if range_header:
        match = RANGE_RE.fullmatch(range_header)
        if not match:
            handler.send_response(416)
            handler.send_header("Content-Range", f"bytes */{size}")
            handler.end_headers()
            return True
        left, right = match.groups()
        if left:
            start = int(left)
            end = min(size - 1, int(right)) if right else size - 1
        elif right:
            suffix = min(size, int(right))
            start = size - suffix
            end = size - 1
        if start < 0 or start >= size or end < start:
            handler.send_response(416)
            handler.send_header("Content-Range", f"bytes */{size}")
            handler.end_headers()
            return True
        code = 206
    length = end - start + 1
    handler.send_response(code)
    handler.send_header("Content-Type", "application/pdf")
    handler.send_header("Content-Length", str(length))
    handler.send_header("Accept-Ranges", "bytes")
    handler.send_header("Cache-Control", "private, max-age=300")
    handler.send_header("X-Content-Type-Options", "nosniff")
    if code == 206:
        handler.send_header("Content-Range", f"bytes {start}-{end}/{size}")
    handler.end_headers()
    if handler.command == "HEAD":
        return True
    with open(path, "rb") as source:
        source.seek(start)
        remaining = length
        while remaining > 0:
            block = source.read(min(1024 * 1024, remaining))
            if not block:
                break
            handler.wfile.write(block)
            remaining -= len(block)
    return True
