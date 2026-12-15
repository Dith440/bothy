"""BOTHY_MESH_STORE_V1: keeps the Mesh page's text messages on the Bothy, so that a restart doesn't lose them.

The Mesh service (meshtastic_demo_server.py) owns one Store. Only text messages go in, the ones that came in and the
ones sent from here; what radios send by themselves (telemetry, positions, names) and the demo's messages never do.
The newest `keep` messages stay, older ones are deleted. Newest means saved last: a Pi without a clock battery can
start with a wrong time.

They are in /var/lib/bothy-mesh/messages/messages.db, which only this service reads (the folder is its own, so that
backups take the messages and not the position sharing choice next to it). Deleted messages are overwritten in the
file. When the disk is full or the file can't be used, messages go on working from memory and `problem` says why.
"""
from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
from typing import Any, Dict, List

STATE_DIR = os.environ.get("STATE_DIRECTORY", "").split(":")[0] or "/var/lib/bothy-mesh"
FILE = os.path.join(STATE_DIR, "messages", "messages.db")


class Store:
    def __init__(self, path: str = "", keep: int = 500) -> None:
        self.path = path or os.environ.get("BOTHY_MESH_MESSAGES_FILE") or FILE
        self.keep = keep
        self.problem = ""
        self._lock = threading.Lock()
        self._db: sqlite3.Connection | None = None

    def _open(self) -> sqlite3.Connection:
        if self._db is None:
            os.makedirs(os.path.dirname(self.path), mode=0o700, exist_ok=True)
            if not os.path.exists(self.path):
                os.close(os.open(self.path, os.O_CREAT | os.O_WRONLY, 0o600))
            db = sqlite3.connect(self.path, timeout=5, check_same_thread=False, isolation_level=None)
            try:
                db.execute("PRAGMA secure_delete = ON")
                db.execute("PRAGMA synchronous = FULL")  # a Bothy in the field can lose power at any moment
                db.execute("CREATE TABLE IF NOT EXISTS messages "
                           "(n INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, record TEXT NOT NULL)")
            except sqlite3.Error:
                db.close()
                raise
            self._db = db
        return self._db

    def _close(self) -> None:
        if self._db is not None:
            try:
                self._db.close()
            except sqlite3.Error:
                pass
            self._db = None

    def load(self) -> List[Dict[str, Any]]:
        """The saved messages, oldest first. A damaged file is put aside (messages.db.damaged) and a new one started."""
        with self._lock:
            for attempt in (1, 2):
                try:
                    rows = self._open().execute("SELECT record FROM messages ORDER BY n DESC LIMIT ?",
                                                (self.keep,)).fetchall()[::-1]
                    self.problem = ""
                    return [record for record in (self._read(row[0]) for row in rows) if record]
                except sqlite3.OperationalError as exc:  # locked, full or not allowed: the file itself may be fine
                    self._failed(exc)
                    return []
                except sqlite3.DatabaseError as exc:
                    self._failed(exc)
                    if attempt == 2:
                        return []
                    try:
                        os.replace(self.path, self.path + ".damaged")
                    except OSError:
                        return []
                except OSError as exc:
                    self._failed(exc)
                    return []
        return []

    @staticmethod
    def _read(text: str) -> Dict[str, Any] | None:
        try:
            record = json.loads(text)
        except ValueError:
            return None
        usable = isinstance(record, dict) and record.get("id") and isinstance(record.get("ts"), (int, float))
        return record if usable else None

    def _failed(self, exc: Exception) -> None:
        problem = getattr(exc, "strerror", None) or str(exc) or type(exc).__name__
        if problem != self.problem:
            print(f"{time.strftime('%H:%M:%S')} Mesh messages can't be saved: {problem}", flush=True)
        self.problem = problem
        self._close()

    def save(self, record: Dict[str, Any]) -> None:
        """Add a message, or write its new state."""
        with self._lock:
            try:
                db = self._open()
                db.execute("BEGIN IMMEDIATE")
                db.execute("INSERT INTO messages (id, record) VALUES (?, ?) "
                           "ON CONFLICT (id) DO UPDATE SET record = excluded.record",
                           (record["id"], json.dumps(record, ensure_ascii=False)))
                db.execute("DELETE FROM messages WHERE n NOT IN (SELECT n FROM messages ORDER BY n DESC LIMIT ?)",
                           (self.keep,))
                db.execute("COMMIT")
                self.problem = ""
            except (OSError, sqlite3.Error, TypeError, ValueError) as exc:
                self._failed(exc)

    def clear(self) -> None:
        """Delete every message, also the file put aside as damaged. Raises OSError or sqlite3.Error."""
        with self._lock:
            try:
                self._open().execute("DELETE FROM messages")
                if os.path.exists(self.path + ".damaged"):
                    os.remove(self.path + ".damaged")
                self.problem = ""
            except (OSError, sqlite3.Error) as exc:
                self._failed(exc)
                raise
