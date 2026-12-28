#!/usr/bin/env python3
"""Bothy Notes: keeps the notes and the map's waypoints on the Bothy, one set for every device (BOTHY_SHARED_ITEMS_V1).

The pages (web/assets/bothy-core/shared-items-v1.js, used by Notes and Maps) reach it only through the Settings gateway,
so the Bothy's own screen gets in straight away and another device after the Settings PIN. One call does it all:

    POST /api/sync  {"kind": "note" | "place", "epoch", "since", "writer", "label", "changes": [...]}
        a change: {"n", "id", "base", "state": "live" | "trash" | "gone", "record", "at"}
    ->  {"ok", "epoch", "cursor", "more", "full", "items": [...], "results": [...]}

Every saved version gets a new number ("rev"). A change says which version it was made from ("base"). When somebody
else saved in between, nothing is overwritten: a changed text is kept as a second note ("label" goes behind its title),
a change wins over deleting, and deleting something that was changed since does nothing. Sending the same change twice,
because the answer got lost, does nothing either ("n" is the change's own number, "writer" one page that is open in a
browser).

Everything is in /var/lib/bothy-notes/notes.db, which only this service reads; "Everything" backups take the folder.
Deleted items stay in the trash for 30 days. What is deleted for good is overwritten in the file.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import math
import os
import re
import secrets
import sqlite3
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import urlsplit

HOST = "127.0.0.1"
PORT = int(os.environ.get("BOTHY_NOTES_PORT", "8111"))
TOKEN = os.environ.get("BOTHY_GATEWAY_TOKEN", "")
STATE_DIR = os.environ.get("STATE_DIRECTORY", "").split(os.pathsep)[0] or "/var/lib/bothy-notes"

KINDS = ("note", "place")
STATES = ("live", "trash", "gone")
MAX_LIVE = 2000    # per kind
MAX_TRASH = 500    # per kind; the oldest go first
TRASH_DAYS = 30
MAX_CHANGES = 200  # in one call
REMEMBER = 5000    # the last changes, to know one that is sent twice
MAX_BODY = 512 * 1024
MAX_ANSWER = 1024 * 1024  # roughly, then the page asks for the rest (the gateway passes on at most 2 MB)
WRITER_RE = re.compile(r"[A-Za-z0-9-]{1,80}")
DATE_RE = re.compile(r"\d{4}-\d{2}-\d{2}T[0-9:.]{5,15}(Z|[+-]\d{2}:\d{2})")
TEXT = {"note": ("title", "body", "tags", "location"), "place": ("name", "note", "lon", "lat")}


class Refused(Exception):
    """A change that can't be saved: 'invalid' or 'limit'."""


def text(value: Any, size: int) -> str:
    value = value if isinstance(value, str) else "" if value is None else str(value)
    # Half of an emoji, cut off by a length limit in the browser, can't be written as UTF-8.
    return value.replace("\0", "")[:size].encode("utf-8", "replace").decode("utf-8")


def ident_ok(value: Any) -> bool:
    """Ids can come from an imported file, so nearly any short text will do."""
    return isinstance(value, str) and 0 < len(value) <= 120 and value == text(value, 120) and value.isprintable()


def date(value: Any) -> str:
    return value if isinstance(value, str) and DATE_RE.fullmatch(value) else ""


def clean(kind: str, value: Any) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise Refused("invalid")
    if kind == "note":
        return {"title": text(value.get("title"), 120), "body": text(value.get("body"), 20000),
                "tags": text(value.get("tags"), 160), "location": text(value.get("location"), 180),
                "pinned": bool(value.get("pinned")), "created": date(value.get("created")),
                "updated": date(value.get("updated"))}
    lon, lat = value.get("lon"), value.get("lat")
    for number, most in ((lon, 180), (lat, 90)):
        if isinstance(number, bool) or not isinstance(number, (int, float)) or not math.isfinite(number) or abs(number) > most:
            raise Refused("invalid")
    return {"name": text(value.get("name"), 100), "note": text(value.get("note"), 500), "lon": lon, "lat": lat,
            "created": date(value.get("created"))}


def same_text(kind: str, one: dict[str, Any], other: dict[str, Any]) -> bool:
    return all(one.get(field) == other.get(field) for field in TEXT[kind])


class Store:
    def __init__(self, folder: str = STATE_DIR) -> None:
        self.folder = folder
        self.path = os.path.join(folder, "notes.db")
        # New with every start: after a restore the numbers below may go back, so the pages load everything again.
        self.epoch = secrets.token_hex(8)
        self._lock = threading.Lock()
        self._db: sqlite3.Connection | None = None
        self._cleaned = 0.0

    # ---- the file
    def _connect(self) -> sqlite3.Connection:
        if not os.path.exists(self.path):
            os.close(os.open(self.path, os.O_CREAT | os.O_WRONLY, 0o600))
        db = sqlite3.connect(self.path, timeout=5, check_same_thread=False, isolation_level=None)
        try:
            db.execute("PRAGMA secure_delete = ON")
            db.execute("PRAGMA synchronous = FULL")  # a Bothy in the field can lose power at any moment
            db.execute("CREATE TABLE IF NOT EXISTS items (kind TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL, "
                       "state TEXT NOT NULL, at REAL NOT NULL, record TEXT NOT NULL, writer TEXT NOT NULL, "
                       "base INTEGER NOT NULL, PRIMARY KEY (kind, id))")
            db.execute("CREATE INDEX IF NOT EXISTS items_rev ON items (kind, rev)")
            db.execute("CREATE TABLE IF NOT EXISTS seen (seq INTEGER PRIMARY KEY, n TEXT NOT NULL UNIQUE)")
            if db.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                raise sqlite3.DatabaseError("the file is damaged")
        except sqlite3.Error:
            db.close()
            raise
        return db

    def _open(self) -> sqlite3.Connection:
        if self._db is None:
            try:
                self._db = self._connect()
            except sqlite3.OperationalError:  # locked, full or not allowed: the file itself may be fine
                raise
            except sqlite3.DatabaseError as exc:
                aside = os.path.join(self.folder, time.strftime("damaged-%Y%m%d-%H%M%S.db"))
                print(f"notes.db can't be read ({exc}); it is now {aside}, and a new one is started", flush=True)
                os.replace(self.path, aside)
                if os.path.exists(self.path + "-journal"):
                    os.replace(self.path + "-journal", aside + "-journal")
                self._db = self._connect()
        return self._db

    def _close(self) -> None:
        if self._db is not None:
            try:
                self._db.close()
            except sqlite3.Error:
                pass
            self._db = None

    def damaged(self) -> str:
        """The newest file that was put aside as damaged, '' when there is none."""
        try:
            return max((name for name in os.listdir(self.folder) if re.fullmatch(r"damaged-[0-9-]+\.db", name)), default="")
        except OSError:
            return ""

    # ---- reading
    @staticmethod
    def _item(row: tuple) -> dict[str, Any]:
        ident, rev, state, at, record = row
        return {"id": ident, "rev": rev, "state": state, "at": at, "record": json.loads(record) if record else None}

    def _get(self, db: sqlite3.Connection, kind: str, ident: str) -> dict[str, Any] | None:
        row = db.execute("SELECT id, rev, state, at, record, writer, base FROM items WHERE kind = ? AND id = ?",
                         (kind, ident)).fetchone()
        return {**self._item(row[:5]), "writer": row[5], "base": row[6]} if row else None

    # ---- writing
    def _put(self, db: sqlite3.Connection, kind: str, ident: str, state: str, at: float, record: dict[str, Any] | None,
             writer: str, base: int) -> dict[str, Any]:
        last = db.execute("SELECT COALESCE(MAX(rev), 0) FROM items").fetchone()[0]
        # The time in milliseconds, but always more than before: numbers given out before a restore don't come back.
        rev = max(last + 1, int(time.time() * 1000))
        db.execute("INSERT INTO items (kind, id, rev, state, at, record, writer, base) VALUES (?, ?, ?, ?, ?, ?, ?, ?) "
                   "ON CONFLICT (kind, id) DO UPDATE SET rev = excluded.rev, state = excluded.state, at = excluded.at, "
                   "record = excluded.record, writer = excluded.writer, base = excluded.base",
                   (kind, ident, rev, state, at, json.dumps(record, ensure_ascii=False) if record else "", writer, base))
        return {"id": ident, "rev": rev, "state": state, "at": at, "record": record}

    def _room(self, db: sqlite3.Connection, kind: str) -> None:
        if db.execute("SELECT COUNT(*) FROM items WHERE kind = ? AND state = 'live'", (kind,)).fetchone()[0] >= MAX_LIVE:
            raise Refused("limit")

    def _change(self, db: sqlite3.Connection, kind: str, change: Any, writer: str, label: str) -> dict[str, Any]:
        """Save one change: {'item': how it is now, 'copy': the second one that was made, or None}."""
        if not isinstance(change, dict) or not ident_ok(change.get("id")):
            raise Refused("invalid")
        ident, state, base = change["id"], change.get("state"), change.get("base")
        if state not in STATES or isinstance(base, bool) or not isinstance(base, int) or base < 0:
            raise Refused("invalid")
        record = None if state == "gone" else clean(kind, change.get("record"))
        at = change.get("at")
        at = float(at) if isinstance(at, (int, float)) and not isinstance(at, bool) and 0 < at < 4e9 else 0.0
        # The later of the two clocks: a Bothy without a clock battery can be behind, and must not empty the trash early.
        at = max(at, time.time()) if state != "live" else 0.0
        now = self._get(db, kind, ident)
        number = change.get("n")
        if not isinstance(number, str) or not WRITER_RE.fullmatch(number):
            raise Refused("invalid")
        if db.execute("SELECT 1 FROM seen WHERE n = ?", (number,)).fetchone():
            return {"item": now and {key: now[key] for key in ("id", "rev", "state", "at", "record")}, "copy": None}
        done = self._save(db, kind, now, {"id": ident, "state": state, "base": base, "record": record, "at": at}, writer, label)
        db.execute("INSERT INTO seen (n) VALUES (?)", (number,))
        db.execute("DELETE FROM seen WHERE seq <= (SELECT MAX(seq) FROM seen) - ?", (REMEMBER,))
        return done

    def _save(self, db: sqlite3.Connection, kind: str, now: dict[str, Any] | None, change: dict[str, Any], writer: str,
              label: str) -> dict[str, Any]:
        ident, state, base, record, at = (change[key] for key in ("id", "state", "base", "record", "at"))
        if now is None:
            if state == "gone":
                return {"item": None, "copy": None}
            if state == "live":
                self._room(db, kind)
            return {"item": self._put(db, kind, ident, state, at, record, writer, base), "copy": None}
        item = {key: now[key] for key in ("id", "rev", "state", "at", "record")}
        if state == now["state"] and (state == "gone" or record == now["record"]):
            return {"item": item, "copy": None}
        mine = now["writer"] == writer and now["base"] == base  # this page's own change, whose answer it never got
        if base == now["rev"] or mine or (state == "live" and now["state"] != "live") \
                or (state == now["state"] and same_text(kind, record, now["record"])):
            if state == "live" and now["state"] != "live":
                self._room(db, kind)
            return {"item": self._put(db, kind, ident, state, at, record, writer, base), "copy": None}
        if state != "live" or now["state"] != "live":
            return {"item": item, "copy": None}  # deleting something that was changed since
        mark = hashlib.sha256(json.dumps([ident, [record[field] for field in TEXT[kind]]]).encode()).hexdigest()[:24]
        copy = self._get(db, kind, f"copy-{mark}")
        if copy is None or copy["state"] != "live":
            self._room(db, kind)
            field, size = ("title", 120) if kind == "note" else ("name", 100)
            record[field] = record[field][:size - len(label) - 3] + (f" ({label})" if label else "")
            copy = self._put(db, kind, f"copy-{mark}", "live", 0.0, record, writer, 0)
        return {"item": item, "copy": {key: copy[key] for key in ("id", "rev", "state", "at", "record")}}

    def _clean(self, db: sqlite3.Connection) -> None:
        """Delete for good what has been in the trash for 30 days; at most once an hour."""
        if self._cleaned and time.monotonic() - self._cleaned < 3600:
            return
        old = db.execute("SELECT kind, id FROM items WHERE state = 'trash' AND at < ?",
                         (time.time() - TRASH_DAYS * 86400,)).fetchall()
        for kind in KINDS:
            old += db.execute("SELECT kind, id FROM items WHERE state = 'trash' AND kind = ? ORDER BY at DESC, rev DESC "
                              "LIMIT -1 OFFSET ?", (kind, MAX_TRASH)).fetchall()
        for kind, ident in old:
            self._put(db, kind, ident, "gone", time.time(), None, "", 0)
        self._cleaned = time.monotonic()

    def sync(self, kind: str, epoch: str, since: int, writer: str, label: str, changes: list[Any]) -> dict[str, Any]:
        with self._lock:
            try:
                db = self._open()
                db.execute("BEGIN IMMEDIATE")
                try:
                    self._clean(db)
                    results = []
                    for change in changes:
                        ident = change.get("id") if isinstance(change, dict) else None
                        try:
                            results.append({"id": ident, **self._change(db, kind, change, writer, label)})
                        except Refused as exc:
                            results.append({"id": ident, "error": str(exc)})
                    db.execute("COMMIT")
                except BaseException:
                    if db.in_transaction:
                        db.execute("ROLLBACK")
                    raise
                # Somebody who starts from nothing doesn't need to hear about items that are gone.
                full = epoch != self.epoch or since <= 0
                since = 0 if epoch != self.epoch else since
                rows = db.execute("SELECT id, rev, state, at, record FROM items WHERE kind = ? AND rev > ?"
                                  + (" AND state != 'gone'" if full else "") + " ORDER BY rev", (kind, since))
                items, size, more = [], 0, False
                for row in rows:
                    if items and size + len(row[4]) > MAX_ANSWER:
                        more = True
                        break
                    items.append(self._item(row))
                    size += len(row[4].encode("utf-8")) + 200
                rows.close()
            except (OSError, sqlite3.Error):
                self._close()
                raise
        return {"ok": True, "epoch": self.epoch, "cursor": items[-1]["rev"] if items else max(since, 1), "more": more,
                "full": full, "items": items, "results": results, "damaged": self.damaged()}


STORE = Store()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: Any) -> None:
        return

    def end_json(self, value: Any, code: int = 200) -> None:
        body = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.close_connection = True
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_GET(self) -> None:
        if urlsplit(self.path).path.rstrip("/") == "/api/health":
            self.end_json({"ok": True})
        else:
            self.end_json({"ok": False, "error": "not found"}, 404)

    do_HEAD = do_GET

    def do_POST(self) -> None:
        if not TOKEN or not hmac.compare_digest(self.headers.get("X-Bothy-Gateway", "").encode(), TOKEN.encode()):
            self.end_json({"ok": False, "error": "gateway token required"}, 403)
            return
        if urlsplit(self.path).path.rstrip("/") != "/api/sync":
            self.end_json({"ok": False, "error": "not found"}, 404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_BODY:
                raise ValueError("the request is empty or too large")
            body = json.loads(self.rfile.read(length).decode("utf-8"))
            if not isinstance(body, dict) or body.get("kind") not in KINDS:
                raise ValueError("unknown kind")
            since, changes, writer = body.get("since", 0), body.get("changes", []), body.get("writer", "")
            if isinstance(since, bool) or not isinstance(since, int) or since < 0:
                raise ValueError("invalid since")
            if not isinstance(changes, list) or len(changes) > MAX_CHANGES:
                raise ValueError("too many changes")
            if not isinstance(writer, str) or not WRITER_RE.fullmatch(writer):
                raise ValueError("invalid writer")
            epoch, label = str(body.get("epoch") or ""), text(body.get("label"), 40)
        except (UnicodeDecodeError, ValueError) as exc:
            self.end_json({"ok": False, "error": str(exc)}, 400)
            return
        try:
            answer = STORE.sync(body["kind"], epoch, since, writer, label, changes)
        except (OSError, sqlite3.Error) as exc:
            print(f"notes can't be saved or read: {exc}", flush=True)
            full = "full" in str(exc) or getattr(exc, "errno", None) == 28
            self.end_json({"ok": False, "error": str(exc), "reason": "full" if full else "storage"}, 507 if full else 500)
            return
        self.end_json(answer)


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    os.umask(0o077)
    server = Server((HOST, PORT), Handler)
    print(f"Bothy Notes listening on {HOST}:{PORT}", flush=True)
    server.serve_forever()
