#!/usr/bin/env python3
# BOTHY_RELEASE2A_GATEWAY_GUARD_V1
# BOTHY_RELEASE4B_TRANSLATOR_RELIABILITY_V1
"""Bothy Translator Offline v2 API.

The service is intentionally standard-library only. Fixed phrasebook translations
remain available even when the optional CTranslate2 runtime or model packages are
not installed. Free-text translation is delegated to one persistent worker process
that holds only the currently selected direct or English-pivot route in memory.
"""
from __future__ import annotations

import hashlib
import hmac
import importlib.util
import json
import os
import queue
import re
import select
import signal
import sqlite3
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unicodedata
import uuid
from dataclasses import dataclass
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable
from urllib.parse import parse_qs, urlparse

PACK_LOCK = threading.Lock()
PACK_JOB: dict[str, Any] = {}
PACK_PLAN: list = []


def run_pack_job(group: str, phase: str, plan: list) -> None:
    global PACK_PLAN
    try:
        if phase == "estimating":
            plan, size = model_manager.estimate_missing(group)
            with PACK_LOCK:
                PACK_PLAN = plan
                PACK_JOB.update(state="estimated", total=len(plan), bytes=size)
            return
        for count, (pair, entry) in enumerate(plan, 1):
            with PACK_LOCK:
                PACK_JOB["direction"] = " → ".join(pair).upper()
            model_manager.install_missing(pair, entry)
            with PACK_LOCK:
                PACK_JOB["completed"] = count
        with PACK_LOCK:
            PACK_JOB["state"] = "complete"
    except (Exception, SystemExit) as exc:
        log(f"Language pack {phase} failed: {exc}")
        with PACK_LOCK:
            PACK_JOB.update(state="error", error=str(exc))


def pack_action(action: str, payload: dict) -> dict:
    with PACK_LOCK:
        if action == "status":
            return {"ok": True, "job": dict(PACK_JOB)}
        if PACK_JOB.get("state") in {"estimating", "downloading"}:
            raise RequestError(HTTPStatus.CONFLICT, "A language pack operation is already running.")
        if action == "estimate":
            group = payload.get("group")
            if group not in ("core", "all"):
                raise RequestError(HTTPStatus.BAD_REQUEST, "Unknown language pack group.")
            PACK_JOB.clear()
            PACK_JOB.update(id=uuid.uuid4().hex, group=group, state="estimating", completed=0)
            plan = []
        elif action == "download":
            if PACK_JOB.get("state") != "estimated" or payload.get("id") != PACK_JOB.get("id") or not PACK_PLAN:
                raise RequestError(HTTPStatus.CONFLICT, "Check the download size first.")
            group = PACK_JOB["group"]
            plan = PACK_PLAN
            PACK_JOB.update(state="downloading", completed=0)
        else:
            raise RequestError(HTTPStatus.NOT_FOUND, "Unknown language pack action.")
        threading.Thread(target=run_pack_job, args=(group, PACK_JOB["state"], plan), daemon=True).start()
        return {"ok": True, "job": dict(PACK_JOB)}



import model_manager

VERSION = "2.1.0-release4b"
GATEWAY_MARKER = os.environ.get("BOTHY_GATEWAY_TOKEN", "")
CONFIG_PATH = Path(os.environ.get("BOTHY_TRANSLATOR_CONFIG", "/etc/bothy-translator/config.json"))
APP_ROOT = Path(__file__).resolve().parent

LANGUAGES: dict[str, dict[str, str]] = {
    "en": {"en": "English", "de": "Englisch", "speech": "en-US", "rtl": "0"},
    "zh": {"en": "Mandarin Chinese", "de": "Mandarin-Chinesisch", "speech": "zh-CN", "rtl": "0"},
    "hi": {"en": "Hindi", "de": "Hindi", "speech": "hi-IN", "rtl": "0"},
    "es": {"en": "Spanish", "de": "Spanisch", "speech": "es-ES", "rtl": "0"},
    "ar": {"en": "Standard Arabic", "de": "Hocharabisch", "speech": "ar", "rtl": "1"},
    "fr": {"en": "French", "de": "Französisch", "speech": "fr-FR", "rtl": "0"},
    "bn": {"en": "Bengali", "de": "Bengalisch", "speech": "bn-BD", "rtl": "0"},
    "pt": {"en": "Portuguese", "de": "Portugiesisch", "speech": "pt-PT", "rtl": "0"},
    "id": {"en": "Indonesian", "de": "Indonesisch", "speech": "id-ID", "rtl": "0"},
    "ur": {"en": "Urdu", "de": "Urdu", "speech": "ur-PK", "rtl": "1"},
    "de": {"en": "German", "de": "Deutsch", "speech": "de-DE", "rtl": "0"},
}
SUPPORTED = tuple(LANGUAGES)
DEFAULT_CONFIG: dict[str, Any] = {
    "bind": "127.0.0.1",
    "port": 8098,
    "max_chars": 1500,
    "free_text_enabled": True,
    "cache_enabled": False,
    "packages_dir": "/var/lib/bothy-translator/packages",
    "cache_db": "/var/lib/bothy-translator/cache.sqlite3",
    "phrasebook_path": "/etc/bothy-translator/phrasebook.json",
    "pivot_language": "en",
    "worker_idle_seconds": 300,
    "request_timeout_seconds": 120,
    "compute_type": "int8",
    "inter_threads": 1,
    "intra_threads": 2,
    "beam_size": 2,
    "max_batch_size": 8,
    "package_index_url": "https://raw.githubusercontent.com/argosopentech/argospm-index/main/index.json",
}

CONFIG: dict[str, Any] = {}
PHRASEBOOK: dict[str, Any] = {}
PHRASE_INDEX: dict[tuple[str, str], dict[str, Any]] = {}
BUSY = threading.Event()
CANCEL_EVENT = threading.Event()
TRANSLATE_LOCK = threading.BoundedSemaphore(1)
SERVER: ThreadingHTTPServer | None = None
WORKER: "WorkerManager | None" = None


def log(message: str) -> None:
    print(f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {message}", flush=True)


def load_config() -> dict[str, Any]:
    config = dict(DEFAULT_CONFIG)
    if CONFIG_PATH.is_file():
        try:
            loaded = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                config.update(loaded)
        except Exception as exc:
            log(f"WARNING: unable to read {CONFIG_PATH}: {exc}")
    env_map = {
        "BOTHY_TRANSLATOR_BIND": "bind",
        "BOTHY_TRANSLATOR_PORT": "port",
        "BOTHY_TRANSLATOR_PACKAGES": "packages_dir",
        "BOTHY_TRANSLATOR_MAX_CHARS": "max_chars",
        "BOTHY_TRANSLATOR_FREE_TEXT": "free_text_enabled",
        "BOTHY_TRANSLATOR_CACHE_ENABLED": "cache_enabled",
    }
    for env_name, key in env_map.items():
        value = os.environ.get(env_name)
        if value:
            config[key] = value
    for key in (
        "port", "max_chars", "worker_idle_seconds", "request_timeout_seconds",
        "inter_threads", "intra_threads", "beam_size", "max_batch_size",
    ):
        try:
            config[key] = int(config[key])
        except (TypeError, ValueError):
            config[key] = int(DEFAULT_CONFIG[key])
    config["bind"] = str(config.get("bind") or "0.0.0.0")
    for boolean_key, default_value in (("free_text_enabled", True), ("cache_enabled", False)):
        raw_value = config.get(boolean_key, default_value)
        if isinstance(raw_value, str):
            config[boolean_key] = raw_value.strip().casefold() not in {"0", "false", "no", "off", "disabled"}
        else:
            config[boolean_key] = bool(raw_value)
    config["packages_dir"] = str(config.get("packages_dir") or DEFAULT_CONFIG["packages_dir"])
    config["cache_db"] = str(config.get("cache_db") or DEFAULT_CONFIG["cache_db"])
    config["phrasebook_path"] = str(config.get("phrasebook_path") or DEFAULT_CONFIG["phrasebook_path"])
    config["pivot_language"] = str(config.get("pivot_language") or "en")
    config["compute_type"] = str(config.get("compute_type") or "int8")
    return config


def normalize_phrase(value: str) -> str:
    value = unicodedata.normalize("NFKC", value).casefold().strip()
    value = "".join(ch if ch.isalnum() else " " for ch in value)
    return " ".join(value.split())


def load_phrasebook() -> dict[str, Any]:
    path = Path(CONFIG["phrasebook_path"])
    if not path.is_file():
        raise FileNotFoundError(f"Phrasebook not found: {path}")
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not isinstance(data.get("phrases"), list):
        raise ValueError("Invalid phrasebook")
    PHRASE_INDEX.clear()
    for phrase in data["phrases"]:
        if not isinstance(phrase, dict):
            continue
        translations = phrase.get("translations")
        if not isinstance(translations, dict):
            continue
        for code, text in translations.items():
            if code in LANGUAGES and isinstance(text, str):
                PHRASE_INDEX[(code, normalize_phrase(text))] = phrase
    return data


def phrase_match(text: str, source: str) -> tuple[str, dict[str, Any]] | None:
    normalized = normalize_phrase(text)
    if not normalized:
        return None
    if source != "auto":
        phrase = PHRASE_INDEX.get((source, normalized))
        return (source, phrase) if phrase else None
    for code in SUPPORTED:
        phrase = PHRASE_INDEX.get((code, normalized))
        if phrase:
            return code, phrase
    return None


_LATIN_STOPWORDS: dict[str, set[str]] = {
    "en": {"the", "and", "is", "are", "you", "your", "where", "what", "please", "with", "this", "that", "have", "need"},
    "de": {"der", "die", "das", "und", "ist", "sind", "sie", "bitte", "wo", "was", "mit", "nicht", "haben", "brauche"},
    "es": {"el", "la", "los", "las", "y", "es", "está", "usted", "por", "favor", "dónde", "qué", "con", "tiene"},
    "fr": {"le", "la", "les", "et", "est", "vous", "votre", "où", "avec", "pas", "avez", "besoin", "veuillez"},
    "pt": {"o", "a", "os", "as", "e", "é", "você", "onde", "com", "não", "tem", "por", "favor", "preciso"},
    "id": {"yang", "dan", "ini", "itu", "anda", "saya", "di", "ke", "dengan", "tidak", "tolong", "apakah"},
}
_URDU_MARKERS = set("ٹڈڑںھہےگکچپژںئ")
_ARABIC_WORDS = {"من", "هل", "هذا", "هذه", "أين", "إلى", "لا", "نعم", "مساعدة", "الطريق"}
_URDU_WORDS = {"کیا", "یہ", "کہاں", "نہیں", "ہاں", "مجھے", "آپ", "براہ", "مدد", "راستہ"}


def detect_language(text: str) -> tuple[str, float, str]:
    sample = text[:1200]
    counts = {"zh": 0, "hi": 0, "bn": 0, "arabic": 0, "latin": 0}
    for ch in sample:
        code = ord(ch)
        if 0x4E00 <= code <= 0x9FFF or 0x3400 <= code <= 0x4DBF:
            counts["zh"] += 1
        elif 0x0900 <= code <= 0x097F:
            counts["hi"] += 1
        elif 0x0980 <= code <= 0x09FF:
            counts["bn"] += 1
        elif 0x0600 <= code <= 0x06FF or 0x0750 <= code <= 0x077F:
            counts["arabic"] += 1
        elif "LATIN" in unicodedata.name(ch, ""):
            counts["latin"] += 1
    total_letters = max(1, sum(counts.values()))
    for code in ("zh", "hi", "bn"):
        if counts[code] >= 2 and counts[code] / total_letters > 0.35:
            return code, min(0.99, 0.75 + counts[code] / max(10, total_letters)), "script"
    if counts["arabic"] >= 2 and counts["arabic"] / total_letters > 0.35:
        words = set(re.findall(r"[\u0600-\u06ff]+", sample))
        urdu_score = len(words & _URDU_WORDS) * 3 + sum(ch in _URDU_MARKERS for ch in sample)
        arabic_score = len(words & _ARABIC_WORDS) * 3
        if urdu_score > arabic_score + 1:
            return "ur", min(0.96, 0.70 + urdu_score / 30), "script+words"
        return "ar", min(0.96, 0.72 + arabic_score / 30), "script+words"

    words = re.findall(r"[A-Za-zÀ-ÖØ-öø-ÿ]+", sample.casefold())
    scores: dict[str, float] = {}
    for code, stopwords in _LATIN_STOPWORDS.items():
        score = sum(2.0 for word in words if word in stopwords)
        if code == "de":
            score += sum(0.7 for ch in sample if ch in "äöüßÄÖÜ")
        elif code == "es":
            score += sum(0.5 for ch in sample if ch in "¿¡ñÑ")
        elif code == "fr":
            score += sum(0.25 for ch in sample if ch in "àâçéèêëîïôùûüÿœÀÂÇÉÈÊËÎÏÔÙÛÜŸŒ")
        elif code == "pt":
            score += sum(0.3 for ch in sample if ch in "ãõçáàâéêíóôúÃÕÇÁÀÂÉÊÍÓÔÚ")
        scores[code] = score
    best = max(scores, key=scores.get) if scores else "en"
    ordered = sorted(scores.values(), reverse=True)
    margin = (ordered[0] - ordered[1]) if len(ordered) > 1 else ordered[0]
    if scores.get(best, 0) <= 0:
        return "en", 0.35, "fallback"
    return best, min(0.92, 0.55 + scores[best] / 20 + margin / 25), "words"


def version_key(value: str) -> tuple[tuple[int, Any], ...]:
    """Return a comparison key that never mixes integers and strings."""
    result: list[tuple[int, Any]] = []
    for part in re.split(r"[._+-]", value or "0"):
        result.append((0, int(part)) if part.isdigit() else (1, part.casefold()))
    return tuple(result)


@dataclass(frozen=True)
class PackageInfo:
    path: Path
    from_code: str
    to_code: str
    from_name: str
    to_name: str
    package_version: str
    argos_version: str
    target_prefix: str
    metadata_sha256: str
    license_name: str

    def public(self) -> dict[str, Any]:
        return {
            "from": self.from_code,
            "to": self.to_code,
            "from_name": self.from_name or LANGUAGES.get(self.from_code, {}).get("en", self.from_code),
            "to_name": self.to_name or LANGUAGES.get(self.to_code, {}).get("en", self.to_code),
            "version": self.package_version,
            "argos_version": self.argos_version,
            "path": self.path.name,
            "metadata_sha256": self.metadata_sha256,
            "license": self.license_name,
        }

    def worker_spec(self) -> dict[str, Any]:
        return {
            "path": str(self.path),
            "from_code": self.from_code,
            "to_code": self.to_code,
            "target_prefix": self.target_prefix,
        }


def scan_packages() -> dict[tuple[str, str], PackageInfo]:
    root = Path(CONFIG["packages_dir"])
    root.mkdir(parents=True, exist_ok=True)
    selected: dict[tuple[str, str], PackageInfo] = {}
    for metadata_path in root.glob("**/metadata.json"):
        try:
            package_path = metadata_path.parent.resolve()
            if root.resolve() not in package_path.parents and package_path != root.resolve():
                continue
            metadata_bytes = metadata_path.read_bytes()
            metadata = json.loads(metadata_bytes.decode("utf-8"))
            if metadata.get("type", "translate") != "translate":
                continue
            source = str(metadata.get("from_code") or "")
            target = str(metadata.get("to_code") or "")
            if not source or not target:
                continue
            if not (package_path / "model").is_dir():
                continue
            if not ((package_path / "sentencepiece.model").is_file() or (package_path / "bpe.model").is_file()):
                continue
            info = PackageInfo(
                path=package_path,
                from_code=source,
                to_code=target,
                from_name=str(metadata.get("from_name") or ""),
                to_name=str(metadata.get("to_name") or ""),
                package_version=str(metadata.get("package_version") or "0"),
                argos_version=str(metadata.get("argos_version") or ""),
                target_prefix=str(metadata.get("target_prefix") or ""),
                metadata_sha256=hashlib.sha256(metadata_bytes).hexdigest(),
                license_name=str(metadata.get("license") or metadata.get("license_name") or metadata.get("license_short") or "unknown"),
            )
            key = (source, target)
            previous = selected.get(key)
            if previous is None or version_key(info.package_version) > version_key(previous.package_version):
                selected[key] = info
        except Exception as exc:
            log(f"Ignoring invalid package at {metadata_path}: {exc}")
    return selected


def plan_route(source: str, target: str, packages: dict[tuple[str, str], PackageInfo]) -> tuple[list[PackageInfo], str, list[tuple[str, str]]]:
    if source == target:
        return [], "identity", []
    direct = packages.get((source, target))
    if direct:
        return [direct], "direct", []
    pivot = CONFIG["pivot_language"]
    first = packages.get((source, pivot))
    second = packages.get((pivot, target))
    if source != pivot and target != pivot and first and second:
        return [first, second], "pivot", []
    missing: list[tuple[str, str]] = []
    if source == pivot:
        if not packages.get((pivot, target)):
            missing.append((pivot, target))
    elif target == pivot:
        if not packages.get((source, pivot)):
            missing.append((source, pivot))
    else:
        if not first:
            missing.append((source, pivot))
        if not second:
            missing.append((pivot, target))
    return [], "missing", missing


def route_key(route: list[PackageInfo]) -> str:
    return "|".join(f"{item.from_code}>{item.to_code}@{item.package_version}:{item.path}" for item in route)


def route_label(route: list[PackageInfo], source: str, target: str) -> str:
    if not route:
        return f"{source} → {target}"
    codes = [route[0].from_code] + [item.to_code for item in route]
    return " → ".join(codes)


def dependencies() -> dict[str, bool]:
    return {
        "ctranslate2": importlib.util.find_spec("ctranslate2") is not None,
        "sentencepiece": importlib.util.find_spec("sentencepiece") is not None,
        "sacremoses": importlib.util.find_spec("sacremoses") is not None,
    }


def cache_connect() -> sqlite3.Connection:
    path = Path(CONFIG["cache_db"])
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, timeout=10)
    connection.execute("PRAGMA journal_mode=WAL")
    connection.execute("PRAGMA synchronous=NORMAL")
    connection.execute(
        """CREATE TABLE IF NOT EXISTS translations (
            cache_key TEXT PRIMARY KEY,
            source TEXT NOT NULL,
            target TEXT NOT NULL,
            input_text TEXT NOT NULL,
            output_text TEXT NOT NULL,
            route TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            last_used_at INTEGER NOT NULL,
            hits INTEGER NOT NULL DEFAULT 0
        )"""
    )
    return connection


def make_cache_key(text: str, source: str, target: str, route_id: str) -> str:
    raw = json.dumps([text, source, target, route_id], ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def cache_get(key: str) -> str | None:
    if not bool(CONFIG.get("cache_enabled", False)):
        return None
    with cache_connect() as db:
        row = db.execute("SELECT output_text FROM translations WHERE cache_key=?", (key,)).fetchone()
        if row:
            now = int(time.time())
            db.execute("UPDATE translations SET hits=hits+1,last_used_at=? WHERE cache_key=?", (now, key))
            return str(row[0])
    return None


def cache_put(key: str, source: str, target: str, input_text: str, output_text: str, route_id: str) -> None:
    if not bool(CONFIG.get("cache_enabled", False)):
        return
    now = int(time.time())
    with cache_connect() as db:
        db.execute(
            """INSERT INTO translations(cache_key,source,target,input_text,output_text,route,created_at,last_used_at,hits)
               VALUES(?,?,?,?,?,?,?,?,0)
               ON CONFLICT(cache_key) DO UPDATE SET output_text=excluded.output_text,last_used_at=excluded.last_used_at""",
            (key, source, target, input_text, output_text, route_id, now, now),
        )
        # Keep the cache bounded without a background maintenance process.
        db.execute(
            "DELETE FROM translations WHERE cache_key IN (SELECT cache_key FROM translations ORDER BY last_used_at DESC LIMIT -1 OFFSET 500)"
        )


class WorkerError(RuntimeError):
    pass


class TranslationCancelled(WorkerError):
    pass


def process_memory_mib(pid: int | None) -> float | None:
    if not pid:
        return None
    try:
        for line in Path(f"/proc/{pid}/status").read_text(encoding="utf-8", errors="replace").splitlines():
            if line.startswith("VmRSS:"):
                kib = int(line.split()[1])
                return round(kib / 1024, 1)
    except (OSError, ValueError, IndexError):
        return None
    return None


class WorkerManager:
    def __init__(self) -> None:
        self.lock = threading.RLock()
        self.process: subprocess.Popen[str] | None = None
        self.route_id = ""
        self.route_label = ""
        self.route_file: Path | None = None
        self.last_used = 0.0
        self.ready: dict[str, Any] = {}
        self.lines: queue.Queue[str | None] = queue.Queue()  # what the worker has written; None is its end
        self.runtime_dir = Path(CONFIG["cache_db"]).parent / "runtime"
        self.runtime_dir.mkdir(parents=True, exist_ok=True)
        self.stop_event = threading.Event()
        self.monitor = threading.Thread(target=self._idle_monitor, name="translator-worker-idle", daemon=True)
        self.monitor.start()

    def status(self) -> dict[str, Any]:
        with self.lock:
            alive = self.process is not None and self.process.poll() is None
            pid = self.process.pid if alive and self.process else None
            return {
                "alive": alive,
                "pid": pid,
                "memory_mib": process_memory_mib(pid),
                "route": self.route_label if alive else "",
                "last_used_seconds_ago": round(time.monotonic() - self.last_used, 1) if alive and self.last_used else None,
                "ready": self.ready if alive else {},
            }

    @staticmethod
    def _read_worker(process: subprocess.Popen[str], lines: "queue.Queue[str | None]") -> None:
        """Hand over the worker's lines as they come. A thread, because Windows can't wait for a pipe with select()."""
        try:
            for line in process.stdout or ():
                lines.put(line)
        except (OSError, ValueError):
            pass
        lines.put(None)

    def _read_line(self, timeout: float, *, cancellable: bool = False) -> dict[str, Any]:
        if not self.process:
            raise WorkerError("Translation worker is not running")
        deadline = time.monotonic() + max(0.1, timeout)
        while True:
            if cancellable and CANCEL_EVENT.is_set():
                raise TranslationCancelled("Translation cancelled")
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError("Translation worker timed out")
            try:
                line = self.lines.get(timeout=min(0.25, remaining))
                break
            except queue.Empty:
                continue
        if line is None:
            raise WorkerError(f"Translation worker stopped unexpectedly (exit {self.process.poll()})")
        try:
            data = json.loads(line)
        except json.JSONDecodeError as exc:
            raise WorkerError(f"Invalid response from translation worker: {line[:160]!r}") from exc
        if not isinstance(data, dict):
            raise WorkerError("Invalid response type from translation worker")
        return data

    def ensure(self, route: list[PackageInfo], label: str) -> dict[str, Any]:
        wanted = route_key(route)
        with self.lock:
            if self.process is not None and self.process.poll() is None and self.route_id == wanted:
                self.last_used = time.monotonic()
                return self.ready
            self._stop_locked()
            payload = {
                "route": [item.worker_spec() for item in route],
                "settings": {
                    "compute_type": CONFIG["compute_type"],
                    "inter_threads": CONFIG["inter_threads"],
                    "intra_threads": CONFIG["intra_threads"],
                    "beam_size": CONFIG["beam_size"],
                    "max_batch_size": CONFIG["max_batch_size"],
                },
            }
            fd, filename = tempfile.mkstemp(prefix="route-", suffix=".json", dir=self.runtime_dir)
            os.close(fd)
            route_file = Path(filename)
            route_file.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
            command = [sys.executable, str(APP_ROOT / "engine_worker.py"), "--route", str(route_file)]
            self.process = subprocess.Popen(
                command,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=None,
                text=True,
                encoding="utf-8",
                errors="replace",
                bufsize=1,
                close_fds=True,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            self.lines = queue.Queue()
            threading.Thread(target=self._read_worker, args=(self.process, self.lines), name="translator-worker-output", daemon=True).start()
            self.route_file = route_file
            self.route_id = wanted
            self.route_label = label
            try:
                ready = self._read_line(min(90, float(CONFIG["request_timeout_seconds"])), cancellable=True)
                if ready.get("event") != "ready":
                    raise WorkerError(str(ready.get("error") or "Worker did not become ready"))
                self.ready = ready
                self.last_used = time.monotonic()
                log(f"Loaded translation route {label} in {ready.get('load_seconds', '?')}s (pid {self.process.pid})")
                return ready
            except Exception:
                self._stop_locked()
                raise

    def translate(self, text: str, route: list[PackageInfo], label: str, on_segment: Callable[[dict[str, Any]], None] | None = None) -> dict[str, Any]:
        with self.lock:
            CANCEL_EVENT.clear()
            ready = self.ensure(route, label)
            if not self.process or not self.process.stdin:
                raise WorkerError("Translation worker is unavailable")
            request_id = uuid.uuid4().hex
            request = {"command": "translate", "id": request_id, "text": text}
            self.process.stdin.write(json.dumps(request, ensure_ascii=False, separators=(",", ":")) + "\n")
            self.process.stdin.flush()
            self.last_used = time.monotonic()
            deadline = time.monotonic() + float(CONFIG["request_timeout_seconds"])
            try:
                while True:
                    event = self._read_line(deadline - time.monotonic(), cancellable=True)
                    if event.get("id") != request_id:
                        continue
                    kind = event.get("event")
                    if kind == "segment":
                        if on_segment:
                            on_segment(event)
                    elif kind == "done":
                        self.last_used = time.monotonic()
                        event["worker"] = ready
                        return event
                    elif kind == "error":
                        raise WorkerError(str(event.get("error") or "Translation failed"))
            except (TranslationCancelled, TimeoutError):
                self._stop_locked()  # a worker that was cut off mid-request starts afresh next time
                raise

    def request_cancel(self) -> bool:
        active = BUSY.is_set()
        CANCEL_EVENT.set()
        return active

    def stop(self) -> None:
        with self.lock:
            self._stop_locked()

    def _stop_locked(self) -> None:
        process = self.process
        self.process = None
        self.route_id = ""
        self.route_label = ""
        self.ready = {}
        if process and process.poll() is None:
            try:
                if process.stdin:
                    process.stdin.write('{"command":"shutdown","id":"stop"}\n')
                    process.stdin.flush()
                process.wait(timeout=2)
            except Exception:
                process.terminate()
                try:
                    process.wait(timeout=3)
                except Exception:
                    process.kill()
        if self.route_file:
            try:
                self.route_file.unlink(missing_ok=True)
            except Exception:
                pass
        self.route_file = None

    def _idle_monitor(self) -> None:
        while not self.stop_event.wait(10):
            idle = max(30, int(CONFIG.get("worker_idle_seconds", 300)))
            with self.lock:
                if self.process and self.process.poll() is None and self.last_used and time.monotonic() - self.last_used > idle:
                    log(f"Releasing idle translation route {self.route_label}")
                    self._stop_locked()

    def close(self) -> None:
        self.stop_event.set()
        self.stop()


def get_worker() -> WorkerManager:
    if WORKER is None:
        raise RuntimeError("Translation worker manager is not initialized")
    return WORKER


def public_languages() -> list[dict[str, Any]]:
    return [
        {
            "code": code,
            "name_en": item["en"],
            "name_de": item["de"],
            "speech": item["speech"],
            "rtl": item["rtl"] == "1",
        }
        for code, item in LANGUAGES.items()
    ]


def build_status() -> dict[str, Any]:
    packages = scan_packages()
    dependency_state = dependencies()
    pivot = CONFIG["pivot_language"]
    matrix = []
    for code in SUPPORTED:
        if code == pivot:
            continue
        matrix.append({
            "code": code,
            "to_english": (code, pivot) in packages,
            "from_english": (pivot, code) in packages,
        })
    cache_count = 0
    cache_path = Path(CONFIG["cache_db"])
    if cache_path.is_file():
        try:
            with sqlite3.connect(cache_path, timeout=2) as db:
                cache_count = int(db.execute("SELECT COUNT(*) FROM translations").fetchone()[0])
        except (sqlite3.Error, OSError):
            cache_count = -1
    return {
        "ok": True,
        "version": VERSION,
        "engine": "CTranslate2 / Argos-compatible packages",
        "generative_ai": False,
        "ollama_required": False,
        "phrasebook_ready": bool(PHRASEBOOK.get("phrases")),
        "phrase_count": len(PHRASEBOOK.get("phrases", [])),
        "dependencies": dependency_state,
        "free_text_enabled": bool(CONFIG.get("free_text_enabled", True)),
        "free_text_ready": bool(CONFIG.get("free_text_enabled", True)) and all(dependency_state.values()) and bool(packages),
        "busy": BUSY.is_set(),
        "request_active": BUSY.is_set(),
        "cancel_supported": True,
        "server_history": False,
        "packages": [packages[key].public() for key in sorted(packages)],
        "package_count": len(packages),
        "pack_matrix": matrix,
        "worker": get_worker().status(),
        "cache_enabled": bool(CONFIG.get("cache_enabled", False)),
        "cache_entries": cache_count,
        "max_chars": CONFIG["max_chars"],
        "pivot_language": pivot,
        "languages": public_languages(),
    }


def translate_request(payload: dict[str, Any], on_segment: Callable[[dict[str, Any]], None] | None = None) -> dict[str, Any]:
    text = str(payload.get("text") or "").strip()
    source = str(payload.get("source") or "auto")
    target = str(payload.get("target") or "de")
    if not text:
        raise RequestError(HTTPStatus.BAD_REQUEST, "Enter text to translate")
    if len(text) > int(CONFIG["max_chars"]):
        raise RequestError(HTTPStatus.BAD_REQUEST, f"Text is limited to {CONFIG['max_chars']} characters")
    if source != "auto" and source not in LANGUAGES:
        raise RequestError(HTTPStatus.BAD_REQUEST, "Unsupported source language")
    if target not in LANGUAGES:
        raise RequestError(HTTPStatus.BAD_REQUEST, "Unsupported target language")

    matched = phrase_match(text, source)
    detection = None
    if matched:
        detected_source, phrase = matched
        source = detected_source
        output = str(phrase["translations"].get(target) or "")
        if output:
            return {
                "translation": output,
                "source": source,
                "target": target,
                "route_type": "phrasebook",
                "route": f"fixed phrase · {phrase.get('id', '')}",
                "phrase_id": phrase.get("id"),
                "category": phrase.get("category"),
                "fixed_phrase": True,
                "cached": False,
                "duration_seconds": 0.0,
            }

    if source == "auto":
        source, confidence, method = detect_language(text)
        detection = {"language": source, "confidence": round(confidence, 3), "method": method}
    if source == target:
        return {
            "translation": text,
            "source": source,
            "target": target,
            "route_type": "identity",
            "route": f"{source} → {target}",
            "fixed_phrase": False,
            "cached": False,
            "duration_seconds": 0.0,
            "detection": detection,
        }

    if not bool(CONFIG.get("free_text_enabled", True)):
        raise RequestError(
            HTTPStatus.SERVICE_UNAVAILABLE,
            "Free-text translation is disabled; fixed phrases remain available",
            {"free_text_enabled": False, "source": source, "target": target, "detection": detection},
        )

    packages = scan_packages()
    route, route_type, missing = plan_route(source, target, packages)
    if not route:
        raise RequestError(
            HTTPStatus.UNPROCESSABLE_ENTITY,
            "Required offline language package is not installed",
            {"source": source, "target": target, "missing_pairs": [{"from": a, "to": b} for a, b in missing], "detection": detection},
        )
    deps = dependencies()
    if not all(deps.values()):
        raise RequestError(HTTPStatus.SERVICE_UNAVAILABLE, "Translation runtime is incomplete", {"dependencies": deps})

    route_id = route_key(route)
    key = make_cache_key(text, source, target, route_id)
    cached = cache_get(key)
    label = route_label(route, source, target)
    if cached is not None:
        return {
            "translation": cached,
            "source": source,
            "target": target,
            "route_type": route_type,
            "route": label,
            "route_packages": [item.public() for item in route],
            "fixed_phrase": False,
            "cached": True,
            "duration_seconds": 0.0,
            "detection": detection,
        }

    result = get_worker().translate(text, route, label, on_segment=on_segment)
    output = str(result.get("translation") or "").strip()
    if not output:
        raise WorkerError("Translation worker returned an empty result")
    cache_put(key, source, target, text, output, route_id)
    return {
        "translation": output,
        "source": source,
        "target": target,
        "route_type": route_type,
        "route": label,
        "route_packages": [item.public() for item in route],
        "fixed_phrase": False,
        "cached": False,
        "duration_seconds": result.get("duration_seconds", 0.0),
        "worker": result.get("worker", {}),
        "detection": detection,
    }


class ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


class RequestError(RuntimeError):
    def __init__(self, status: HTTPStatus, message: str, details: dict[str, Any] | None = None) -> None:
        super().__init__(message)
        self.status = status
        self.details = details or {}


class Handler(BaseHTTPRequestHandler):
    server_version = "BothyTranslatorOffline/2.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: Any) -> None:
        if args and str(args[1]).startswith(("4", "5")):
            log(f"HTTP {self.client_address[0]} {fmt % args}")

    def cors(self) -> None:
        # Browser access is same-origin through nginx; no CORS is emitted.
        self.send_header("X-Content-Type-Options", "nosniff")

    def gateway_ok(self) -> bool:
        return bool(GATEWAY_MARKER) and self.client_address[0] in {"127.0.0.1", "::1"} and hmac.compare_digest(self.headers.get("X-Bothy-Gateway", ""), GATEWAY_MARKER)

    def send_json(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.cors()
        self.end_headers()
        self.wfile.write(body)

    def read_json(self) -> dict[str, Any]:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise RequestError(HTTPStatus.BAD_REQUEST, "Invalid Content-Length")
        if length <= 0 or length > 65536:
            raise RequestError(HTTPStatus.BAD_REQUEST, "Invalid request size")
        try:
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception as exc:
            raise RequestError(HTTPStatus.BAD_REQUEST, "Invalid JSON request") from exc
        if not isinstance(data, dict):
            raise RequestError(HTTPStatus.BAD_REQUEST, "JSON object required")
        return data

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Content-Length", "0")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path == "/api/health":
            self.send_json(HTTPStatus.OK, {"ok": True, "version": VERSION, "phrasebook": bool(PHRASEBOOK)})
            return
        if parsed.path == "/api/status":
            self.send_json(HTTPStatus.OK, build_status())
            return
        if parsed.path == "/api/phrases":
            query = parse_qs(parsed.query)
            category = (query.get("category") or [""])[0]
            phrases = PHRASEBOOK.get("phrases", [])
            if category:
                phrases = [item for item in phrases if item.get("category") == category]
            self.send_json(HTTPStatus.OK, {
                "version": PHRASEBOOK.get("version", 1),
                "categories": PHRASEBOOK.get("categories", []),
                "languages": public_languages(),
                "phrases": phrases,
                "notice": PHRASEBOOK.get("notice", {}),
            })
            return
        self.send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})

    def do_POST(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        try:
            payload = self.read_json()
            if parsed.path == "/api/translate":
                self.handle_translate(payload, stream=False)
                return
            if parsed.path == "/api/translate-stream":
                self.handle_translate(payload, stream=True)
                return
            if parsed.path == "/api/cancel":
                active = get_worker().request_cancel()
                self.send_json(HTTPStatus.ACCEPTED if active else HTTPStatus.OK, {
                    "ok": True,
                    "cancel_requested": active,
                    "message": "Translation cancellation requested" if active else "No translation is running",
                })
                return
            if parsed.path.startswith("/api/packs/"):
                if not self.gateway_ok():
                    raise RequestError(HTTPStatus.FORBIDDEN, "authenticated gateway required")
                self.send_json(HTTPStatus.OK, pack_action(parsed.path.rsplit("/", 1)[-1], payload))
                return
            if parsed.path == "/api/worker/stop":
                if not self.gateway_ok():
                    raise RequestError(HTTPStatus.FORBIDDEN, "authenticated gateway required")
                get_worker().stop()
                self.send_json(HTTPStatus.OK, {"ok": True, "message": "Translation models released from memory"})
                return
            if parsed.path == "/api/cache/clear":
                if not self.gateway_ok():
                    raise RequestError(HTTPStatus.FORBIDDEN, "authenticated gateway required")
                with cache_connect() as db:
                    db.execute("DELETE FROM translations")
                self.send_json(HTTPStatus.OK, {"ok": True})
                return
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})
        except RequestError as exc:
            self.send_json(exc.status, {"error": str(exc), **exc.details})
        except Exception as exc:
            log(f"Unhandled request error: {type(exc).__name__}: {exc}")
            self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": str(exc), "type": type(exc).__name__})

    def handle_translate(self, payload: dict[str, Any], stream: bool) -> None:
        if not TRANSLATE_LOCK.acquire(blocking=False):
            raise RequestError(HTTPStatus.CONFLICT, "Translator is busy; try again in a moment")
        BUSY.set()
        # If the page goes away (reload, closed tab), stop translating at once, so the next request isn't told
        # "busy" for as long as the abandoned one would have run.
        gone = threading.Event()

        def watch_client() -> None:
            sock = self.connection
            while not gone.wait(0.5):
                try:
                    readable, _, _ = select.select([sock], [], [], 0)
                    if readable and sock.recv(1, socket.MSG_PEEK) == b"":
                        get_worker().request_cancel()
                        return
                except (OSError, ValueError):
                    return

        threading.Thread(target=watch_client, name="translator-client-watch", daemon=True).start()
        try:
            if not stream:
                started = time.monotonic()
                try:
                    result = translate_request(payload)
                except TranslationCancelled as exc:
                    raise RequestError(HTTPStatus.CONFLICT, str(exc), {"cancelled": True}) from exc
                result["request_seconds"] = round(time.monotonic() - started, 3)
                self.send_json(HTTPStatus.OK, result)
                return

            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.cors()
            self.end_headers()
            self.close_connection = True

            def send_event(event: dict[str, Any]) -> None:
                try:
                    self.wfile.write((json.dumps(event, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8"))
                    self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError) as exc:
                    get_worker().request_cancel()
                    raise TranslationCancelled("Translation client disconnected") from exc

            started = time.monotonic()
            try:
                result = translate_request(payload, on_segment=lambda item: send_event({
                    "event": "segment",
                    "index": item.get("index"),
                    "text": item.get("text", ""),
                    "translated": item.get("translated", False),
                }))
                result["request_seconds"] = round(time.monotonic() - started, 3)
                send_event({"event": "done", **result})
            except TranslationCancelled as exc:
                try:
                    send_event({"event": "cancelled", "status": 409, "cancelled": True, "error": str(exc)})
                except TranslationCancelled:
                    pass
            except RequestError as exc:
                send_event({"event": "error", "status": int(exc.status), "error": str(exc), **exc.details})
            except Exception as exc:
                log(f"Streaming translation failed: {type(exc).__name__}: {exc}")
                send_event({"event": "error", "status": 500, "error": str(exc), "type": type(exc).__name__})
        finally:
            gone.set()
            BUSY.clear()
            CANCEL_EVENT.clear()
            TRANSLATE_LOCK.release()


def shutdown(signum: int, _frame: Any) -> None:
    log(f"Received signal {signum}; shutting down")
    if WORKER is not None:
        WORKER.close()
    if SERVER:
        threading.Thread(target=SERVER.shutdown, daemon=True).start()


def main() -> int:
    global CONFIG, PHRASEBOOK, SERVER, WORKER
    CONFIG = load_config()
    PHRASEBOOK = load_phrasebook()
    if bool(CONFIG.get("cache_enabled", False)):
        cache_connect().close()
    WORKER = WorkerManager()
    signal.signal(signal.SIGTERM, shutdown)
    signal.signal(signal.SIGINT, shutdown)
    SERVER = ReusableThreadingHTTPServer((CONFIG["bind"], int(CONFIG["port"])), Handler)
    log(f"Bothy Translator Offline v{VERSION} listening on {CONFIG['bind']}:{CONFIG['port']}")
    log(f"Phrasebook ready: {len(PHRASEBOOK.get('phrases', []))} phrases; packages: {len(scan_packages())}")
    try:
        SERVER.serve_forever(poll_interval=0.5)
    finally:
        if WORKER is not None:
            WORKER.close()
        SERVER.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
