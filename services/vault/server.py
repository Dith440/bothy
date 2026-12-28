#!/usr/bin/env python3
"""Bothy Secure Vault local API.

Security model:
- Listens only on loopback, normally through systemd socket activation.
- Master password is never stored.
- Argon2id derives the vault key.
- HKDF separates encryption and verification keys.
- AES-256-GCM encrypts every record and uploaded document independently.
- Session tokens and decrypted keys exist only in RAM and expire automatically.
- No plaintext application data is written to logs or temporary files.
"""
from __future__ import annotations

import argparse
import base64
import binascii
import hashlib
import hmac
import io
import json
import shutil
import tempfile
import mimetypes
import os
import secrets
import signal
import socket
import sqlite3
import sys
import threading
import time
import uuid
import zipfile
from contextlib import contextmanager
from dataclasses import dataclass
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path, PurePosixPath
from typing import Any, Iterator
from urllib.parse import quote, unquote, urlparse

try:
    from argon2.low_level import Type, hash_secret_raw
except ImportError:  # the browser version on Windows and Linux: cryptography has the same function there
    from cryptography.hazmat.primitives.kdf.argon2 import Argon2id
    hash_secret_raw = None
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.hashes import SHA256
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

APP_VERSION = "1.1.0"
RELEASE_MARKER = "BOTHY_RELEASE7B_VAULT_RECOVERY_V1"
API_PREFIX = "/api"
DB_NAME = "vault.db"
BLOB_MAGIC = b"CDV1"
DEFAULT_PORT = 8100
DEFAULT_TIMEOUT = 600
MAX_JSON_BYTES = 32 * 1024 * 1024
MAX_FILE_BYTES = 20 * 1024 * 1024
ALLOWED_MIME = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf",
}
ALLOWED_ORIGINS = {
    "http://127.0.0.1",
    "http://localhost",
    "http://[::1]",
}
ARGON_TIME_COST = 3
ARGON_MEMORY_COST = 65536
ARGON_PARALLELISM = 2
ARGON_HASH_LEN = 32
VERIFIER_MESSAGE = b"BOTHY-VAULT-VERIFIER-V1"
BACKUP_MANIFEST_MARKER = "BOTHY-VAULT-BACKUP-MANIFEST-V2"
BACKUP_FORMAT = "bothy-vault-backup"
BACKUP_FORMAT_VERSION = 2
MAX_BACKUP_BYTES = 512 * 1024 * 1024
MAX_BACKUP_MEMBERS = 4096
MAX_BACKUP_UNCOMPRESSED = 1024 * 1024 * 1024
RECOVERY_TTL_SECONDS = 15 * 60
RECOVERY_KEEP_ROLLBACKS = 3


class VaultError(Exception):
    def __init__(self, message: str, status: int = HTTPStatus.BAD_REQUEST, code: str = "vault_error") -> None:
        super().__init__(message)
        self.status = int(status)
        self.code = code


@dataclass
class Session:
    token: str
    key: bytearray
    created: float
    last_seen: float
    expires_at: float

    def wipe(self) -> None:
        for index in range(len(self.key)):
            self.key[index] = 0


@dataclass
class RecoverySession:
    token: str
    archive_path: Path
    archive_sha256: str
    archive_size: int
    created: float
    expires_at: float
    stage_dir: Path | None = None
    key: bytearray | None = None
    preview: dict[str, Any] | None = None

    def wipe(self, remove_archive: bool = True) -> None:
        if self.key is not None:
            for index in range(len(self.key)):
                self.key[index] = 0
            self.key = None
        if self.stage_dir is not None:
            shutil.rmtree(self.stage_dir, ignore_errors=True)
            self.stage_dir = None
        if remove_archive:
            self.archive_path.unlink(missing_ok=True)


def restrict(path: Path, mode: int) -> None:
    """chmod. A Bothy USB stick keeps the vault on a drive without owners (exFAT), where nobody can change modes."""
    try:
        os.chmod(path, mode)
    except PermissionError:
        if os.name == "nt" or os.stat(path).st_uid == os.geteuid():
            raise


class VaultStore:
    def __init__(self, data_dir: Path) -> None:
        self.data_dir = data_dir
        self.blob_dir = data_dir / "blobs"
        self.db_path = data_dir / DB_NAME
        self.lock = threading.RLock()
        self.data_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.blob_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
        restrict(self.data_dir, 0o700)
        restrict(self.blob_dir, 0o700)
        self._init_db()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        connection = sqlite3.connect(self.db_path, timeout=20, isolation_level=None)
        try:
            connection.row_factory = sqlite3.Row
            connection.execute("PRAGMA foreign_keys=ON")
            connection.execute("PRAGMA journal_mode=WAL")
            connection.execute("PRAGMA synchronous=FULL")
            connection.execute("PRAGMA secure_delete=ON")
            with connection:
                yield connection
        finally:
            connection.close()  # Windows moves and deletes only closed files, and a stick can then be unplugged

    def _init_db(self) -> None:
        with self.lock, self._connect() as db:
            db.executescript(
                """
                CREATE TABLE IF NOT EXISTS meta (
                    key TEXT PRIMARY KEY,
                    value BLOB NOT NULL
                );
                CREATE TABLE IF NOT EXISTS items (
                    id TEXT PRIMARY KEY,
                    kind TEXT NOT NULL CHECK(kind IN ('password','note')),
                    nonce BLOB NOT NULL,
                    ciphertext BLOB NOT NULL,
                    created REAL NOT NULL,
                    updated REAL NOT NULL
                );
                CREATE TABLE IF NOT EXISTS files (
                    id TEXT PRIMARY KEY,
                    nonce BLOB NOT NULL,
                    ciphertext BLOB NOT NULL,
                    blob_name TEXT NOT NULL UNIQUE,
                    encrypted_size INTEGER NOT NULL,
                    created REAL NOT NULL,
                    updated REAL NOT NULL
                );
                """
            )
        restrict(self.db_path, 0o600)

    def _meta_get(self, key: str) -> bytes | None:
        with self.lock, self._connect() as db:
            row = db.execute("SELECT value FROM meta WHERE key=?", (key,)).fetchone()
        return bytes(row["value"]) if row else None

    def _meta_set_many(self, values: dict[str, bytes]) -> None:
        with self.lock, self._connect() as db:
            db.execute("BEGIN IMMEDIATE")
            try:
                for key, value in values.items():
                    db.execute(
                        "INSERT INTO meta(key,value) VALUES(?,?) "
                        "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                        (key, sqlite3.Binary(value)),
                    )
                db.commit()
            except Exception:
                db.rollback()
                raise

    def initialized(self) -> bool:
        return self._meta_get("salt") is not None and self._meta_get("verifier") is not None

    def session_timeout(self) -> int:
        raw = self._meta_get("session_timeout")
        if not raw:
            return DEFAULT_TIMEOUT
        try:
            value = int(raw.decode("ascii"))
        except (ValueError, UnicodeDecodeError):
            return DEFAULT_TIMEOUT
        return max(300, min(value, 3600))

    def set_session_timeout(self, seconds: int) -> int:
        clean = max(300, min(int(seconds), 3600))
        self._meta_set_many({"session_timeout": str(clean).encode("ascii")})
        return clean

    @staticmethod
    def _derive_raw(password: str, salt: bytes) -> bytes:
        if hash_secret_raw is None:
            return Argon2id(salt=salt, length=ARGON_HASH_LEN, iterations=ARGON_TIME_COST, lanes=ARGON_PARALLELISM,
                            memory_cost=ARGON_MEMORY_COST).derive(password.encode("utf-8"))
        return hash_secret_raw(
            secret=password.encode("utf-8"),
            salt=salt,
            time_cost=ARGON_TIME_COST,
            memory_cost=ARGON_MEMORY_COST,
            parallelism=ARGON_PARALLELISM,
            hash_len=ARGON_HASH_LEN,
            type=Type.ID,
        )

    @staticmethod
    def _expand(raw_key: bytes, purpose: bytes) -> bytes:
        return HKDF(
            algorithm=SHA256(),
            length=32,
            salt=None,
            info=purpose,
        ).derive(raw_key)

    @classmethod
    def _keys(cls, password: str, salt: bytes) -> tuple[bytes, bytes]:
        raw = cls._derive_raw(password, salt)
        encryption = cls._expand(raw, b"bothy-vault-encryption-v1")
        verifier = cls._expand(raw, b"bothy-vault-verifier-v1")
        return encryption, verifier

    def setup(self, password: str, timeout_seconds: int) -> bytes:
        if self.initialized():
            raise VaultError("Vault is already initialized.", HTTPStatus.CONFLICT, "already_initialized")
        if len(password) < 12:
            raise VaultError("Use a master passphrase with at least 12 characters.", code="weak_password")
        if len(password.encode("utf-8")) > 1024:
            raise VaultError("Master passphrase is too long.", code="password_too_long")
        salt = secrets.token_bytes(16)
        encryption_key, verifier_key = self._keys(password, salt)
        verifier = hmac.new(verifier_key, VERIFIER_MESSAGE, hashlib.sha256).digest()
        self._meta_set_many(
            {
                "salt": salt,
                "verifier": verifier,
                "argon_time": str(ARGON_TIME_COST).encode("ascii"),
                "argon_memory": str(ARGON_MEMORY_COST).encode("ascii"),
                "argon_parallelism": str(ARGON_PARALLELISM).encode("ascii"),
                "session_timeout": str(max(300, min(timeout_seconds, 3600))).encode("ascii"),
                "created": str(time.time()).encode("ascii"),
                "version": b"1",
            }
        )
        return encryption_key

    def unlock(self, password: str) -> bytes:
        salt = self._meta_get("salt")
        expected = self._meta_get("verifier")
        if salt is None or expected is None:
            raise VaultError("Vault has not been initialized.", HTTPStatus.CONFLICT, "not_initialized")
        encryption_key, verifier_key = self._keys(password, salt)
        candidate = hmac.new(verifier_key, VERIFIER_MESSAGE, hashlib.sha256).digest()
        if not hmac.compare_digest(candidate, expected):
            raise VaultError("Incorrect master passphrase.", HTTPStatus.UNAUTHORIZED, "wrong_password")
        return encryption_key

    @staticmethod
    def _aad(kind: str, item_id: str) -> bytes:
        return f"bothy-vault:{kind}:v1:{item_id}".encode("ascii")

    @staticmethod
    def _encrypt_json(key: bytes, kind: str, item_id: str, payload: dict[str, Any]) -> tuple[bytes, bytes]:
        nonce = secrets.token_bytes(12)
        clear = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        ciphertext = AESGCM(key).encrypt(nonce, clear, VaultStore._aad(kind, item_id))
        return nonce, ciphertext

    @staticmethod
    def _decrypt_json(key: bytes, kind: str, item_id: str, nonce: bytes, ciphertext: bytes) -> dict[str, Any]:
        try:
            clear = AESGCM(key).decrypt(nonce, ciphertext, VaultStore._aad(kind, item_id))
            result = json.loads(clear.decode("utf-8"))
        except (InvalidTag, UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise VaultError("Encrypted record could not be authenticated.", HTTPStatus.INTERNAL_SERVER_ERROR, "corrupt_record") from exc
        if not isinstance(result, dict):
            raise VaultError("Encrypted record has an invalid format.", HTTPStatus.INTERNAL_SERVER_ERROR, "corrupt_record")
        return result

    def counts(self) -> dict[str, int]:
        with self.lock, self._connect() as db:
            password_count = db.execute("SELECT COUNT(*) AS n FROM items WHERE kind='password'").fetchone()["n"]
            note_count = db.execute("SELECT COUNT(*) AS n FROM items WHERE kind='note'").fetchone()["n"]
            file_count = db.execute("SELECT COUNT(*) AS n FROM files").fetchone()["n"]
        return {"passwords": int(password_count), "notes": int(note_count), "files": int(file_count)}

    def list_items(self, key: bytes) -> list[dict[str, Any]]:
        with self.lock, self._connect() as db:
            rows = db.execute("SELECT * FROM items ORDER BY updated DESC").fetchall()
        output: list[dict[str, Any]] = []
        for row in rows:
            item_id = str(row["id"])
            kind = str(row["kind"])
            payload = self._decrypt_json(key, kind, item_id, bytes(row["nonce"]), bytes(row["ciphertext"]))
            summary = {
                "id": item_id,
                "kind": kind,
                "title": str(payload.get("title") or "Untitled"),
                "username": str(payload.get("username") or "") if kind == "password" else "",
                "url": str(payload.get("url") or "") if kind == "password" else "",
                "tags": str(payload.get("tags") or ""),
                "favorite": bool(payload.get("favorite")),
                "preview": str(payload.get("body") or "")[:120] if kind == "note" else "",
                "created": float(row["created"]),
                "updated": float(row["updated"]),
            }
            output.append(summary)
        return output

    def get_item(self, key: bytes, item_id: str) -> dict[str, Any]:
        with self.lock, self._connect() as db:
            row = db.execute("SELECT * FROM items WHERE id=?", (item_id,)).fetchone()
        if not row:
            raise VaultError("Item not found.", HTTPStatus.NOT_FOUND, "not_found")
        kind = str(row["kind"])
        payload = self._decrypt_json(key, kind, item_id, bytes(row["nonce"]), bytes(row["ciphertext"]))
        return {
            "id": item_id,
            "kind": kind,
            "payload": payload,
            "created": float(row["created"]),
            "updated": float(row["updated"]),
        }

    def save_item(self, key: bytes, kind: str, payload: dict[str, Any], item_id: str | None = None) -> dict[str, Any]:
        if kind not in {"password", "note"}:
            raise VaultError("Unsupported item type.", code="invalid_kind")
        clean = validate_item_payload(kind, payload)
        now = time.time()
        if item_id is None:
            item_id = uuid.uuid4().hex
            created = now
        else:
            with self.lock, self._connect() as db:
                row = db.execute("SELECT created,kind FROM items WHERE id=?", (item_id,)).fetchone()
            if not row:
                raise VaultError("Item not found.", HTTPStatus.NOT_FOUND, "not_found")
            if str(row["kind"]) != kind:
                raise VaultError("Item type cannot be changed.", code="invalid_kind")
            created = float(row["created"])
        nonce, ciphertext = self._encrypt_json(key, kind, item_id, clean)
        with self.lock, self._connect() as db:
            db.execute("BEGIN IMMEDIATE")
            try:
                db.execute(
                    "INSERT INTO items(id,kind,nonce,ciphertext,created,updated) VALUES(?,?,?,?,?,?) "
                    "ON CONFLICT(id) DO UPDATE SET nonce=excluded.nonce,ciphertext=excluded.ciphertext,updated=excluded.updated",
                    (item_id, kind, sqlite3.Binary(nonce), sqlite3.Binary(ciphertext), created, now),
                )
                db.commit()
            except Exception:
                db.rollback()
                raise
        return self.get_item(key, item_id)

    def delete_item(self, item_id: str) -> None:
        with self.lock, self._connect() as db:
            result = db.execute("DELETE FROM items WHERE id=?", (item_id,))
        if result.rowcount == 0:
            raise VaultError("Item not found.", HTTPStatus.NOT_FOUND, "not_found")

    def list_files(self, key: bytes) -> list[dict[str, Any]]:
        with self.lock, self._connect() as db:
            rows = db.execute("SELECT * FROM files ORDER BY updated DESC").fetchall()
        output: list[dict[str, Any]] = []
        for row in rows:
            file_id = str(row["id"])
            metadata = self._decrypt_json(key, "file-meta", file_id, bytes(row["nonce"]), bytes(row["ciphertext"]))
            output.append(
                {
                    "id": file_id,
                    "name": str(metadata.get("name") or "Document"),
                    "mime": str(metadata.get("mime") or "application/octet-stream"),
                    "size": int(metadata.get("size") or 0),
                    "notes": str(metadata.get("notes") or ""),
                    "tags": str(metadata.get("tags") or ""),
                    "favorite": bool(metadata.get("favorite")),
                    "created": float(row["created"]),
                    "updated": float(row["updated"]),
                }
            )
        return output

    def add_file(self, key: bytes, name: str, mime: str, data: bytes, notes: str, tags: str) -> dict[str, Any]:
        clean_name = sanitize_filename(name)
        if mime not in ALLOWED_MIME:
            guessed = mimetypes.guess_type(clean_name)[0]
            if guessed in ALLOWED_MIME:
                mime = guessed
            else:
                raise VaultError("Only JPEG, PNG, WebP and PDF documents are supported.", code="unsupported_file")
        if not data:
            raise VaultError("The selected file is empty.", code="empty_file")
        validate_file_signature(mime, data)
        if len(data) > MAX_FILE_BYTES:
            raise VaultError(f"The file exceeds the {MAX_FILE_BYTES // (1024 * 1024)} MB limit.", HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "file_too_large")
        file_id = uuid.uuid4().hex
        blob_name = file_id + ".cvblob"
        blob_path = self.blob_dir / blob_name
        blob_nonce = secrets.token_bytes(12)
        blob_ciphertext = AESGCM(key).encrypt(blob_nonce, data, self._aad("file-data", file_id))
        blob_payload = BLOB_MAGIC + blob_nonce + blob_ciphertext
        tmp_path = self.blob_dir / ("." + blob_name + ".tmp")
        with open(tmp_path, "xb") as handle:
            restrict(tmp_path, 0o600)
            handle.write(blob_payload)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_path, blob_path)
        metadata = {
            "name": clean_name,
            "mime": mime,
            "size": len(data),
            "notes": limited_text(notes, 20_000, "notes"),
            "tags": limited_text(tags, 500, "tags"),
            "favorite": False,
        }
        meta_nonce, meta_ciphertext = self._encrypt_json(key, "file-meta", file_id, metadata)
        now = time.time()
        try:
            with self.lock, self._connect() as db:
                db.execute(
                    "INSERT INTO files(id,nonce,ciphertext,blob_name,encrypted_size,created,updated) VALUES(?,?,?,?,?,?,?)",
                    (
                        file_id,
                        sqlite3.Binary(meta_nonce),
                        sqlite3.Binary(meta_ciphertext),
                        blob_name,
                        len(blob_payload),
                        now,
                        now,
                    ),
                )
        except Exception:
            blob_path.unlink(missing_ok=True)
            raise
        return next(item for item in self.list_files(key) if item["id"] == file_id)

    def get_file_content(self, key: bytes, file_id: str) -> tuple[dict[str, Any], bytes]:
        with self.lock, self._connect() as db:
            row = db.execute("SELECT * FROM files WHERE id=?", (file_id,)).fetchone()
        if not row:
            raise VaultError("Document not found.", HTTPStatus.NOT_FOUND, "not_found")
        metadata = self._decrypt_json(key, "file-meta", file_id, bytes(row["nonce"]), bytes(row["ciphertext"]))
        path = self.blob_dir / str(row["blob_name"])
        try:
            payload = path.read_bytes()
        except FileNotFoundError as exc:
            raise VaultError("Encrypted document blob is missing.", HTTPStatus.INTERNAL_SERVER_ERROR, "missing_blob") from exc
        if len(payload) < len(BLOB_MAGIC) + 12 + 16 or not payload.startswith(BLOB_MAGIC):
            raise VaultError("Encrypted document blob has an invalid format.", HTTPStatus.INTERNAL_SERVER_ERROR, "corrupt_blob")
        nonce = payload[len(BLOB_MAGIC):len(BLOB_MAGIC) + 12]
        ciphertext = payload[len(BLOB_MAGIC) + 12:]
        try:
            clear = AESGCM(key).decrypt(nonce, ciphertext, self._aad("file-data", file_id))
        except InvalidTag as exc:
            raise VaultError("Encrypted document could not be authenticated.", HTTPStatus.INTERNAL_SERVER_ERROR, "corrupt_blob") from exc
        return metadata, clear

    def update_file_metadata(self, key: bytes, file_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        with self.lock, self._connect() as db:
            row = db.execute("SELECT * FROM files WHERE id=?", (file_id,)).fetchone()
        if not row:
            raise VaultError("Document not found.", HTTPStatus.NOT_FOUND, "not_found")
        current = self._decrypt_json(key, "file-meta", file_id, bytes(row["nonce"]), bytes(row["ciphertext"]))
        current["notes"] = limited_text(payload.get("notes", current.get("notes", "")), 20_000, "notes")
        current["tags"] = limited_text(payload.get("tags", current.get("tags", "")), 500, "tags")
        current["favorite"] = bool(payload.get("favorite", current.get("favorite", False)))
        nonce, ciphertext = self._encrypt_json(key, "file-meta", file_id, current)
        now = time.time()
        with self.lock, self._connect() as db:
            db.execute(
                "UPDATE files SET nonce=?,ciphertext=?,updated=? WHERE id=?",
                (sqlite3.Binary(nonce), sqlite3.Binary(ciphertext), now, file_id),
            )
        return next(item for item in self.list_files(key) if item["id"] == file_id)

    def delete_file(self, file_id: str) -> None:
        with self.lock, self._connect() as db:
            row = db.execute("SELECT blob_name FROM files WHERE id=?", (file_id,)).fetchone()
            if not row:
                raise VaultError("Document not found.", HTTPStatus.NOT_FOUND, "not_found")
            db.execute("DELETE FROM files WHERE id=?", (file_id,))
        path = self.blob_dir / str(row["blob_name"])
        path.unlink(missing_ok=True)

    def backup_zip(self) -> bytes:
        output = io.BytesIO()
        with self.lock:
            with self._connect() as db:
                db.execute("PRAGMA wal_checkpoint(FULL)")
            db_bytes = self.db_path.read_bytes()
            blob_entries: list[dict[str, Any]] = []
            blob_paths = sorted(self.blob_dir.glob("*.cvblob"))
            for path in blob_paths:
                blob_entries.append({
                    "name": path.name,
                    "size": path.stat().st_size,
                    "sha256": sha256_path(path),
                })
            manifest = {
                "format": BACKUP_FORMAT,
                "format_version": BACKUP_FORMAT_VERSION,
                "created_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "app_version": APP_VERSION,
                "database": {
                    "name": DB_NAME,
                    "size": len(db_bytes),
                    "sha256": hashlib.sha256(db_bytes).hexdigest(),
                },
                "blobs": blob_entries,
                "encryption": {
                    "records": "AES-256-GCM",
                    "key_derivation": "Argon2id + HKDF-SHA256",
                    "plaintext_in_archive": False,
                },
            }
            readme = (
                "Bothy Secure Vault encrypted backup\n"
                "All record contents and document blobs remain encrypted.\n"
                "Restore with: sudo bothy-vault-restore <backup.zip>\n"
                "The master passphrase is still required after restoration.\n\n"
                + BACKUP_MANIFEST_MARKER + "\n"
                + json.dumps(manifest, sort_keys=True, separators=(",", ":")) + "\n"
            )
            with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
                archive.writestr("vault.db", db_bytes)
                for path in blob_paths:
                    archive.write(path, f"blobs/{path.name}")
                archive.writestr("README.txt", readme)
        return output.getvalue()

    def integrity_check(self, key: bytes) -> dict[str, Any]:
        with self.lock, self._connect() as db:
            db.execute("PRAGMA wal_checkpoint(PASSIVE)")
        return verify_vault_tree(self.db_path, self.blob_dir, key, manifest=None)


def sha256_path(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def parse_backup_manifest(readme_path: Path) -> dict[str, Any] | None:
    if not readme_path.is_file():
        return None
    try:
        text = readme_path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return None
    marker = BACKUP_MANIFEST_MARKER + "\n"
    if marker not in text:
        return None
    raw = text.split(marker, 1)[1].splitlines()[0].strip()
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise VaultError("Backup manifest is not valid JSON.", code="invalid_backup_manifest") from exc
    if not isinstance(payload, dict):
        raise VaultError("Backup manifest has an invalid format.", code="invalid_backup_manifest")
    if payload.get("format") != BACKUP_FORMAT:
        raise VaultError("Backup format is not recognized.", code="unsupported_backup")
    version = int(payload.get("format_version") or 0)
    if version != BACKUP_FORMAT_VERSION:
        raise VaultError("Backup format version is not supported.", code="unsupported_backup_version")
    return payload


def _safe_backup_member(info: zipfile.ZipInfo) -> PurePosixPath | None:
    path = PurePosixPath(info.filename)
    if path.is_absolute() or ".." in path.parts or "" in path.parts:
        raise VaultError("Backup contains an unsafe path.", code="unsafe_backup")
    mode = (info.external_attr >> 16) & 0o170000
    if mode == 0o120000:
        raise VaultError("Backup symbolic links are not allowed.", code="unsafe_backup")
    if info.is_dir():
        return None
    allowed = info.filename in {"vault.db", "README.txt"}
    if len(path.parts) == 2 and path.parts[0] == "blobs" and path.suffix == ".cvblob":
        allowed = True
    if not allowed:
        raise VaultError("Backup contains an unexpected member.", code="unexpected_backup_member")
    return path


def extract_backup_archive(archive_path: Path, stage_dir: Path) -> tuple[dict[str, Any] | None, int]:
    if not archive_path.is_file():
        raise VaultError("Staged backup is missing.", HTTPStatus.NOT_FOUND, "backup_missing")
    shutil.rmtree(stage_dir, ignore_errors=True)
    stage_dir.mkdir(parents=True, mode=0o700)
    restrict(stage_dir, 0o700)
    seen: set[str] = set()
    total_uncompressed = 0
    extracted = 0
    try:
        archive = zipfile.ZipFile(archive_path, "r")
    except (zipfile.BadZipFile, OSError) as exc:
        raise VaultError("Selected file is not a readable ZIP backup.", code="invalid_backup_zip") from exc
    with archive:
        infos = archive.infolist()
        if len(infos) > MAX_BACKUP_MEMBERS:
            raise VaultError("Backup contains too many members.", code="backup_too_many_members")
        has_db = False
        for info in infos:
            member = _safe_backup_member(info)
            if member is None:
                continue
            if info.filename in seen:
                raise VaultError("Backup contains duplicate members.", code="duplicate_backup_member")
            seen.add(info.filename)
            if info.filename == "vault.db":
                has_db = True
            total_uncompressed += int(info.file_size)
            if total_uncompressed > MAX_BACKUP_UNCOMPRESSED:
                raise VaultError("Backup expands beyond the supported size limit.", HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "backup_expanded_too_large")
            if info.filename == "vault.db" and info.file_size > 256 * 1024 * 1024:
                raise VaultError("Backup database is unexpectedly large.", HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "backup_database_too_large")
            if member.parts and member.parts[0] == "blobs" and info.file_size > MAX_FILE_BYTES + 1024 * 1024:
                raise VaultError("Backup contains an oversized encrypted document.", HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "backup_blob_too_large")
            target = stage_dir.joinpath(*member.parts)
            target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            written = 0
            with archive.open(info, "r") as source, target.open("xb") as destination:
                restrict(target, 0o600)
                while True:
                    chunk = source.read(1024 * 1024)
                    if not chunk:
                        break
                    written += len(chunk)
                    if written > info.file_size + 1024:
                        raise VaultError("Backup member size is inconsistent.", code="invalid_backup_member")
                    destination.write(chunk)
                destination.flush()
                os.fsync(destination.fileno())
            if written != info.file_size:
                raise VaultError("Backup member was truncated.", code="truncated_backup_member")
            extracted += 1
        if not has_db:
            raise VaultError("Backup does not contain vault.db.", code="backup_database_missing")
    blob_dir = stage_dir / "blobs"
    blob_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
    restrict(blob_dir, 0o700)
    manifest = parse_backup_manifest(stage_dir / "README.txt")
    if manifest is not None:
        database = manifest.get("database") if isinstance(manifest.get("database"), dict) else {}
        db_path = stage_dir / "vault.db"
        if database.get("name") != DB_NAME or int(database.get("size") or -1) != db_path.stat().st_size or str(database.get("sha256") or "") != sha256_path(db_path):
            raise VaultError("Backup database does not match its manifest.", code="backup_manifest_mismatch")
        declared_blobs = manifest.get("blobs")
        if not isinstance(declared_blobs, list):
            raise VaultError("Backup blob manifest is invalid.", code="invalid_backup_manifest")
        declared: dict[str, tuple[int, str]] = {}
        for entry in declared_blobs:
            if not isinstance(entry, dict):
                raise VaultError("Backup blob manifest is invalid.", code="invalid_backup_manifest")
            name = str(entry.get("name") or "")
            if Path(name).name != name or not name.endswith(".cvblob") or name in declared:
                raise VaultError("Backup blob manifest is invalid.", code="invalid_backup_manifest")
            declared[name] = (int(entry.get("size") or -1), str(entry.get("sha256") or ""))
        actual = {path.name: (path.stat().st_size, sha256_path(path)) for path in blob_dir.glob("*.cvblob")}
        if actual != declared:
            raise VaultError("Backup document blobs do not match the manifest.", code="backup_manifest_mismatch")
    return manifest, extracted


@contextmanager
def _readonly_connection(db_path: Path) -> Iterator[sqlite3.Connection]:
    connection = sqlite3.connect(db_path.resolve().as_uri() + "?mode=ro&immutable=1", uri=True, timeout=20)
    try:
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys=ON")
        yield connection
    finally:
        connection.close()


def backup_key_from_database(db_path: Path, password: str) -> bytes:
    if not password:
        raise VaultError("Enter the backup master passphrase.", code="backup_password_required")
    if len(password.encode("utf-8")) > 1024:
        raise VaultError("Backup master passphrase is too long.", code="password_too_long")
    with _readonly_connection(db_path) as db:
        meta = {str(row["key"]): bytes(row["value"]) for row in db.execute("SELECT key,value FROM meta")}
    salt = meta.get("salt")
    expected = meta.get("verifier")
    if salt is None or expected is None:
        raise VaultError("Backup vault metadata is incomplete.", code="invalid_backup_database")
    encryption_key, verifier_key = VaultStore._keys(password, salt)
    candidate = hmac.new(verifier_key, VERIFIER_MESSAGE, hashlib.sha256).digest()
    if not hmac.compare_digest(candidate, expected):
        raise VaultError("Backup master passphrase is incorrect.", HTTPStatus.UNAUTHORIZED, "wrong_backup_password")
    return encryption_key


def _decrypt_blob(key: bytes, file_id: str, path: Path) -> bytes:
    try:
        payload = path.read_bytes()
    except FileNotFoundError as exc:
        raise VaultError("Encrypted document blob is missing.", code="missing_blob") from exc
    if len(payload) < len(BLOB_MAGIC) + 12 + 16 or not payload.startswith(BLOB_MAGIC):
        raise VaultError("Encrypted document blob has an invalid format.", code="corrupt_blob")
    nonce = payload[len(BLOB_MAGIC):len(BLOB_MAGIC) + 12]
    ciphertext = payload[len(BLOB_MAGIC) + 12:]
    try:
        return AESGCM(key).decrypt(nonce, ciphertext, VaultStore._aad("file-data", file_id))
    except InvalidTag as exc:
        raise VaultError("Encrypted document could not be authenticated.", code="corrupt_blob") from exc


def _normalized_file_metadata(payload: dict[str, Any]) -> dict[str, Any]:
    name = sanitize_filename(payload.get("name") or "document")
    mime = str(payload.get("mime") or "application/octet-stream")
    size = int(payload.get("size") or 0)
    if mime not in ALLOWED_MIME:
        raise VaultError("Backup contains an unsupported document type.", code="unsupported_file")
    if size < 0 or size > MAX_FILE_BYTES:
        raise VaultError("Backup document size is invalid.", code="invalid_file_size")
    return {
        "name": name,
        "mime": mime,
        "size": size,
        "notes": limited_text(payload.get("notes", ""), 20_000, "notes"),
        "tags": limited_text(payload.get("tags", ""), 500, "tags"),
        "favorite": bool(payload.get("favorite", False)),
    }


def verify_vault_tree(db_path: Path, blob_dir: Path, key: bytes, manifest: dict[str, Any] | None) -> dict[str, Any]:
    started = time.monotonic()
    if not db_path.is_file():
        raise VaultError("Vault database is missing.", code="database_missing")
    required_tables = {"meta", "items", "files"}
    passwords = notes = documents = 0
    referenced_blobs: set[str] = set()
    encrypted_bytes = db_path.stat().st_size
    with _readonly_connection(db_path) as db:
        integrity = [str(row[0]) for row in db.execute("PRAGMA integrity_check").fetchall()]
        if integrity != ["ok"]:
            raise VaultError("SQLite integrity check failed.", code="database_integrity_failed")
        tables = {str(row[0]) for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if not required_tables <= tables:
            raise VaultError("Vault database schema is incomplete.", code="invalid_backup_database")
        meta = {str(row["key"]): bytes(row["value"]) for row in db.execute("SELECT key,value FROM meta")}
        if not {"salt", "verifier"} <= set(meta):
            raise VaultError("Vault metadata is incomplete.", code="invalid_backup_database")
        for row in db.execute("SELECT id,kind,nonce,ciphertext FROM items ORDER BY id"):
            item_id = str(row["id"])
            kind = str(row["kind"])
            if kind not in {"password", "note"}:
                raise VaultError("Vault contains an unsupported item type.", code="invalid_item_kind")
            payload = VaultStore._decrypt_json(key, kind, item_id, bytes(row["nonce"]), bytes(row["ciphertext"]))
            validate_item_payload(kind, payload)
            if kind == "password":
                passwords += 1
            else:
                notes += 1
        for row in db.execute("SELECT id,nonce,ciphertext,blob_name,encrypted_size FROM files ORDER BY id"):
            file_id = str(row["id"])
            blob_name = str(row["blob_name"])
            if Path(blob_name).name != blob_name or not blob_name.endswith(".cvblob"):
                raise VaultError("Vault contains an unsafe document blob name.", code="unsafe_blob_name")
            referenced_blobs.add(blob_name)
            metadata = VaultStore._decrypt_json(key, "file-meta", file_id, bytes(row["nonce"]), bytes(row["ciphertext"]))
            normalized = _normalized_file_metadata(metadata)
            blob_path = blob_dir / blob_name
            clear = _decrypt_blob(key, file_id, blob_path)
            if len(clear) != normalized["size"]:
                raise VaultError("Encrypted document size does not match its metadata.", code="document_size_mismatch")
            validate_file_signature(normalized["mime"], clear)
            if int(row["encrypted_size"]) != blob_path.stat().st_size:
                raise VaultError("Encrypted document size record is inconsistent.", code="encrypted_size_mismatch")
            encrypted_bytes += blob_path.stat().st_size
            documents += 1
    actual_blobs = {path.name for path in blob_dir.glob("*.cvblob")}
    missing = referenced_blobs - actual_blobs
    orphan = actual_blobs - referenced_blobs
    if missing:
        raise VaultError("One or more encrypted document blobs are missing.", code="missing_blob")
    if orphan:
        raise VaultError("One or more unreferenced encrypted document blobs were found.", code="orphan_blob")
    return {
        "ok": True,
        "database": "verified",
        "passwords": passwords,
        "notes": notes,
        "documents": documents,
        "encrypted_bytes": encrypted_bytes,
        "manifest_verified": manifest is not None,
        "duration_ms": int((time.monotonic() - started) * 1000),
    }


def inspect_backup_archive(archive_path: Path, stage_dir: Path, password: str, archive_sha256: str, archive_size: int) -> tuple[dict[str, Any], bytes]:
    manifest, members = extract_backup_archive(archive_path, stage_dir)
    key = backup_key_from_database(stage_dir / DB_NAME, password)
    result = verify_vault_tree(stage_dir / DB_NAME, stage_dir / "blobs", key, manifest)
    preview = {
        **result,
        "format": BACKUP_FORMAT,
        "format_version": int(manifest.get("format_version") if manifest else 1),
        "legacy_format": manifest is None,
        "created_utc": str(manifest.get("created_utc") or "") if manifest else "",
        "app_version": str(manifest.get("app_version") or "") if manifest else "",
        "archive_sha256": archive_sha256,
        "archive_size": archive_size,
        "archive_members": members,
        "restore_drill_passed": True,
    }
    return preview, key


def merge_backup_into_current(store: VaultStore, current_key: bytes, stage_dir: Path, backup_key: bytes, collision: str) -> dict[str, Any]:
    if collision not in {"duplicate", "skip", "replace"}:
        raise VaultError("Choose a valid collision policy.", code="invalid_collision_policy")
    source_db_path = stage_dir / DB_NAME
    source_blob_dir = stage_dir / "blobs"
    merge_root = store.data_dir / "recovery" / ("merge-" + uuid.uuid4().hex)
    merge_root.mkdir(parents=True, mode=0o700)
    restrict(merge_root, 0o700)
    item_plans: list[tuple[str, str, bytes, bytes, float, float]] = []
    file_plans: list[dict[str, Any]] = []
    stats = {
        "items_imported": 0,
        "documents_imported": 0,
        "duplicates_skipped": 0,
        "collisions_skipped": 0,
        "collisions_replaced": 0,
        "collisions_duplicated": 0,
    }
    try:
        with store.lock, store._connect() as current, _readonly_connection(source_db_path) as source:
            current_items = {str(row["id"]): row for row in current.execute("SELECT * FROM items")}
            current_files = {str(row["id"]): row for row in current.execute("SELECT * FROM files")}
            for row in source.execute("SELECT * FROM items ORDER BY id"):
                source_id = str(row["id"])
                kind = str(row["kind"])
                payload = VaultStore._decrypt_json(backup_key, kind, source_id, bytes(row["nonce"]), bytes(row["ciphertext"]))
                payload = validate_item_payload(kind, payload)
                target_id = source_id
                existing = current_items.get(source_id)
                if existing is not None:
                    current_payload = VaultStore._decrypt_json(current_key, str(existing["kind"]), source_id, bytes(existing["nonce"]), bytes(existing["ciphertext"]))
                    if str(existing["kind"]) == kind and current_payload == payload:
                        stats["duplicates_skipped"] += 1
                        continue
                    if collision == "skip":
                        stats["collisions_skipped"] += 1
                        continue
                    if collision == "replace" and str(existing["kind"]) == kind:
                        stats["collisions_replaced"] += 1
                    else:
                        target_id = uuid.uuid4().hex
                        stats["collisions_duplicated"] += 1
                nonce, ciphertext = VaultStore._encrypt_json(current_key, kind, target_id, payload)
                item_plans.append((target_id, kind, nonce, ciphertext, float(row["created"]), float(row["updated"])))
            for row in source.execute("SELECT * FROM files ORDER BY id"):
                source_id = str(row["id"])
                metadata = VaultStore._decrypt_json(backup_key, "file-meta", source_id, bytes(row["nonce"]), bytes(row["ciphertext"]))
                metadata = _normalized_file_metadata(metadata)
                clear = _decrypt_blob(backup_key, source_id, source_blob_dir / str(row["blob_name"]))
                if len(clear) != metadata["size"]:
                    raise VaultError("Backup document size does not match metadata.", code="document_size_mismatch")
                validate_file_signature(metadata["mime"], clear)
                target_id = source_id
                old_blob_name: str | None = None
                existing = current_files.get(source_id)
                if existing is not None:
                    current_meta = VaultStore._decrypt_json(current_key, "file-meta", source_id, bytes(existing["nonce"]), bytes(existing["ciphertext"]))
                    current_meta = _normalized_file_metadata(current_meta)
                    current_clear = _decrypt_blob(current_key, source_id, store.blob_dir / str(existing["blob_name"]))
                    if current_meta == metadata and hmac.compare_digest(hashlib.sha256(current_clear).digest(), hashlib.sha256(clear).digest()):
                        stats["duplicates_skipped"] += 1
                        del current_clear, clear
                        continue
                    if collision == "skip":
                        stats["collisions_skipped"] += 1
                        del current_clear, clear
                        continue
                    if collision == "replace":
                        old_blob_name = str(existing["blob_name"])
                        stats["collisions_replaced"] += 1
                    else:
                        target_id = uuid.uuid4().hex
                        stats["collisions_duplicated"] += 1
                    del current_clear
                blob_name = f"{target_id}-{secrets.token_hex(4)}.cvblob"
                blob_nonce = secrets.token_bytes(12)
                encrypted_blob = BLOB_MAGIC + blob_nonce + AESGCM(current_key).encrypt(blob_nonce, clear, VaultStore._aad("file-data", target_id))
                del clear
                temp_blob = merge_root / blob_name
                with temp_blob.open("xb") as handle:
                    restrict(temp_blob, 0o600)
                    handle.write(encrypted_blob)
                    handle.flush()
                    os.fsync(handle.fileno())
                del encrypted_blob
                meta_nonce, meta_ciphertext = VaultStore._encrypt_json(current_key, "file-meta", target_id, metadata)
                file_plans.append({
                    "id": target_id,
                    "nonce": meta_nonce,
                    "ciphertext": meta_ciphertext,
                    "blob_name": blob_name,
                    "encrypted_size": temp_blob.stat().st_size,
                    "created": float(row["created"]),
                    "updated": float(row["updated"]),
                    "temp_blob": temp_blob,
                    "old_blob_name": old_blob_name,
                })
            installed_blobs: list[Path] = []
            try:
                for plan in file_plans:
                    final = store.blob_dir / str(plan["blob_name"])
                    os.replace(plan["temp_blob"], final)
                    installed_blobs.append(final)
                current.execute("BEGIN IMMEDIATE")
                for item_id, kind, nonce, ciphertext, created, updated in item_plans:
                    current.execute(
                        "INSERT INTO items(id,kind,nonce,ciphertext,created,updated) VALUES(?,?,?,?,?,?) "
                        "ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,nonce=excluded.nonce,ciphertext=excluded.ciphertext,created=excluded.created,updated=excluded.updated",
                        (item_id, kind, sqlite3.Binary(nonce), sqlite3.Binary(ciphertext), created, updated),
                    )
                for plan in file_plans:
                    current.execute(
                        "INSERT INTO files(id,nonce,ciphertext,blob_name,encrypted_size,created,updated) VALUES(?,?,?,?,?,?,?) "
                        "ON CONFLICT(id) DO UPDATE SET nonce=excluded.nonce,ciphertext=excluded.ciphertext,blob_name=excluded.blob_name,encrypted_size=excluded.encrypted_size,created=excluded.created,updated=excluded.updated",
                        (
                            plan["id"], sqlite3.Binary(plan["nonce"]), sqlite3.Binary(plan["ciphertext"]),
                            plan["blob_name"], plan["encrypted_size"], plan["created"], plan["updated"],
                        ),
                    )
                current.commit()
            except Exception:
                current.rollback()
                for path in installed_blobs:
                    path.unlink(missing_ok=True)
                raise
            for plan in file_plans:
                old_name = plan.get("old_blob_name")
                if old_name and old_name != plan["blob_name"]:
                    (store.blob_dir / str(old_name)).unlink(missing_ok=True)
        stats["items_imported"] = len(item_plans)
        stats["documents_imported"] = len(file_plans)
        stats["ok"] = True
        stats["counts"] = store.counts()
        return stats
    finally:
        shutil.rmtree(merge_root, ignore_errors=True)


def _write_private(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    temp = path.with_name("." + path.name + ".tmp-" + secrets.token_hex(4))
    with temp.open("xb") as handle:
        restrict(temp, 0o600)
        handle.write(data)
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(temp, path)


def _chmod_vault_tree(root: Path) -> None:
    for path in [root, *root.rglob("*")]:
        if path.is_dir():
            restrict(path, 0o700)
        elif path.is_file():
            restrict(path, 0o600)


def _prune_rollback_directories(root: Path) -> None:
    if not root.is_dir():
        return
    directories = sorted((path for path in root.iterdir() if path.is_dir()), key=lambda path: path.name, reverse=True)
    for path in directories[RECOVERY_KEEP_ROLLBACKS:]:
        shutil.rmtree(path, ignore_errors=True)


def replace_current_vault(store: VaultStore, stage_dir: Path, backup_key: bytes) -> dict[str, Any]:
    verify_vault_tree(stage_dir / DB_NAME, stage_dir / "blobs", backup_key, manifest=None)
    stamp = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())
    recovery_root = store.data_dir / "recovery"
    backup_dir = recovery_root / "backups"
    rollback_root = recovery_root / "rollbacks"
    backup_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
    rollback_root.mkdir(parents=True, exist_ok=True, mode=0o700)
    pre_restore_backup = backup_dir / f"pre-replace-{stamp}.zip"
    _write_private(pre_restore_backup, store.backup_zip())
    replace_root = recovery_root / ("replace-" + uuid.uuid4().hex)
    replace_root.mkdir(parents=True, mode=0o700)
    shutil.copy2(stage_dir / DB_NAME, replace_root / DB_NAME)
    shutil.copytree(stage_dir / "blobs", replace_root / "blobs")
    _chmod_vault_tree(replace_root)
    rollback_dir = rollback_root / stamp
    rollback_dir.mkdir(parents=True, mode=0o700)
    moved_old: list[tuple[Path, Path]] = []
    installed_new: list[Path] = []
    try:
        with store.lock:
            with store._connect() as db:
                db.execute("PRAGMA wal_checkpoint(FULL)")
            for current_path in (store.db_path, store.db_path.with_name(DB_NAME + "-wal"), store.db_path.with_name(DB_NAME + "-shm"), store.blob_dir):
                if current_path.exists():
                    destination = rollback_dir / current_path.name
                    os.replace(current_path, destination)
                    moved_old.append((current_path, destination))
            os.replace(replace_root / DB_NAME, store.db_path)
            installed_new.append(store.db_path)
            os.replace(replace_root / "blobs", store.blob_dir)
            installed_new.append(store.blob_dir)
            _chmod_vault_tree(store.data_dir)
            verify_vault_tree(store.db_path, store.blob_dir, backup_key, manifest=None)
    except Exception:
        for path in reversed(installed_new):
            if path.is_dir():
                shutil.rmtree(path, ignore_errors=True)
            else:
                path.unlink(missing_ok=True)
        for original, saved in reversed(moved_old):
            if saved.exists():
                os.replace(saved, original)
        _chmod_vault_tree(store.data_dir)
        raise
    finally:
        shutil.rmtree(replace_root, ignore_errors=True)
    _prune_rollback_directories(rollback_root)
    return {
        "ok": True,
        "requires_unlock": True,
        "pre_restore_backup": pre_restore_backup.name,
        "rollback_id": stamp,
    }

def limited_text(value: Any, maximum: int, field: str) -> str:
    text = "" if value is None else str(value)
    if len(text) > maximum:
        raise VaultError(f"{field.capitalize()} is too long.", code="field_too_long")
    return text


def sanitize_filename(value: Any) -> str:
    name = Path(str(value or "document")).name.replace("\x00", "").strip()
    if not name:
        name = "document"
    return name[:180]


def validate_file_signature(mime: str, data: bytes) -> None:
    valid = False
    if mime == "image/jpeg":
        valid = len(data) >= 3 and data[:3] == b"\xff\xd8\xff"
    elif mime == "image/png":
        valid = data.startswith(b"\x89PNG\r\n\x1a\n")
    elif mime == "image/webp":
        valid = len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    elif mime == "application/pdf":
        valid = data.startswith(b"%PDF-")
    if not valid:
        raise VaultError("The document contents do not match the selected file type.", code="invalid_file_signature")


def validate_item_payload(kind: str, payload: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise VaultError("Item payload must be an object.", code="invalid_payload")
    common = {
        "title": limited_text(payload.get("title", ""), 200, "title").strip() or "Untitled",
        "tags": limited_text(payload.get("tags", ""), 500, "tags"),
        "favorite": bool(payload.get("favorite", False)),
    }
    if kind == "password":
        common.update(
            {
                "username": limited_text(payload.get("username", ""), 500, "username"),
                "password": limited_text(payload.get("password", ""), 4096, "password"),
                "url": limited_text(payload.get("url", ""), 2048, "url"),
                "notes": limited_text(payload.get("notes", ""), 50_000, "notes"),
            }
        )
    else:
        common.update({"body": limited_text(payload.get("body", ""), 100_000, "note")})
    return common


class VaultHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, server_address: tuple[str, int], handler: type[BaseHTTPRequestHandler], app: "VaultApp", bind_and_activate: bool = True) -> None:
        self.app = app
        super().__init__(server_address, handler, bind_and_activate=bind_and_activate)


class VaultApp:
    def __init__(self, data_dir: Path) -> None:
        self.store = VaultStore(data_dir)
        self.sessions: dict[str, Session] = {}
        self.session_lock = threading.RLock()
        self.recovery_sessions: dict[str, RecoverySession] = {}
        self.recovery_lock = threading.RLock()
        self.recovery_root = data_dir / "recovery"
        self.upload_root = self.recovery_root / "uploads"
        self.work_root = self.recovery_root / "work"
        self.upload_root.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.work_root.mkdir(parents=True, exist_ok=True, mode=0o700)
        restrict(self.recovery_root, 0o700)
        restrict(self.upload_root, 0o700)
        restrict(self.work_root, 0o700)
        self._cleanup_abandoned_recovery_files()
        self.last_request = time.monotonic()
        self.failed_unlocks = 0
        self.blocked_until = 0.0
        self.server: VaultHTTPServer | None = None
        self.stop_event = threading.Event()

    def _cleanup_abandoned_recovery_files(self) -> None:
        cutoff = time.time() - 24 * 3600
        for root in (self.upload_root, self.work_root):
            for path in root.iterdir():
                try:
                    if path.stat().st_mtime >= cutoff:
                        continue
                    if path.is_dir():
                        shutil.rmtree(path, ignore_errors=True)
                    else:
                        path.unlink(missing_ok=True)
                except OSError:
                    continue

    def touch_request(self) -> None:
        self.last_request = time.monotonic()

    def create_session(self, key: bytes) -> Session:
        timeout = self.store.session_timeout()
        now = time.monotonic()
        session = Session(
            token=secrets.token_urlsafe(32),
            key=bytearray(key),
            created=now,
            last_seen=now,
            expires_at=now + timeout,
        )
        with self.session_lock:
            self.sessions[session.token] = session
        return session

    def get_session(self, token: str | None, touch: bool = True) -> Session:
        if not token:
            raise VaultError("Vault is locked.", HTTPStatus.UNAUTHORIZED, "locked")
        now = time.monotonic()
        with self.session_lock:
            session = self.sessions.get(token)
            if session is None:
                raise VaultError("Vault session is invalid.", HTTPStatus.UNAUTHORIZED, "invalid_session")
            if now >= session.expires_at:
                self.sessions.pop(token, None)
                session.wipe()
                if not self.sessions:
                    self.wipe_recoveries()
                raise VaultError("Vault session expired.", HTTPStatus.UNAUTHORIZED, "session_expired")
            if touch:
                timeout = self.store.session_timeout()
                session.last_seen = now
                session.expires_at = now + timeout
            return session

    def lock_session(self, token: str | None) -> None:
        if not token:
            return
        with self.session_lock:
            session = self.sessions.pop(token, None)
            empty = not self.sessions
        if session:
            session.wipe()
        if empty:
            self.wipe_recoveries()

    def clean_sessions(self) -> None:
        now = time.monotonic()
        expired: list[Session] = []
        with self.session_lock:
            for token, session in list(self.sessions.items()):
                if now >= session.expires_at:
                    expired.append(self.sessions.pop(token))
            empty = not self.sessions
        for session in expired:
            session.wipe()
        if empty and expired:
            self.wipe_recoveries()

    def session_count(self) -> int:
        self.clean_sessions()
        with self.session_lock:
            return len(self.sessions)

    def create_recovery(self, archive_path: Path, archive_sha256: str, archive_size: int) -> RecoverySession:
        now = time.monotonic()
        recovery = RecoverySession(
            token=secrets.token_urlsafe(24),
            archive_path=archive_path,
            archive_sha256=archive_sha256,
            archive_size=archive_size,
            created=now,
            expires_at=now + RECOVERY_TTL_SECONDS,
        )
        with self.recovery_lock:
            self.recovery_sessions[recovery.token] = recovery
        return recovery

    def get_recovery(self, token: str) -> RecoverySession:
        if not token:
            raise VaultError("Recovery session is missing.", HTTPStatus.NOT_FOUND, "recovery_missing")
        with self.recovery_lock:
            recovery = self.recovery_sessions.get(token)
            if recovery is None:
                raise VaultError("Recovery session is invalid or expired.", HTTPStatus.NOT_FOUND, "recovery_missing")
            if time.monotonic() >= recovery.expires_at:
                self.recovery_sessions.pop(token, None)
                recovery.wipe()
                raise VaultError("Recovery session expired.", HTTPStatus.GONE, "recovery_expired")
            recovery.expires_at = time.monotonic() + RECOVERY_TTL_SECONDS
            return recovery

    def cancel_recovery(self, token: str) -> None:
        with self.recovery_lock:
            recovery = self.recovery_sessions.pop(token, None)
        if recovery:
            recovery.wipe()

    def clean_recoveries(self) -> None:
        now = time.monotonic()
        expired: list[RecoverySession] = []
        with self.recovery_lock:
            for token, recovery in list(self.recovery_sessions.items()):
                if now >= recovery.expires_at:
                    expired.append(self.recovery_sessions.pop(token))
        for recovery in expired:
            recovery.wipe()

    def wipe_recoveries(self) -> None:
        with self.recovery_lock:
            recoveries = list(self.recovery_sessions.values())
            self.recovery_sessions.clear()
        for recovery in recoveries:
            recovery.wipe()

    def wipe_all(self) -> None:
        with self.session_lock:
            sessions = list(self.sessions.values())
            self.sessions.clear()
        for session in sessions:
            session.wipe()
        self.wipe_recoveries()

    def monitor(self) -> None:
        while not self.stop_event.wait(20):
            self.clean_sessions()
            self.clean_recoveries()
            if self.session_count() == 0 and time.monotonic() - self.last_request > 900:
                server = self.server
                if server:
                    threading.Thread(target=server.shutdown, daemon=True).start()
                return


class Handler(BaseHTTPRequestHandler):
    server_version = "BothyVault/1"
    sys_version = ""

    @property
    def app(self) -> VaultApp:
        return self.server.app  # type: ignore[attr-defined]

    def log_message(self, _format: str, *_args: Any) -> None:
        return

    def _origin(self) -> str:
        return self.headers.get("Origin", "")

    def _check_origin(self) -> None:
        origin = self._origin()
        if origin and origin not in ALLOWED_ORIGINS:
            raise VaultError("Vault API is local-only.", HTTPStatus.FORBIDDEN, "origin_denied")

    def _cors(self) -> None:
        origin = self._origin()
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Vault-Session")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
            self.send_header("Access-Control-Max-Age", "600")

    def _send_json(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        self.wfile.write(body)

    def _send_binary(self, status: int, body: bytes, content_type: str, filename: str | None = None, inline: bool = False) -> None:
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        if filename:
            disposition = "inline" if inline else "attachment"
            ascii_name = filename.encode("ascii", "ignore").decode("ascii") or "document"
            encoded = quote(filename, safe="")
            self.send_header("Content-Disposition", f'{disposition}; filename="{ascii_name}"; filename*=UTF-8\'\'{encoded}')
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict[str, Any]:
        raw_length = self.headers.get("Content-Length")
        try:
            length = int(raw_length or "0")
        except ValueError as exc:
            raise VaultError("Invalid content length.") from exc
        if length <= 0:
            return {}
        if length > MAX_JSON_BYTES:
            raise VaultError("Request is too large.", HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "request_too_large")
        raw = self.rfile.read(length)
        try:
            payload = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise VaultError("Request body is not valid JSON.", code="invalid_json") from exc
        if not isinstance(payload, dict):
            raise VaultError("Request body must be an object.", code="invalid_json")
        return payload

    def _read_binary_to_path(self, destination: Path, maximum: int) -> tuple[int, str]:
        raw_length = self.headers.get("Content-Length")
        try:
            length = int(raw_length or "0")
        except ValueError as exc:
            raise VaultError("Invalid content length.", code="invalid_content_length") from exc
        if length <= 0:
            raise VaultError("Select an encrypted backup ZIP.", code="empty_backup")
        if length > maximum:
            raise VaultError("Backup exceeds the 512 MB recovery limit.", HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "backup_too_large")
        destination.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        temp = destination.with_name("." + destination.name + ".tmp")
        digest = hashlib.sha256()
        remaining = length
        try:
            with temp.open("xb") as handle:
                restrict(temp, 0o600)
                while remaining:
                    chunk = self.rfile.read(min(1024 * 1024, remaining))
                    if not chunk:
                        raise VaultError("Backup upload was truncated.", code="truncated_backup_upload")
                    handle.write(chunk)
                    digest.update(chunk)
                    remaining -= len(chunk)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temp, destination)
        except Exception:
            temp.unlink(missing_ok=True)
            destination.unlink(missing_ok=True)
            raise
        return length, digest.hexdigest()

    def _token(self) -> str | None:
        value = self.headers.get("X-Vault-Session", "").strip()
        return value or None

    def _session(self) -> Session:
        return self.app.get_session(self._token())

    def _key(self) -> bytes:
        return bytes(self._session().key)

    def _path(self) -> tuple[str, list[str]]:
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        parts = [part for part in path.split("/") if part]
        return path, parts

    def do_OPTIONS(self) -> None:
        try:
            self._check_origin()
            self.send_response(HTTPStatus.NO_CONTENT)
            self._cors()
            self.send_header("Content-Length", "0")
            self.end_headers()
        except VaultError as exc:
            self._send_json(exc.status, {"ok": False, "error": str(exc), "code": exc.code})

    def do_GET(self) -> None:
        self._dispatch("GET")

    def do_POST(self) -> None:
        self._dispatch("POST")

    def do_PUT(self) -> None:
        self._dispatch("PUT")

    def do_DELETE(self) -> None:
        self._dispatch("DELETE")

    def _dispatch(self, method: str) -> None:
        self.app.touch_request()
        try:
            self._check_origin()
            path, parts = self._path()
            if not path.startswith(API_PREFIX):
                raise VaultError("Not found.", HTTPStatus.NOT_FOUND, "not_found")
            route = parts[1:] if parts and parts[0] == "api" else []
            if method == "GET" and route == ["health"]:
                self._send_json(HTTPStatus.OK, {"ok": True, "version": APP_VERSION})
                return
            if method == "GET" and route == ["status"]:
                session = None
                try:
                    session = self.app.get_session(self._token(), touch=False)
                except VaultError:
                    session = None
                self._send_json(
                    HTTPStatus.OK,
                    {
                        "ok": True,
                        "initialized": self.app.store.initialized(),
                        "unlocked": session is not None,
                        "counts": self.app.store.counts(),
                        "session_timeout": self.app.store.session_timeout(),
                        "max_file_bytes": MAX_FILE_BYTES,
                        "max_backup_bytes": MAX_BACKUP_BYTES,
                        "backup_format_version": BACKUP_FORMAT_VERSION,
                        "local_only": True,
                        "version": APP_VERSION,
                    },
                )
                return
            if method == "POST" and route == ["setup"]:
                payload = self._read_json()
                password = str(payload.get("password") or "")
                confirm = str(payload.get("confirm") or "")
                if password != confirm:
                    raise VaultError("Master passphrases do not match.", code="password_mismatch")
                timeout = int(payload.get("timeout") or DEFAULT_TIMEOUT)
                key = self.app.store.setup(password, timeout)
                session = self.app.create_session(key)
                self._send_json(
                    HTTPStatus.CREATED,
                    {
                        "ok": True,
                        "token": session.token,
                        "expires_in": self.app.store.session_timeout(),
                    },
                )
                return
            if method == "POST" and route == ["unlock"]:
                now = time.monotonic()
                if now < self.app.blocked_until:
                    retry = max(1, int(self.app.blocked_until - now + 0.999))
                    raise VaultError(f"Too many attempts. Try again in {retry} seconds.", HTTPStatus.TOO_MANY_REQUESTS, "rate_limited")
                payload = self._read_json()
                try:
                    key = self.app.store.unlock(str(payload.get("password") or ""))
                except VaultError:
                    self.app.failed_unlocks += 1
                    delay = min(30, 2 ** max(0, self.app.failed_unlocks - 4)) if self.app.failed_unlocks >= 5 else 0
                    self.app.blocked_until = time.monotonic() + delay
                    raise
                self.app.failed_unlocks = 0
                self.app.blocked_until = 0.0
                session = self.app.create_session(key)
                self._send_json(
                    HTTPStatus.OK,
                    {
                        "ok": True,
                        "token": session.token,
                        "expires_in": self.app.store.session_timeout(),
                    },
                )
                return
            if method == "POST" and route == ["lock"]:
                self.app.lock_session(self._token())
                self._send_json(HTTPStatus.OK, {"ok": True})
                return
            if method == "GET" and route == ["session"]:
                session = self._session()
                self._send_json(HTTPStatus.OK, {"ok": True, "expires_in": max(0, int(session.expires_at - time.monotonic()))})
                return
            if method == "PUT" and route == ["settings"]:
                self._session()
                payload = self._read_json()
                seconds = self.app.store.set_session_timeout(int(payload.get("session_timeout") or DEFAULT_TIMEOUT))
                self._send_json(HTTPStatus.OK, {"ok": True, "session_timeout": seconds})
                return
            if method == "GET" and route == ["security"]:
                self._session()
                self._send_json(
                    HTTPStatus.OK,
                    {
                        "ok": True,
                        "version": APP_VERSION,
                        "backup_format": BACKUP_FORMAT,
                        "backup_format_version": BACKUP_FORMAT_VERSION,
                        "algorithms": {
                            "key_derivation": "Argon2id",
                            "argon_time_cost": ARGON_TIME_COST,
                            "argon_memory_kib": ARGON_MEMORY_COST,
                            "argon_parallelism": ARGON_PARALLELISM,
                            "key_separation": "HKDF-SHA256",
                            "record_encryption": "AES-256-GCM",
                            "nonce_bytes": 12,
                        },
                        "session_keys": "memory_only",
                        "local_only": True,
                    },
                )
                return
            if method == "POST" and route == ["integrity"]:
                key = self._key()
                result = self.app.store.integrity_check(key)
                self._send_json(HTTPStatus.OK, {"ok": True, "integrity": result})
                return
            if method == "POST" and route == ["recovery", "upload"]:
                self._session()
                upload_name = "upload-" + uuid.uuid4().hex + ".zip"
                upload_path = self.app.upload_root / upload_name
                size, digest = self._read_binary_to_path(upload_path, MAX_BACKUP_BYTES)
                recovery = self.app.create_recovery(upload_path, digest, size)
                self._send_json(
                    HTTPStatus.CREATED,
                    {
                        "ok": True,
                        "recovery_token": recovery.token,
                        "archive_size": size,
                        "archive_sha256": digest,
                        "expires_in": RECOVERY_TTL_SECONDS,
                    },
                )
                return
            if method == "POST" and route == ["recovery", "inspect"]:
                self._session()
                payload = self._read_json()
                recovery = self.app.get_recovery(str(payload.get("recovery_token") or ""))
                stage_dir = self.app.work_root / recovery.token
                if recovery.stage_dir is not None:
                    shutil.rmtree(recovery.stage_dir, ignore_errors=True)
                preview, key = inspect_backup_archive(
                    recovery.archive_path, stage_dir, str(payload.get("password") or ""),
                    recovery.archive_sha256, recovery.archive_size,
                )
                if recovery.key is not None:
                    for index in range(len(recovery.key)):
                        recovery.key[index] = 0
                recovery.key = bytearray(key)
                recovery.stage_dir = stage_dir
                recovery.preview = preview
                self._send_json(HTTPStatus.OK, {"ok": True, "preview": preview, "expires_in": RECOVERY_TTL_SECONDS})
                return
            if method == "POST" and route == ["recovery", "apply"]:
                current_session = self._session()
                payload = self._read_json()
                token = str(payload.get("recovery_token") or "")
                recovery = self.app.get_recovery(token)
                if recovery.stage_dir is None or recovery.key is None or recovery.preview is None:
                    raise VaultError("Inspect the backup before applying it.", code="recovery_not_inspected")
                mode = str(payload.get("mode") or "merge")
                if mode == "merge":
                    result = merge_backup_into_current(
                        self.app.store, bytes(current_session.key), recovery.stage_dir, bytes(recovery.key),
                        str(payload.get("collision") or "duplicate"),
                    )
                    self.app.cancel_recovery(token)
                    self._send_json(HTTPStatus.OK, {"ok": True, "mode": "merge", "result": result})
                    return
                if mode == "replace":
                    if str(payload.get("confirmation") or "") != "REPLACE":
                        raise VaultError("Type REPLACE to confirm full vault replacement.", code="replace_confirmation_required")
                    result = replace_current_vault(self.app.store, recovery.stage_dir, bytes(recovery.key))
                    response = {"ok": True, "mode": "replace", "result": result}
                    self.app.wipe_all()
                    self._send_json(HTTPStatus.OK, response)
                    return
                raise VaultError("Choose merge or replace.", code="invalid_recovery_mode")
            if method == "DELETE" and len(route) == 2 and route[0] == "recovery":
                self._session()
                self.app.cancel_recovery(route[1])
                self._send_json(HTTPStatus.OK, {"ok": True})
                return
            if route and route[0] == "items":
                self._handle_items(method, route)
                return
            if route and route[0] == "files":
                self._handle_files(method, route)
                return
            if method == "GET" and route == ["backup"]:
                self._session()
                body = self.app.store.backup_zip()
                stamp = time.strftime("%Y%m%d-%H%M%S")
                self._send_binary(HTTPStatus.OK, body, "application/zip", f"bothy-vault-backup-{stamp}.zip")
                return
            raise VaultError("Not found.", HTTPStatus.NOT_FOUND, "not_found")
        except VaultError as exc:
            self._send_json(exc.status, {"ok": False, "error": str(exc), "code": exc.code})
        except ConnectionError:
            return
        except Exception as exc:
            print(f"vault-api internal error: {type(exc).__name__}", file=sys.stderr, flush=True)
            self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": "Internal vault error.", "code": "internal_error"})

    def _handle_items(self, method: str, route: list[str]) -> None:
        key = self._key()
        if method == "GET" and route == ["items"]:
            self._send_json(HTTPStatus.OK, {"ok": True, "items": self.app.store.list_items(key)})
            return
        if method == "POST" and route == ["items"]:
            payload = self._read_json()
            kind = str(payload.get("kind") or "")
            item = self.app.store.save_item(key, kind, payload.get("payload") if isinstance(payload.get("payload"), dict) else {})
            self._send_json(HTTPStatus.CREATED, {"ok": True, "item": item})
            return
        if len(route) == 2:
            item_id = route[1]
            if method == "GET":
                self._send_json(HTTPStatus.OK, {"ok": True, "item": self.app.store.get_item(key, item_id)})
                return
            if method == "PUT":
                payload = self._read_json()
                kind = str(payload.get("kind") or "")
                item = self.app.store.save_item(key, kind, payload.get("payload") if isinstance(payload.get("payload"), dict) else {}, item_id=item_id)
                self._send_json(HTTPStatus.OK, {"ok": True, "item": item})
                return
            if method == "DELETE":
                self.app.store.delete_item(item_id)
                self._send_json(HTTPStatus.OK, {"ok": True})
                return
        raise VaultError("Not found.", HTTPStatus.NOT_FOUND, "not_found")

    def _handle_files(self, method: str, route: list[str]) -> None:
        key = self._key()
        if method == "GET" and route == ["files"]:
            self._send_json(HTTPStatus.OK, {"ok": True, "files": self.app.store.list_files(key)})
            return
        if method == "POST" and route == ["files"]:
            payload = self._read_json()
            encoded = str(payload.get("data") or "")
            try:
                data = base64.b64decode(encoded, validate=True)
            except (binascii.Error, ValueError) as exc:
                raise VaultError("Document data is not valid base64.", code="invalid_file_data") from exc
            item = self.app.store.add_file(
                key,
                name=str(payload.get("name") or "document"),
                mime=str(payload.get("mime") or "application/octet-stream"),
                data=data,
                notes=str(payload.get("notes") or ""),
                tags=str(payload.get("tags") or ""),
            )
            self._send_json(HTTPStatus.CREATED, {"ok": True, "file": item})
            return
        if len(route) >= 2:
            file_id = route[1]
            if method == "GET" and len(route) == 3 and route[2] == "content":
                metadata, body = self.app.store.get_file_content(key, file_id)
                self._send_binary(
                    HTTPStatus.OK,
                    body,
                    str(metadata.get("mime") or "application/octet-stream"),
                    str(metadata.get("name") or "document"),
                    inline=True,
                )
                return
            if method == "PUT" and len(route) == 2:
                item = self.app.store.update_file_metadata(key, file_id, self._read_json())
                self._send_json(HTTPStatus.OK, {"ok": True, "file": item})
                return
            if method == "DELETE" and len(route) == 2:
                self.app.store.delete_file(file_id)
                self._send_json(HTTPStatus.OK, {"ok": True})
                return
        raise VaultError("Not found.", HTTPStatus.NOT_FOUND, "not_found")


def socket_activated_server(app: VaultApp, host: str, port: int) -> VaultHTTPServer:
    listen_pid = int(os.environ.get("LISTEN_PID", "0") or "0")
    listen_fds = int(os.environ.get("LISTEN_FDS", "0") or "0")
    if listen_pid == os.getpid() and listen_fds >= 1:
        inherited = socket.fromfd(3, socket.AF_INET, socket.SOCK_STREAM)
        server = VaultHTTPServer((host, port), Handler, app, bind_and_activate=False)
        server.socket = inherited
        server.server_address = inherited.getsockname()
        return server
    return VaultHTTPServer((host, port), Handler, app)


def run_self_test() -> int:
    expected_raw = "fdad174c419627ad37eabcd8ed8593cd59194afbdb530aa184b7f98091b0c726"
    expected_encryption = "37e3c311c9c60ce1f6222f4ee828410d16ee6840a9ef1fee7361ecd147802617"
    expected_verifier = "67ce86083236756fb8bd26658b4ab5f4f89b6e99362d0369747616d7b621f139"
    expected_ciphertext = "3f91ec7e30e96cd2bf197c3d4e3c3a7e9013032e6fa724c5c78f87042a3b265f6150f494185966a8aa035078e61f73"
    password = "correct horse battery staple"
    salt = bytes.fromhex("00112233445566778899aabbccddeeff")
    raw = VaultStore._derive_raw(password, salt)
    if raw.hex() != expected_raw:
        raise RuntimeError("Argon2id test vector failed")
    encryption = VaultStore._expand(raw, b"bothy-vault-encryption-v1")
    verifier = VaultStore._expand(raw, b"bothy-vault-verifier-v1")
    if encryption.hex() != expected_encryption or verifier.hex() != expected_verifier:
        raise RuntimeError("HKDF test vector failed")
    vector_key = bytes.fromhex("000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f")
    vector_nonce = bytes.fromhex("101112131415161718191a1b")
    vector_aad = b"bothy-vault:test:v1:vector"
    vector_plain = b"Bothy Vault AES-GCM test vector"
    vector_cipher = AESGCM(vector_key).encrypt(vector_nonce, vector_plain, vector_aad)
    if vector_cipher.hex() != expected_ciphertext:
        raise RuntimeError("AES-GCM test vector failed")
    with tempfile.TemporaryDirectory(prefix="bothy-vault-self-test-") as temporary:
        root = Path(temporary)
        source = VaultStore(root / "source")
        source_key = source.setup("source vault passphrase", 600)
        source.save_item(source_key, "password", {"title": "Vector", "username": "user", "password": "secret"})
        source.add_file(source_key, "vector.pdf", "application/pdf", b"%PDF-1.4\n%%EOF\n", "", "")
        archive_path = root / "backup.zip"
        archive_path.write_bytes(source.backup_zip())
        stage = root / "stage"
        preview, backup_key = inspect_backup_archive(archive_path, stage, "source vault passphrase", sha256_path(archive_path), archive_path.stat().st_size)
        if preview.get("passwords") != 1 or preview.get("documents") != 1 or preview.get("format_version") != 2:
            raise RuntimeError("Backup inspection self-test failed")
        try:
            inspect_backup_archive(archive_path, root / "wrong", "wrong passphrase", sha256_path(archive_path), archive_path.stat().st_size)
        except VaultError as exc:
            if exc.code != "wrong_backup_password":
                raise
        else:
            raise RuntimeError("Wrong backup passphrase was accepted")
        target = VaultStore(root / "target")
        target_key = target.setup("target vault passphrase", 600)
        summary = merge_backup_into_current(target, target_key, stage, backup_key, "duplicate")
        if summary.get("items_imported") != 1 or summary.get("documents_imported") != 1:
            raise RuntimeError("Backup merge self-test failed")
        if target.counts() != {"passwords": 1, "notes": 0, "files": 1}:
            raise RuntimeError("Backup merge counts failed")
    print("Bothy Vault cryptographic, backup, restore-drill and merge self-tests passed.")
    return 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--data-dir", type=Path, default=Path("/var/lib/bothy-vault"))
    parser.add_argument("--self-test", action="store_true")
    return parser.parse_args()


def main() -> int:
    os.umask(0o077)
    args = parse_args()
    if args.self_test:
        return run_self_test()
    app = VaultApp(args.data_dir)
    server = socket_activated_server(app, args.host, args.port)
    app.server = server

    def stop(_signum: int, _frame: Any) -> None:
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    monitor = threading.Thread(target=app.monitor, daemon=True)
    monitor.start()
    print(f"Bothy Secure Vault API {APP_VERSION} listening on {server.server_address}", flush=True)
    try:
        server.serve_forever(poll_interval=0.5)
    finally:
        app.stop_event.set()
        app.wipe_all()
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
