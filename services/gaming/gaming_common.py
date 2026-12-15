#!/usr/bin/env python3
# BOTHY_GAMING_GAMECUBE_V1_0_2
# BOTHY_GAMING_PS1_LAUNCH_FIX_V1_0_1
# BOTHY_GAMING_HUB_V1
"""Shared helpers for the Bothy Gaming Hub.

The module intentionally uses only the Python standard library.  It owns the
small SQLite library index and resolves emulator commands from a fixed set of
systems and executable/core allowlists.  It never downloads games, BIOS files,
artwork, or emulator binaries.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import sqlite3
import stat
import subprocess
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable, Iterator
import sys

sys.path.insert(0, "/usr/local/lib/bothy")
import bothy_conf  # noqa: E402  (deck settings: content folder, desktop user)
import gaming_pads  # noqa: E402

VERSION = "1.0.0"
DEFAULT_CONFIG = Path("/etc/bothy-gaming.json")
CORE_SEARCH_ROOTS = (
    Path("/usr/lib/aarch64-linux-gnu/libretro"),
    Path("/usr/lib/arm-linux-gnueabihf/libretro"),
    Path("/usr/lib/x86_64-linux-gnu/libretro"),
    Path("/usr/lib/libretro"),
    Path("/usr/local/lib/libretro"),
    Path(bothy_conf.home(".config/retroarch/cores")),
)

SYSTEMS: dict[str, dict[str, Any]] = {
    "all": {
        "label_en": "All games",
        "label_de": "Alle Spiele",
        "short": "ALL",
        "extensions": (),
        "core_candidates": (),
        "accent": "neutral",
    },
    "nes": {
        "label_en": "Nintendo Entertainment System",
        "label_de": "Nintendo Entertainment System",
        "short": "NES",
        "extensions": (".nes", ".unf", ".unif", ".zip"),
        "core_candidates": ("nestopia_libretro.so", "fceumm_libretro.so", "quicknes_libretro.so"),
        "accent": "amber",
    },
    "snes": {
        "label_en": "Super Nintendo",
        "label_de": "Super Nintendo",
        "short": "SNES",
        "extensions": (".sfc", ".smc", ".fig", ".bs", ".zip"),
        "core_candidates": (
            "snes9x_libretro.so",
            "bsnes_mercury_performance_libretro.so",
            "bsnes_mercury_balanced_libretro.so",
        ),
        "accent": "violet",
    },
    "gb": {
        "label_en": "Game Boy / Color",
        "label_de": "Game Boy / Color",
        "short": "GB",
        "extensions": (".gb", ".gbc", ".dmg", ".zip"),
        "core_candidates": ("gambatte_libretro.so", "sameboy_libretro.so"),
        "accent": "green",
    },
    "gba": {
        "label_en": "Game Boy Advance",
        "label_de": "Game Boy Advance",
        "short": "GBA",
        "extensions": (".gba", ".zip"),
        "core_candidates": ("mgba_libretro.so", "gpsp_libretro.so"),
        "accent": "blue",
    },
    "megadrive": {
        "label_en": "Mega Drive / Genesis",
        "label_de": "Mega Drive / Genesis",
        "short": "MD",
        "extensions": (".md", ".gen", ".smd", ".32x", ".bin", ".zip"),
        "core_candidates": ("genesis_plus_gx_libretro.so", "picodrive_libretro.so", "blastem_libretro.so"),
        # Only PicoDrive plays 32X games; the others take the file and show nothing.
        "extension_cores": {".32x": ("picodrive_libretro.so",)},
        "accent": "red",
    },
    "psx": {
        "label_en": "PlayStation",
        "label_de": "PlayStation",
        "short": "PS1",
        "extensions": (".cue", ".chd", ".pbp", ".m3u", ".iso"),
        "core_candidates": (
            "pcsx_rearmed_libretro.so",
            "pcsx_rearmed_neon_libretro.so",
            "mednafen_psx_libretro.so",
            "beetle_psx_libretro.so",
            "pcsx1_libretro.so",
        ),
        "fallback": "pcsxr",
        "accent": "cyan",
    },
    "gamecube": {
        "label_en": "Nintendo GameCube",
        "label_de": "Nintendo GameCube",
        "short": "GC",
        "extensions": (".iso", ".gcm", ".rvz", ".gcz", ".ciso", ".wia"),
        "core_candidates": (),
        "fallback": "dolphin-emu",
        "experimental": True,
        "accent": "indigo",
    },
    "n64": {
        "label_en": "Nintendo 64",
        "label_de": "Nintendo 64",
        "short": "N64",
        "extensions": (".z64", ".n64", ".v64", ".zip"),
        "core_candidates": (
            "mupen64plus_next_libretro.so",
            "mupen64plus_next_gles3_libretro.so",
            "mupen64plus_libretro.so",
            "parallel_n64_libretro.so",
        ),
        "fallback": "mupen64plus",
        "experimental": True,
        "accent": "orange",
    },
    # BOTHY_GAMING_PS2_PLAY_PI5_GLES31_V1
    "ps2": {
        "label_en": "PlayStation 2",
        "label_de": "PlayStation 2",
        "short": "PS2",
        "extensions": (".chd", ".cso", ".cue", ".elf", ".iso", ".isz"),
        "core_candidates": ("play_ps2_pi5_libretro.so", "play_libretro.so"),
        "experimental": True,
        "accent": "violet",
    },
}

PSX_BIOS_NAMES = (
    "scph1001.bin",
    "scph5500.bin",
    "scph5501.bin",
    "scph5502.bin",
    "scph7001.bin",
    "ps-30a.bin",
    "ps-30e.bin",
    "ps-30j.bin",
)

TAG_RE = re.compile(r"\s*[\[(].*?[\])]\s*")
DISC_RE = re.compile(r"[\[(]\s*(?:disc|disk|cd)\s*([0-9]{1,2}|[a-d])\b[^\])]*[\])]", re.I)
CUE_FILE_RE = re.compile(r'^\s*FILE\s+(?:"([^"]+)"|(\S+))', re.I | re.M)


class GamingError(RuntimeError):
    pass


@dataclass(frozen=True)
class GamingConfig:
    raw: dict[str, Any]

    @property
    def user(self) -> str:
        return str(self.raw.get("user") or bothy_conf.USER)

    @property
    def host(self) -> str:
        return str(self.raw.get("host") or "127.0.0.1")

    @property
    def port(self) -> int:
        value = int(self.raw.get("port") or 8104)
        if not 1024 <= value <= 65535:
            raise GamingError("Gaming API port is outside the allowed range")
        return value

    @property
    def data_root(self) -> Path:
        return Path(str(self.raw.get("data_root") or bothy_conf.content("gaming"))).resolve()

    @property
    def rom_root(self) -> Path:
        return Path(str(self.raw.get("rom_root") or self.data_root / "roms")).resolve()

    @property
    def metadata_root(self) -> Path:
        return self.data_root / "metadata"

    @property
    def database(self) -> Path:
        return self.metadata_root / "library.sqlite3"

    @property
    def artwork_root(self) -> Path:
        return self.data_root / "artwork"

    @property
    def bios_root(self) -> Path:
        return self.data_root / "bios"

    @property
    def saves_root(self) -> Path:
        return self.data_root / "saves"

    @property
    def states_root(self) -> Path:
        return self.data_root / "states"

    @property
    def screenshots_root(self) -> Path:
        return self.data_root / "screenshots"

    @property
    def config_root(self) -> Path:
        return self.data_root / "config"

    @property
    def import_root(self) -> Path:
        return self.data_root / "imports"

    @property
    def backup_root(self) -> Path:
        return self.data_root / "backups"

    @property
    def log_root(self) -> Path:
        return self.data_root / "logs"

    @property
    def stop_services(self) -> tuple[str, ...]:
        items = self.raw.get("gaming_mode", {}).get("stop_services", [])
        if not isinstance(items, list):
            return ()
        safe = []
        for item in items:
            value = str(item)
            if re.fullmatch(r"[A-Za-z0-9_.@-]+\.service|[A-Za-z0-9_.@-]+\.timer", value):
                safe.append(value)
        return tuple(dict.fromkeys(safe))

    @property
    def close_kiosk(self) -> bool:
        return bool(self.raw.get("gaming_mode", {}).get("close_kiosk", True))


def load_config(path: Path = DEFAULT_CONFIG) -> GamingConfig:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise GamingError(f"Gaming configuration is missing: {path}") from exc
    except (OSError, json.JSONDecodeError) as exc:
        raise GamingError(f"Gaming configuration is invalid: {exc}") from exc
    if not isinstance(data, dict):
        raise GamingError("Gaming configuration root must be an object")
    config = GamingConfig(data)
    data_root = config.data_root
    test_root_raw = os.environ.get("BOTHY_GAMING_TEST_ROOT", "").strip()
    allowed_root = Path(test_root_raw).resolve() if test_root_raw else Path(bothy_conf.content("gaming")).resolve()
    try:
        data_root.relative_to(allowed_root)
    except ValueError as exc:
        label = str(allowed_root) if test_root_raw else bothy_conf.content("gaming")
        raise GamingError(f"Gaming data_root must remain under {label}") from exc
    try:
        config.rom_root.relative_to(data_root)
    except ValueError as exc:
        raise GamingError("Gaming rom_root must remain under data_root") from exc
    if config.rom_root == data_root:
        raise GamingError("Gaming rom_root must be a child of data_root")
    return config


def ensure_layout(config: GamingConfig, create: bool = True) -> list[Path]:
    paths = [
        config.data_root,
        config.rom_root,
        config.metadata_root,
        config.artwork_root,
        config.bios_root,
        config.saves_root,
        config.states_root,
        config.screenshots_root,
        config.config_root,
        config.import_root,
        config.backup_root,
        config.log_root,
    ]
    paths.extend(config.rom_root / key for key in SYSTEMS if key != "all")
    if create:
        for path in paths:
            path.mkdir(parents=True, exist_ok=True)
    return paths


def connect_db(config: GamingConfig) -> sqlite3.Connection:
    ensure_layout(config)
    conn = sqlite3.connect(config.database, timeout=15, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA busy_timeout=15000")
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS games (
            id TEXT PRIMARY KEY,
            system TEXT NOT NULL,
            relpath TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            extension TEXT NOT NULL,
            size INTEGER NOT NULL,
            mtime_ns INTEGER NOT NULL,
            favorite INTEGER NOT NULL DEFAULT 0 CHECK(favorite IN (0,1)),
            play_count INTEGER NOT NULL DEFAULT 0,
            play_seconds INTEGER NOT NULL DEFAULT 0,
            last_played TEXT,
            artwork_relpath TEXT,
            engine TEXT,
            missing INTEGER NOT NULL DEFAULT 0 CHECK(missing IN (0,1)),
            added_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS games_system_idx ON games(system, missing, title COLLATE NOCASE);
        CREATE INDEX IF NOT EXISTS games_favorite_idx ON games(favorite, missing, title COLLATE NOCASE);
        CREATE INDEX IF NOT EXISTS games_recent_idx ON games(last_played DESC);
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS activity (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            created_at TEXT NOT NULL,
            kind TEXT NOT NULL,
            message TEXT NOT NULL,
            details_json TEXT NOT NULL DEFAULT '{}'
        );
        """
    )
    return conn


def utc_now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def clean_title(path: Path, disc: bool = True) -> str:
    """The name a game is shown with: no region tags, but with its disc number, so the discs of a game differ."""
    number = DISC_RE.search(path.stem) if disc else None
    name = TAG_RE.sub(" ", path.stem).replace("_", " ")
    if " " not in name.strip():  # "Super.Example.World"; with spaces a dot belongs to the name ("Dr. Example")
        name = name.replace(".", " ")
    name = re.sub(r"\s+", " ", name).strip() or path.stem
    return f"{name} (Disc {number[1].upper()})" if number else name


def sheet_files(path: Path) -> list[Path]:
    """The files a .cue sheet or an .m3u disc list names, beside it, whether they exist or not."""
    try:
        with path.open("rb") as handle:
            text = handle.read(256 * 1024).decode("utf-8-sig", "replace")
    except OSError:
        return []
    if path.suffix.lower() == ".cue":
        names = [quoted or plain for quoted, plain in CUE_FILE_RE.findall(text)]
    elif path.suffix.lower() == ".m3u":
        names = [line.strip() for line in text.splitlines() if line.strip() and not line.lstrip().startswith("#")]
    else:
        return []
    found: dict[str, Path] = {}  # by path, in the sheet's order
    beside: dict[str, Path] | None = None
    for name in names[:200]:
        name = name.replace("\\", "/")
        if not name or "\0" in name:
            continue
        parts = [part for part in name.split("/") if part != "."]
        item = path.parent.joinpath(*parts) if ".." not in parts and parts[0] and ":" not in parts[0] else None
        name = parts[-1]
        if item is None or not item.is_file():
            item = path.parent / name
        if not item.is_file():  # sheets made on Windows don't always match the files' upper and lower case
            if beside is None:
                try:
                    beside = {entry.name.casefold(): entry for entry in path.parent.iterdir()}
                except OSError:
                    beside = {}
            item = beside.get(name.casefold(), item)
        found.setdefault(str(item), item)
    return list(found.values())


def stable_game_id(system: str, relpath: str) -> str:
    return hashlib.sha256(f"{system}\0{relpath}".encode("utf-8", "surrogatepass")).hexdigest()[:24]


def safe_resolve(root: Path, candidate: Path) -> Path:
    root = root.resolve()
    resolved = candidate.resolve(strict=False)
    try:
        resolved.relative_to(root)
    except ValueError as exc:
        raise GamingError("Path escapes the allowed gaming directory") from exc
    return resolved


def supported_file(system: str, path: Path) -> bool:
    definition = SYSTEMS.get(system)
    if not definition or system == "all":
        return False
    suffix = path.suffix.lower()
    if suffix not in definition["extensions"]:
        return False
    # Avoid duplicate PlayStation tracks: index the descriptor/container, not raw BIN tracks.
    if system == "psx" and suffix == ".bin":
        return False
    return True


def iter_rom_files(config: GamingConfig) -> Iterator[tuple[str, Path, str]]:
    for system in SYSTEMS:
        if system == "all":
            continue
        root = config.rom_root / system
        if not root.is_dir():
            continue
        paths = list(root.rglob("*"))
        # The discs an .m3u lists are one game: it stands for them in the library.
        listed = {disc for path in paths if path.suffix.lower() == ".m3u" for disc in sheet_files(path)}
        for path in paths:
            try:
                if path in listed and path.suffix.lower() != ".m3u":
                    continue
                if path.is_symlink() or not path.is_file() or not supported_file(system, path):
                    continue
                resolved = safe_resolve(root, path)
                rel = resolved.relative_to(config.rom_root).as_posix()
                yield system, resolved, rel
            except (OSError, GamingError):
                continue


def find_artwork(config: GamingConfig, system: str, rom_path: Path) -> str | None:
    roots = (config.artwork_root / system, config.artwork_root)
    names = list(dict.fromkeys((rom_path.stem, clean_title(rom_path), clean_title(rom_path, disc=False))))
    for root in roots:
        for name in names:
            for ext in (".webp", ".png", ".jpg", ".jpeg"):
                candidate = root / f"{name}{ext}"
                try:
                    if candidate.is_file() and not candidate.is_symlink():
                        return candidate.resolve().relative_to(config.data_root).as_posix()
                except (OSError, ValueError):
                    pass
    return None


def scan_library(config: GamingConfig, progress: callable | None = None) -> dict[str, Any]:
    conn = connect_db(config)
    started = time.monotonic()
    now = utc_now()
    seen: set[str] = set()
    counts = {key: 0 for key in SYSTEMS if key != "all"}
    # Files are listed inside the transaction: two scans at once would otherwise drop what the other one just found.
    conn.execute("BEGIN IMMEDIATE")
    try:
        files = list(iter_rom_files(config))
        total = len(files)
        conn.execute("UPDATE games SET missing=1, updated_at=?", (now,))
        for index, (system, path, relpath) in enumerate(files, 1):
            stat_result = path.stat()
            game_id = stable_game_id(system, relpath)
            seen.add(game_id)
            counts[system] += 1
            artwork = find_artwork(config, system, path)
            conn.execute(
                """
                INSERT INTO games(id,system,relpath,title,extension,size,mtime_ns,artwork_relpath,missing,added_at,updated_at)
                VALUES(?,?,?,?,?,?,?,?,0,?,?)
                ON CONFLICT(id) DO UPDATE SET
                    system=excluded.system,
                    relpath=excluded.relpath,
                    title=excluded.title,
                    extension=excluded.extension,
                    size=excluded.size,
                    mtime_ns=excluded.mtime_ns,
                    artwork_relpath=excluded.artwork_relpath,
                    missing=0,
                    updated_at=excluded.updated_at
                """,
                (
                    game_id,
                    system,
                    relpath,
                    clean_title(path),
                    path.suffix.lower(),
                    stat_result.st_size,
                    stat_result.st_mtime_ns,
                    artwork,
                    now,
                    now,
                ),
            )
            if progress and (index == 1 or index == total or index % 25 == 0):
                progress(index=index, total=total, current=relpath)
        conn.execute("DELETE FROM games WHERE missing=1 AND favorite=0 AND play_count=0")
        conn.execute("COMMIT")
    except Exception:
        conn.execute("ROLLBACK")
        raise
    summary = {
        "ok": True,
        "files": total,
        "counts": counts,
        "duration_ms": round((time.monotonic() - started) * 1000),
        "scanned_at": now,
    }
    set_setting(conn, "last_scan", json.dumps(summary, separators=(",", ":")))
    add_activity(conn, "scan", f"Library scan found {total} game(s).", summary)
    conn.close()
    return summary


def set_setting(conn: sqlite3.Connection, key: str, value: str) -> None:
    conn.execute(
        "INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        (key, value),
    )


def get_setting(conn: sqlite3.Connection, key: str, default: str = "") -> str:
    row = conn.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    return str(row[0]) if row else default


def add_activity(conn: sqlite3.Connection, kind: str, message: str, details: dict[str, Any] | None = None) -> None:
    conn.execute(
        "INSERT INTO activity(created_at,kind,message,details_json) VALUES(?,?,?,?)",
        (utc_now(), kind[:40], message[:500], json.dumps(details or {}, ensure_ascii=False, separators=(",", ":"))),
    )
    conn.execute("DELETE FROM activity WHERE id NOT IN (SELECT id FROM activity ORDER BY id DESC LIMIT 250)")


def core_paths() -> dict[str, Path]:
    found: dict[str, Path] = {}
    for root in CORE_SEARCH_ROOTS:
        if not root.is_dir():
            continue
        try:
            for path in root.glob("*_libretro.so"):
                if path.is_file():
                    found.setdefault(path.name, path.resolve())
        except OSError:
            continue
    return found


def find_dolphin_binary() -> str | None:
    """Return the full allowlisted Dolphin binary used in batch mode.

    Debian also installs dolphin-emu-nogui. Gaming Mode deliberately selects
    the full Dolphin executable because it uses the GUI build's batch mode,
    isolated user directory and per-launch configuration interface.
    """
    candidates: list[Path] = []
    test_root = os.environ.get("BOTHY_GAMING_TEST_ROOT", "").strip()
    test_override = os.environ.get("BOTHY_GAMING_TEST_DOLPHIN", "").strip()
    if test_root and test_override:
        candidates.append(Path(test_override))
    candidates.extend(
        (
            Path("/usr/games/dolphin-emu"),
            Path("/usr/bin/dolphin-emu"),
        )
    )
    for candidate in candidates:
        try:
            resolved = candidate.resolve(strict=True)
            if resolved.is_file() and os.access(resolved, os.X_OK):
                return str(resolved)
        except OSError:
            continue
    return None


def detect_engines(config: GamingConfig | None = None) -> dict[str, dict[str, Any]]:
    cores = core_paths()
    retroarch = shutil.which("retroarch")
    pcsxr = shutil.which("pcsxr")
    mupen = shutil.which("mupen64plus") or shutil.which("/usr/games/mupen64plus")
    dolphin = find_dolphin_binary()
    result: dict[str, dict[str, Any]] = {}
    for system, definition in SYSTEMS.items():
        if system == "all":
            continue
        selected_core = None
        for candidate in definition.get("core_candidates", ()):
            if candidate in cores:
                selected_core = cores[candidate]
                break
        engine: dict[str, Any] = {
            "system": system,
            "available": False,
            "kind": "none",
            "name": "Not installed",
            "command": None,
            "core": None,
            "experimental": bool(definition.get("experimental")),
        }
        if retroarch and selected_core:
            engine.update(
                available=True,
                kind="retroarch",
                name=f"RetroArch · {selected_core.stem.replace('_libretro','')}",
                command=retroarch,
                core=str(selected_core),
            )
        elif system == "psx" and pcsxr:
            # PCSX-Reloaded is deliberately not exposed as a ready Gaming Hub
            # engine. Debian's plugin-based frontend requires an interactive
            # first-run setup and is not the reliable CHD path used by this
            # appliance. The AArch64 PCSX-ReARMed libretro core is selected
            # above automatically when it is installed.
            engine.update(
                available=False,
                kind="pcsxr",
                name="PS1 core required",
                command=pcsxr,
                reason="Install the PCSX-ReARMed RetroArch core",
            )
        elif system == "gamecube" and dolphin:
            engine.update(
                available=True,
                kind="dolphin",
                name="Dolphin Emulator",
                command=dolphin,
                reason="Native GameCube emulator using full batch-mode CLI",
            )
        elif system == "n64" and mupen:
            engine.update(available=True, kind="mupen64plus", name="Mupen64Plus", command=mupen)
        result[system] = engine
    return result


def game_engine(engines: dict[str, dict[str, Any]], system: str, extension: str) -> dict[str, Any]:
    """The emulator for one game: its system's, unless only a certain core plays this file type."""
    engine = engines.get(system) or {"available": False, "kind": "none", "name": "Not installed"}
    only = SYSTEMS[system].get("extension_cores", {}).get(extension.lower())
    if not only or Path(str(engine.get("core") or "")).name in only:
        return engine
    cores, retroarch = core_paths(), shutil.which("retroarch")
    core = next((cores[name] for name in only if name in cores), None)
    if retroarch and core:
        return {**engine, "available": True, "kind": "retroarch", "command": retroarch, "core": str(core),
                "name": f"RetroArch · {core.stem.replace('_libretro', '')}"}
    return {**engine, "available": False, "kind": "none", "name": "Not installed", "command": None, "core": None}


def resolve_game_path(config: GamingConfig, system: str, relpath: str) -> Path:
    if system not in SYSTEMS or system == "all":
        raise GamingError("Unknown game system")
    if not isinstance(relpath, str) or not relpath or relpath.startswith("/") or "\0" in relpath:
        raise GamingError("Invalid game path")
    candidate = safe_resolve(config.rom_root, config.rom_root / relpath)
    expected_root = (config.rom_root / system).resolve()
    try:
        candidate.relative_to(expected_root)
    except ValueError as exc:
        raise GamingError("Game path does not belong to its declared system") from exc
    if not candidate.is_file() or candidate.is_symlink():
        raise GamingError("Game file is missing")
    if not supported_file(system, candidate):
        raise GamingError("Game file type is not allowed for this system")
    return candidate


def retroarch_config_path(config: GamingConfig) -> Path:
    return config.config_root / "retroarch.cfg"


def retroarch_defaults(config: GamingConfig) -> dict[str, tuple[str, str]]:
    """RetroArch's folders that belong in Bothy's content folder: setting -> (RetroArch's own folder, Bothy's)."""
    return {
        "savefile_directory": ("saves", str(config.saves_root)),
        "savestate_directory": ("states", str(config.states_root)),
        "screenshot_directory": ("screenshots", str(config.screenshots_root)),
        "system_directory": ("system", str(config.bios_root)),
        "joypad_autoconfig_dir": ("autoconfig", str(config.config_root / "autoconfig")),
    }


def prepare_retroarch(config: GamingConfig) -> list[str]:
    """Let RetroArch keep saves, save states, screenshots and BIOS files in Bothy's folders, and write in-game saves
    every few seconds. Its own defaults are in the desktop user's home, where neither Bothy's backup nor its BIOS
    import looks, and it writes in-game saves only when it closes. A folder someone chose stays; files already in
    RetroArch's folders are copied over. Only while RetroArch is closed: it writes this file when it exits."""
    path = retroarch_config_path(config)
    try:
        text = path.read_text(encoding="utf-8", errors="surrogateescape")
    except FileNotFoundError:
        text = ""
    values = dict(re.findall(r'^\s*([a-z0-9_]+)\s*=\s*"?(.*?)"?\s*$', text, re.M))
    home = Path(bothy_conf.home(".config/retroarch"))
    changes: dict[str, str] = {}
    for key, (name, target) in retroarch_defaults(config).items():
        own = home / name
        current = values.get(key, "")
        if current not in ("", "default") and Path(current.replace("~", str(home.parent.parent), 1)
                                                   if current.startswith("~/") else current) != own:
            continue
        if own.is_dir():
            copy_missing(own, Path(target))
        changes[key] = target
    assets = Path("/usr/share/libretro/assets")
    own_assets = home / "assets"
    if values.get("assets_directory", "") in ("", "default", "~/.config/retroarch/assets", str(own_assets)) \
            and assets.is_dir() and not (own_assets.is_dir() and any(own_assets.iterdir())):
        changes["assets_directory"] = str(assets)
    # Once: whoever switches it off in RetroArch afterwards keeps it off.
    marker = config.config_root / ".bothy-autosave"
    if not marker.exists() and values.get("autosave_interval", "0") in ("", "0"):
        changes["autosave_interval"] = "10"
    changes = {key: value for key, value in changes.items() if values.get(key) != value}
    if changes:
        for key, value in changes.items():
            line = f'{key} = "{value}"'
            text, found = re.subn(rf"^\s*{key}\s*=.*$", lambda _match: line, text, flags=re.M)
            if not found:
                text = text + ("" if not text or text.endswith("\n") else "\n") + line + "\n"
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_name(path.name + f".new.{os.getpid()}")
        temporary.write_text(text, encoding="utf-8", errors="surrogateescape")
        os.chmod(temporary, 0o600)
        os.replace(temporary, path)
    marker.touch()
    return sorted(changes)


def prepare_controllers(config: GamingConfig) -> list[str]:
    """Set the connected controllers up for RetroArch and Dolphin. Only while both are closed."""
    pads = gaming_pads.connected()
    if not pads:
        return []
    values = dict(re.findall(r'^\s*([a-z0-9_]+)\s*=\s*"?(.*?)"?\s*$', retroarch_config_path(config).read_text(
        encoding="utf-8", errors="replace") if retroarch_config_path(config).is_file() else "", re.M))
    done = []
    if values.get("input_joypad_driver", "udev") in ("", "udev"):
        folder = Path(values.get("joypad_autoconfig_dir") or config.config_root / "autoconfig")
        # A folder someone chose elsewhere is theirs.
        if folder.is_relative_to(config.config_root):
            done += gaming_pads.write_retroarch(folder, pads)
    done += gaming_pads.write_dolphin(config.config_root / "dolphin-user/Config", pads)
    return done


def copy_missing(source: Path, target: Path) -> int:
    """Copy the files under source that target doesn't have yet. Nothing is overwritten or removed."""
    copied = 0
    for item in sorted(source.rglob("*")):
        if item.is_symlink() or not item.is_file():
            continue
        place = target / item.relative_to(source)
        if place.exists():
            continue
        place.parent.mkdir(parents=True, exist_ok=True)
        partial = place.with_name(f".{place.name}.partial")
        shutil.copy2(item, partial)
        os.replace(partial, place)
        copied += 1
    return copied


def build_launch_command(config: GamingConfig, system: str, rom: Path, mode: str = "game") -> tuple[list[str], dict[str, str], dict[str, Any]]:
    engines = detect_engines(config)
    if mode == "menu":
        binary = shutil.which("retroarch")
        if not binary:
            raise GamingError("RetroArch is not installed")
        command = [binary, "--config", str(retroarch_config_path(config)), "--menu", "--verbose"]
        return command, {}, {"kind": "retroarch", "name": "RetroArch menu", "system": "menu"}
    engine = game_engine(engines, system, rom.suffix)
    if not engine.get("available"):
        raise GamingError(f"No supported emulator is installed for {SYSTEMS[system]['short']}")
    kind = engine["kind"]
    if kind == "retroarch":
        command = [
            str(engine["command"]),
            "--config",
            str(retroarch_config_path(config)),
            "--fullscreen",
            "-L",
            str(engine["core"]),
            str(rom),
            "--verbose",
        ]
        # BOTHY_GAMING_PS2_PLAY_PI5_GLES31_V1
        if system == "ps2":
            play_home = config.config_root / "play-home"
            play_xdg_root = config.config_root / "play-xdg"
            return command, {
                "HOME": str(play_home),
                "XDG_CONFIG_HOME": str(play_xdg_root / "config"),
                "XDG_DATA_HOME": str(play_xdg_root / "data"),
                "XDG_CACHE_HOME": str(play_xdg_root / "cache"),
            }, engine
        return command, {}, engine
    if kind == "pcsxr":
        raise GamingError(
            "The PCSX-Reloaded fallback needs interactive plugin setup and is "
            "not used for Gaming Hub launches. Run "
            "'sudo bothy-gaming-install-psx-core' to install the "
            "AArch64 PCSX-ReARMed RetroArch core."
        )
    if kind == "dolphin":
        dolphin_user = config.config_root / "dolphin-user"
        command = [
            str(engine["command"]),
            "-b",
            "-e",
            str(rom),
            "-u",
            str(dolphin_user),
            "-v",
            "OGL",
            "-a",
            "HLE",
            "-C",
            "Dolphin.Display.Fullscreen=True",
            # Without its "are you sure?" window, which nobody can answer when the game is stopped from another device.
            "-C",
            "Dolphin.Interface.ConfirmStop=False",
            "-C",
            "GFX.Settings.InternalResolution=1",
            "-C",
            "GFX.Hardware.VSync=False",
        ]
        # Dolphin starts with one GameCube controller plugged in; more players get theirs for this game.
        for port in range(1, min(4, len(gaming_pads.connected()))):
            command += ["-C", f"Dolphin.Core.SIDevice{port}=6"]
        return command, {
            # Dolphin 2503 on Pi OS needs XWayland to create its rendering surface.
            "QT_QPA_PLATFORM": "xcb;wayland",
            "HOME": str(config.config_root / "dolphin-home"),
            "XDG_CONFIG_HOME": str(config.config_root / "dolphin-xdg/config"),
            "XDG_DATA_HOME": str(config.config_root / "dolphin-xdg/data"),
            "XDG_CACHE_HOME": str(config.config_root / "dolphin-xdg/cache"),
        }, engine
    if kind == "mupen64plus":
        command = [
            str(engine["command"]),
            "--fullscreen",
            "--resolution",
            "1024x600",
            "--configdir",
            str(config.config_root / "mupen64plus"),
            "--sshotdir",
            str(config.screenshots_root / "n64"),
            str(rom),
        ]
        return command, {
            "HOME": str(config.config_root / "mupen-home"),
            "XDG_CONFIG_HOME": str(config.config_root),
            "XDG_DATA_HOME": str(config.data_root / "mupen-data"),
        }, engine
    raise GamingError("Unsupported emulator engine")


def detect_bios(config: GamingConfig) -> dict[str, Any]:
    found = []
    if config.bios_root.is_dir():
        for path in config.bios_root.iterdir():
            if path.is_file() and path.name.lower() in PSX_BIOS_NAMES:
                found.append(path.name)
    return {
        "psx": {
            "found": sorted(found),
            "ready": bool(found),
            "accepted_names": list(PSX_BIOS_NAMES),
            "directory": str(config.bios_root),
        }
    }


def detect_controllers() -> list[dict[str, Any]]:
    return gaming_pads.describe()


def disk_status(config: GamingConfig) -> dict[str, Any]:
    usage = shutil.disk_usage(config.data_root if config.data_root.exists() else bothy_conf.CONTENT)
    return {
        "total": usage.total,
        "used": usage.used,
        "free": usage.free,
        "total_gb": round(usage.total / 1024**3, 1),
        "used_gb": round(usage.used / 1024**3, 1),
        "free_gb": round(usage.free / 1024**3, 1),
        "percent": round((usage.used / usage.total) * 100, 1) if usage.total else 0,
    }


def session_state(path: Path = Path("/run/bothy-gaming/session.json")) -> dict[str, Any]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else {"phase": "unknown"}
    except (OSError, json.JSONDecodeError):
        return {"phase": "idle", "active": False}


def json_dump_atomic(path: Path, value: Any, mode: int = 0o600, owner: tuple[int, int] | None = None) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + f".new.{os.getpid()}")
    data = json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    with temporary.open("w", encoding="utf-8") as handle:
        handle.write(data)
        handle.flush()
        os.fsync(handle.fileno())
    os.chmod(temporary, mode)
    if owner:
        os.chown(temporary, owner[0], owner[1])
    os.replace(temporary, path)


def run_command(command: list[str], timeout: float = 30.0) -> tuple[int, str, str]:
    try:
        result = subprocess.run(
            command,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=timeout,
            check=False,
            env={
                "PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
                "LANG": "C.UTF-8",
                "LC_ALL": "C.UTF-8",
            },
        )
        return result.returncode, result.stdout.strip(), result.stderr.strip()
    except subprocess.TimeoutExpired as exc:
        return 124, (exc.stdout or "") if isinstance(exc.stdout, str) else "", f"timeout after {timeout:g}s"
    except OSError as exc:
        return 1, "", str(exc)


def human_size(value: int) -> str:
    size = float(value)
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if size < 1024 or unit == "TB":
            return f"{size:.0f} {unit}" if unit == "B" else f"{size:.1f} {unit}"
        size /= 1024
    return f"{value} B"


def self_test() -> dict[str, Any]:
    assert stable_game_id("nes", "nes/test.nes") == stable_game_id("nes", "nes/test.nes")
    assert supported_file("nes", Path("test.nes"))
    assert not supported_file("psx", Path("track.bin"))
    assert clean_title(Path("Example_Game_(USA)_[!].sfc")) == "Example Game"
    assert clean_title(Path("Example Game (USA) (Disc 2).cue")) == "Example Game (Disc 2)"
    return {"ok": True, "version": VERSION, "systems": len(SYSTEMS) - 1}
