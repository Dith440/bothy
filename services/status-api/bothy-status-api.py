#!/usr/bin/env python3
# BOTHY_STATUS_API_LOW_POWER_V3
# BOTHY_RELEASE2A_LOOPBACK_V1
# BOTHY_RELEASE3A_HOME_HEALTH_V1
# BOTHY_RELEASE3B_LIBRARY_MAPS_V1
"""Read-only Bothy health API.

The service remains schema-compatible with the classic dashboard while adding
cached service, backup, power-profile, memory, PMTiles, Kiwix and manifest
health for the Release 3A Home dashboard and Release 3B Library/Maps tools. It never changes system state.
"""

from __future__ import annotations

import json
import os
import platform
import shutil
import socket
import subprocess
import struct
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, TypeVar
from urllib.parse import parse_qs, urlsplit
import sys

sys.path.insert(0, "/usr/local/lib/bothy")
import bothy_conf  # noqa: E402  (deck settings: content folder, desktop user)

VERSION = "3.1.0"
HOST = os.environ.get("BOTHY_STATUS_HOST", "127.0.0.1")
PORT = int(os.environ.get("BOTHY_STATUS_PORT", "8092"))
SERVICE_TTL = float(os.environ.get("BOTHY_STATUS_SERVICE_TTL", "30"))
THROTTLE_TTL = float(os.environ.get("BOTHY_STATUS_THROTTLE_TTL", "30"))
DISK_TTL = float(os.environ.get("BOTHY_STATUS_DISK_TTL", "60"))
NETWORK_TTL = float(os.environ.get("BOTHY_STATUS_NETWORK_TTL", "30"))
TEMP_TTL = float(os.environ.get("BOTHY_STATUS_TEMP_TTL", "5"))
POWER_TTL = float(os.environ.get("BOTHY_STATUS_POWER_TTL", "30"))
BACKUP_TTL = float(os.environ.get("BOTHY_STATUS_BACKUP_TTL", "120"))
RESOURCE_TTL = float(os.environ.get("BOTHY_STATUS_RESOURCE_TTL", "300"))
# New releases for the top bar: GitHub is asked a few minutes after start, then every 6 hours (an hour after a
# failed try, such as while offline). BOTHY_UPDATE_CHECK=off in bothy.conf never asks.
UPDATE_CHECK = bothy_conf.get("BOTHY_UPDATE_CHECK", "on").strip().lower() not in ("off", "no", "0", "false")
UPDATE_FIRST = float(os.environ.get("BOTHY_STATUS_UPDATE_FIRST", "180"))
UPDATE_EVERY = float(os.environ.get("BOTHY_STATUS_UPDATE_EVERY", str(6 * 3600)))
UPDATE_RETRY = float(os.environ.get("BOTHY_STATUS_UPDATE_RETRY", "3600"))

HOSTNAME = socket.gethostname()
PLATFORM = platform.platform()
WEB_ROOT = Path(os.environ.get("BOTHY_WEB_ROOT", "/var/www/html"))
MAP_PATH = Path(os.environ.get("BOTHY_MAP_PATH", bothy_conf.content("maps/pmtiles/basemap.pmtiles")))
KIWIX_ROOT = Path(os.environ.get("BOTHY_KIWIX_ROOT", bothy_conf.content("kiwix")))
MANIFEST_PATH = WEB_ROOT / "bothy-web-manifest.json"
KIWIX_CATALOG_PATH = WEB_ROOT / "kiwix/assets/library-live.json"
KIWIX_HEALTH_PATH = WEB_ROOT / "kiwix/assets/catalog-health.json"

SERVICE_DEFS: dict[str, dict[str, str]] = {
    "nginx": {"unit": "nginx.service", "label": "Dashboard", "importance": "required"},
    "bothy-kiwix": {"unit": "bothy-kiwix.service", "label": "Kiwix", "importance": "field"},
    "bothy-ask": {"unit": "bothy-ask.service", "label": "Ask AI", "importance": "optional"},
    "ollama": {"unit": "ollama.service", "label": "Ollama", "importance": "optional"},
    "bothy-status-api": {"unit": "bothy-status-api.service", "label": "Status", "importance": "required"},
    "bothy-settings-api": {"unit": "bothy-settings-api.service", "label": "Settings", "importance": "required"},
    "bothy-api-gateway": {"unit": "bothy-api-gateway.service", "label": "App gateway", "importance": "required"},
    "bothy-meshtastic-demo": {"unit": "bothy-meshtastic-demo.service", "label": "Mesh", "importance": "field"},
    "bothy-mesh-settings": {"unit": "bothy-mesh-settings.service", "label": "Mesh settings", "importance": "field"},
    "bothy-media-api": {"unit": "bothy-media-api.service", "label": "Media", "importance": "field"},
    "bothy-translator-api": {"unit": "bothy-translator-api.service", "label": "Translator", "importance": "field"},
    "bothy-vault.socket": {"unit": "bothy-vault.socket", "label": "Vault", "importance": "field"},
}
SERVICE_UNITS = tuple(value["unit"] for value in SERVICE_DEFS.values())

CRITICAL_FILES: tuple[tuple[str, str], ...] = (
    ("Home dashboard", "index.html"),
    ("Shared runtime", "assets/bothy-core/classic-runtime-v2.js"),
    ("Shared appearance", "assets/bothy-core/classic-core-v2.css"),
    ("Medical dashboard", "medical/index.html"),
    ("Map viewer", "maps/viewer.html"),
    ("Library dashboard", "kiwix/index.html"),
    ("Mesh dashboard", "mesh/index.html"),
    ("Settings dashboard", "settings/index.html"),
    ("Field Notes", "ops/index.html"),
    ("Field Tools", "tools/index.html"),
    ("Translator", "translate/index.html"),
    ("Media", "media/index.html"),
    ("Vault", "vault/index.html"),
    ("Knowledge", "knowledge/index.html"),
)

T = TypeVar("T")


class TimedCache:
    """Thread-safe cache that avoids duplicate low-level probes."""

    def __init__(self) -> None:
        self._entries: dict[str, tuple[float, Any]] = {}
        self._lock = threading.RLock()

    def get(self, key: str, ttl: float, loader: Callable[[], T], force: bool = False) -> T:
        now = time.monotonic()
        with self._lock:
            entry = self._entries.get(key)
            if not force and entry is not None and now < entry[0]:
                return entry[1]
            value = loader()
            self._entries[key] = (time.monotonic() + max(0.0, ttl), value)
            return value

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()


CACHE = TimedCache()


def run_output(cmd: list[str], timeout: float = 3.0) -> str:
    try:
        completed = subprocess.run(
            cmd,
            check=False,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=timeout,
            text=True,
            env={
                "PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
                "LANG": "C.UTF-8",
                "LC_ALL": "C.UTF-8",
            },
        )
        return completed.stdout.strip()
    except Exception:
        return ""


def run_json(cmd: list[str], timeout: float = 5.0) -> dict[str, Any]:
    raw = run_output(cmd, timeout=timeout)
    if not raw:
        return {}
    try:
        value = json.loads(raw)
        return value if isinstance(value, dict) else {}
    except (ValueError, TypeError):
        return {}


CPU_SENSORS = ("cpu-thermal", "cpu_thermal", "x86_pkg_temp", "k10temp", "coretemp", "zenpower")


def temp_paths() -> list[Path]:
    """Temperature files, the CPU's first: cpu-thermal on a Pi, x86_pkg_temp, k10temp or coretemp on a PC (a PC's
    first thermal zone is often the board's ACPI sensor, not the CPU)."""
    found = []
    for pattern, label in (("thermal/thermal_zone*/temp", "type"), ("hwmon/hwmon*/temp1_input", "name")):
        for path in sorted(Path("/sys/class").glob(pattern)):
            try:
                kind = (path.parent / label).read_text().strip()
            except OSError:
                kind = ""
            found.append((kind in CPU_SENSORS, path))
    return [path for cpu, path in found if cpu] + [path for cpu, path in found if not cpu]


def _cpu_temp_uncached() -> float | None:
    for path in temp_paths():
        try:
            raw = Path(path).read_text(encoding="ascii").strip()
            if raw:
                value = float(raw)
                if value > 1000:
                    value /= 1000.0
                return value
        except (OSError, ValueError):
            continue
    out = run_output(["vcgencmd", "measure_temp"])
    if out and "temp=" in out:
        try:
            return float(out.split("temp=", 1)[1].split("'", 1)[0])
        except (ValueError, IndexError):
            return None
    return None


def cpu_temp(force: bool = False) -> float | None:
    return CACHE.get("temp", TEMP_TTL, _cpu_temp_uncached, force=force)


def _throttle_uncached() -> tuple[str, str, int | None]:
    out = run_output(["vcgencmd", "get_throttled"])
    if not out:
        return "--", "--", None
    code = out.split("=")[-1]
    try:
        value = int(code, 16)
    except ValueError:
        return out, out, None
    if value == 0:
        return code, "OK", value
    flags: list[str] = []
    if value & 0x1:
        flags.append("under-voltage")
    if value & 0x2:
        flags.append("freq-capped")
    if value & 0x4:
        flags.append("throttled")
    if value & 0x8:
        flags.append("soft-temp-limit")
    if value & 0x10000:
        flags.append("under-voltage-seen")
    if value & 0x20000:
        flags.append("freq-capped-seen")
    if value & 0x40000:
        flags.append("throttled-seen")
    if value & 0x80000:
        flags.append("soft-temp-seen")
    return code, ", ".join(flags) if flags else code, value


def throttle(force: bool = False) -> tuple[str, str, int | None]:
    return CACHE.get("throttle", THROTTLE_TTL, _throttle_uncached, force=force)


def _power_uncached() -> dict[str, Any]:
    tool = Path("/usr/local/bin/bothy-power")
    if not tool.is_file():
        return {"available": False, "profile": "unknown", "verified": False, "drift": False}
    data = run_json([str(tool), "status", "--json"], timeout=7.0)
    if not data:
        return {"available": False, "profile": "unknown", "verified": False, "drift": False}
    return {
        "available": True,
        "profile": str(data.get("selected_profile") or data.get("inferred_profile") or "unknown"),
        "inferred_profile": str(data.get("inferred_profile") or "unknown"),
        "verified": bool(data.get("selected_profile_verified")),
        "drift": bool(data.get("drift")),
        "drift_reasons": data.get("drift_reasons") if isinstance(data.get("drift_reasons"), list) else [],
        "services": data.get("services") if isinstance(data.get("services"), dict) else {},
        "cpu": data.get("cpu") if isinstance(data.get("cpu"), dict) else {},
        "updated_utc": data.get("updated_utc"),
    }


def power_status(force: bool = False) -> dict[str, Any]:
    return CACHE.get("power", POWER_TTL, _power_uncached, force=force)


# What systemctl is-enabled says about a unit that doesn't start at boot. "linked" is the usual one: Bothy's unit
# files are links, and switching a service off leaves the file there (bothy_apps.unboot).
SWITCHED_OFF = {"disabled", "linked", "masked"}


def _service_details_uncached() -> dict[str, dict[str, Any]]:
    active_output = run_output(["systemctl", "is-active", *SERVICE_UNITS], timeout=5.0)
    enabled_output = run_output(["systemctl", "is-enabled", *SERVICE_UNITS], timeout=5.0)
    active_lines = active_output.splitlines()
    enabled_lines = enabled_output.splitlines()
    active_by_unit = dict(zip(SERVICE_UNITS, active_lines)) if len(active_lines) == len(SERVICE_UNITS) else {}
    enabled_by_unit = dict(zip(SERVICE_UNITS, enabled_lines)) if len(enabled_lines) == len(SERVICE_UNITS) else {}
    power = power_status()
    power_services = power.get("services") if isinstance(power.get("services"), dict) else {}

    result: dict[str, dict[str, Any]] = {}
    for key, definition in SERVICE_DEFS.items():
        unit = definition["unit"]
        active = active_by_unit.get(unit) or run_output(["systemctl", "is-active", unit], timeout=1.5) or "unknown"
        enabled = enabled_by_unit.get(unit) or run_output(["systemctl", "is-enabled", unit], timeout=1.5) or "unknown"
        intended = "unknown"
        power_item = power_services.get(unit)
        if isinstance(power_item, dict):
            power_enabled = str(power_item.get("enabled") or "")
            power_active = str(power_item.get("active") or "")
            if power_enabled in SWITCHED_OFF and power_active != "active":
                intended = "disabled"
            elif power_enabled in {"enabled", "static", "indirect"}:
                intended = "enabled"

        if active == "active":
            classification = "active"
        elif active == "failed":
            classification = "failed"
        elif enabled == "masked":
            classification = "disabled"
        elif active in {"inactive", "deactivating"} and (intended == "disabled" or enabled in SWITCHED_OFF):
            classification = "disabled"
        elif active in {"inactive", "deactivating"}:
            classification = "inactive"
        else:
            classification = active or "unknown"

        result[key] = {
            "unit": unit,
            "label": definition["label"],
            "importance": definition["importance"],
            "active": active,
            "enabled": enabled,
            "intended": intended,
            "classification": classification,
            # Ollama's unit comes with Bothy, its program later (installer question, or sudo bothy content ai).
            "installed": key != "ollama" or os.path.exists("/usr/local/bin/ollama"),
        }
    return result


def service_details(force: bool = False) -> dict[str, dict[str, Any]]:
    return CACHE.get("service_details", SERVICE_TTL, _service_details_uncached, force=force)


def _ip_addr_uncached() -> str:
    out = run_output(["hostname", "-I"])
    if out:
        return out.split()[0]
    try:
        return socket.gethostbyname(HOSTNAME)
    except OSError:
        return "localhost"


def ip_addr(force: bool = False) -> str:
    return CACHE.get("ip", NETWORK_TTL, _ip_addr_uncached, force=force)


def _disk_uncached(path: str) -> dict[str, Any] | None:
    try:
        usage = shutil.disk_usage(path)
        used = usage.used / usage.total * 100 if usage.total else 0.0
        return {
            "path": path,
            "total_gb": round(usage.total / (1024**3), 1),
            "used_gb": round(usage.used / (1024**3), 1),
            "free_gb": round(usage.free / (1024**3), 1),
            "percent_value": round(used, 1),
            "percent": f"{used:.0f}%",
        }
    except OSError:
        return None


def disk(path: str, force: bool = False) -> dict[str, Any] | None:
    return CACHE.get(f"disk:{path}", DISK_TTL, lambda: _disk_uncached(path), force=force)


def _memory_uncached() -> dict[str, Any]:
    values: dict[str, int] = {}
    try:
        for line in Path("/proc/meminfo").read_text(encoding="ascii").splitlines():
            name, raw = line.split(":", 1)
            number = raw.strip().split()[0]
            values[name] = int(number) * 1024
    except (OSError, ValueError, IndexError):
        return {"available": False}
    total = values.get("MemTotal", 0)
    available = values.get("MemAvailable", values.get("MemFree", 0))
    used = max(0, total - available)
    return {
        "available": bool(total),
        "total_mb": round(total / 1024**2),
        "available_mb": round(available / 1024**2),
        "used_mb": round(used / 1024**2),
        "percent_value": round((used / total * 100) if total else 0, 1),
    }


def memory(force: bool = False) -> dict[str, Any]:
    return CACHE.get("memory", DISK_TTL, _memory_uncached, force=force)


def uptime() -> dict[str, Any]:
    try:
        seconds = int(float(Path("/proc/uptime").read_text(encoding="ascii").split()[0]))
    except (OSError, ValueError, IndexError):
        return {"seconds": None, "display": "--"}
    days, remainder = divmod(seconds, 86400)
    hours, remainder = divmod(remainder, 3600)
    minutes = remainder // 60
    if days:
        display = f"{days}d {hours}h"
    elif hours:
        display = f"{hours}h {minutes}m"
    else:
        display = f"{minutes}m"
    return {"seconds": seconds, "display": display}


def age_display(seconds: float | int | None) -> str:
    if seconds is None:
        return "unknown age"
    value = max(0, int(seconds))
    if value < 90:
        return "just now"
    if value < 3600:
        return f"{value // 60}m ago"
    if value < 86400:
        return f"{value // 3600}h ago"
    return f"{value // 86400}d ago"


def _backup_uncached() -> dict[str, Any]:
    tool = Path(os.environ.get("BOTHY_BACKUP_TOOL", "/usr/local/bin/bothy-backup"))
    if not tool.is_file():
        return {"available": False, "status": "unavailable", "label": "Unavailable"}
    data = run_json([str(tool), "--status", "--json"], timeout=8.0)
    destinations = data.get("destinations") if isinstance(data.get("destinations"), dict) else {}
    primary = destinations.get("primary") if isinstance(destinations.get("primary"), dict) else {}
    schedule = data.get("schedule") if isinstance(data.get("schedule"), dict) else {}
    # The newest backup anywhere: on this device, or on a USB drive, also while that isn't plugged in.
    last = data.get("last") if isinstance(data.get("last"), dict) else {}
    place = destinations.get(str(last.get("place") or "")) if last.get("connected") and last.get("configured") else None
    place = place if isinstance(place, dict) else {}
    age_seconds = max(0, int(time.time() - float(last["time"]))) if last.get("time") else None
    latest_name = Path(str(place.get("latest") or "")).name
    if not data:
        status = "unavailable"
        label = "Unavailable"
    elif age_seconds is None:
        status = "missing"
        label = "No backup"
    elif place and not place.get("latest_verified"):
        status = "unverified"
        label = f"Unverified · {age_display(age_seconds)}"
    else:  # a backup is only remembered once it was checked
        status = "verified"
        label = f"Verified · {age_display(age_seconds)}"
    external = destinations.get("external") if isinstance(destinations.get("external"), dict) else {}
    return {
        "available": bool(data),
        "status": status,
        "label": label,
        "latest_name": latest_name,
        "age_seconds": age_seconds,
        "age_display": age_display(age_seconds),
        "verified": status == "verified",
        "place": str(last.get("place") or ""),
        "connected": bool(last.get("connected")),
        "too_old": bool(schedule.get("too_old")),
        "automatic": {key: schedule.get(key) for key in ("every", "destination", "state", "reason")},
        "primary_ready": bool(primary.get("configured") and primary.get("exists") and primary.get("writable")),
        "primary_free_gb": primary.get("free_gb"),
        "external_configured": bool(external.get("configured")),
        "external_independent": bool(external.get("independent_device")),
    }


def backup_status(force: bool = False) -> dict[str, Any]:
    return CACHE.get("backup", BACKUP_TTL, _backup_uncached, force=force)


def _map_file() -> Path:
    """basemap.pmtiles (bothy content map, older decks), else the newest other map in the same folder (the Maps
    page's own downloads are named after their region, such as bothy-switzerland-z15.pmtiles)."""
    if MAP_PATH.is_file():
        return MAP_PATH
    try:
        others = [p for p in MAP_PATH.parent.iterdir()
                  if p.suffix.lower() == ".pmtiles" and not p.name.startswith(".") and p.is_file()]
    except OSError:
        return MAP_PATH
    return max(others, key=lambda p: p.stat().st_mtime) if others else MAP_PATH


def _map_health_uncached() -> dict[str, Any]:
    path = _map_file()
    if not path.is_file():
        return {"path": str(path), "exists": False, "valid": False, "status": "missing"}
    try:
        size = path.stat().st_size
        with path.open("rb") as handle:
            header = handle.read(127)
    except OSError as exc:
        return {"path": str(path), "exists": True, "valid": False, "status": f"unreadable: {exc}"}

    result: dict[str, Any] = {
        "path": str(path),
        "exists": True,
        "valid": False,
        "size_bytes": size,
        "size_gb": round(size / 1024**3, 2),
    }
    if len(header) < 127:
        result["status"] = "truncated PMTiles header"
        return result
    if header[:7] != b"PMTiles":
        result["status"] = "invalid PMTiles signature"
        result["zero_filled_prefix"] = not any(header[:64])
        result["prefix_hex"] = header[:16].hex()
        return result
    version = header[7]
    result["version"] = version
    if version != 3:
        result["status"] = f"unsupported PMTiles version {version}"
        return result

    min_zoom = header[100]
    max_zoom = header[101]
    bounds = [
        struct.unpack_from("<i", header, 102)[0] / 10_000_000,
        struct.unpack_from("<i", header, 106)[0] / 10_000_000,
        struct.unpack_from("<i", header, 110)[0] / 10_000_000,
        struct.unpack_from("<i", header, 114)[0] / 10_000_000,
    ]
    center = [
        struct.unpack_from("<i", header, 119)[0] / 10_000_000,
        struct.unpack_from("<i", header, 123)[0] / 10_000_000,
    ]
    errors: list[str] = []
    if min_zoom > max_zoom or max_zoom > 30:
        errors.append("invalid zoom range")
    if not (-180 <= bounds[0] <= bounds[2] <= 180):
        errors.append("invalid longitude bounds")
    if not (-90 <= bounds[1] <= bounds[3] <= 90):
        errors.append("invalid latitude bounds")
    if not (-180 <= center[0] <= 180 and -90 <= center[1] <= 90):
        errors.append("invalid center")

    tile_types = {0: "unknown", 1: "mvt", 2: "png", 3: "jpeg", 4: "webp", 5: "avif"}
    compression = {0: "unknown", 1: "none", 2: "gzip", 3: "brotli", 4: "zstd"}
    result.update({
        "valid": not errors,
        "status": "ready" if not errors else "; ".join(errors),
        "min_zoom": min_zoom,
        "max_zoom": max_zoom,
        "bounds": bounds,
        "center": center,
        "center_zoom": header[118],
        "tile_type": tile_types.get(header[99], f"code-{header[99]}"),
        "clustered": bool(header[96]),
        "internal_compression": compression.get(header[97], f"code-{header[97]}"),
        "tile_compression": compression.get(header[98], f"code-{header[98]}"),
        "addressed_tiles": struct.unpack_from("<Q", header, 72)[0],
        "tile_entries": struct.unpack_from("<Q", header, 80)[0],
        "tile_contents": struct.unpack_from("<Q", header, 88)[0],
    })
    return result

def map_health(force: bool = False) -> dict[str, Any]:
    return CACHE.get("map_health", RESOURCE_TTL, _map_health_uncached, force=force)


def _kiwix_inventory_uncached() -> dict[str, Any]:
    if not KIWIX_ROOT.is_dir():
        return {"root": str(KIWIX_ROOT), "available": False, "count": 0, "total_gb": 0.0, "catalog_available": False}
    count = 0
    total = 0
    files: list[dict[str, Any]] = []
    try:
        candidates = (path for path in KIWIX_ROOT.rglob("*") if path.suffix.lower() == ".zim")
        for path in sorted(candidates, key=lambda item: item.as_posix().lower()):
            if path.is_symlink() or not path.is_file():
                continue
            count += 1
            try:
                stat = path.stat()
                total += stat.st_size
                files.append({
                    "file": path.relative_to(KIWIX_ROOT).as_posix(),
                    "size_bytes": stat.st_size,
                })
            except OSError:
                files.append({"file": path.name, "size_bytes": None})
    except OSError:
        return {"root": str(KIWIX_ROOT), "available": False, "count": count, "total_gb": round(total / 1024**3, 1), "catalog_available": False}

    catalog: dict[str, Any] = {}
    health: dict[str, Any] = {}
    try:
        loaded = json.loads(KIWIX_CATALOG_PATH.read_text(encoding="utf-8"))
        if isinstance(loaded, dict):
            catalog = loaded
    except (OSError, ValueError, TypeError):
        pass
    try:
        loaded = json.loads(KIWIX_HEALTH_PATH.read_text(encoding="utf-8"))
        if isinstance(loaded, dict):
            health = loaded
    except (OSError, ValueError, TypeError):
        pass

    catalog_count = int(catalog.get("count") or 0) if catalog else None
    return {
        "root": str(KIWIX_ROOT),
        "available": True,
        "count": count,
        "total_gb": round(total / 1024**3, 1),
        "files": files,
        "catalog_available": bool(catalog),
        "catalog_count": catalog_count,
        "catalog_generated_utc": catalog.get("generated_utc") or "",
        "catalog_source": catalog.get("source") or "",
        "catalog_match": (catalog_count == count) if catalog else False,
        "catalog_health": bool(health.get("ok")) if health else False,
        "catalog_warnings": health.get("warnings") if isinstance(health.get("warnings"), list) else [],
    }

def kiwix_inventory(force: bool = False) -> dict[str, Any]:
    return CACHE.get("kiwix_inventory", RESOURCE_TTL, _kiwix_inventory_uncached, force=force)


def _manifest_summary_uncached() -> dict[str, Any]:
    try:
        data = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValueError("not an object")
        files = data.get("files") if isinstance(data.get("files"), list) else []
        return {
            "available": True,
            "release": data.get("release") or data.get("version") or "generated",
            "generated_utc": data.get("generated_utc") or data.get("generated") or "",
            "file_count": int(data.get("file_count") or len(files)),
            "total_bytes": data.get("total_bytes"),
        }
    except (OSError, ValueError, TypeError):
        return {"available": False, "release": "", "generated_utc": "", "file_count": 0}


def manifest_summary(force: bool = False) -> dict[str, Any]:
    return CACHE.get("manifest", RESOURCE_TTL, _manifest_summary_uncached, force=force)


_UPDATE_LOCK = threading.Lock()
_UPDATE = {"tag": None, "next": time.monotonic() + UPDATE_FIRST, "running": False}


def _check_update() -> None:
    tag, ok = None, False
    try:
        import bothy_update  # the same check as Settings → Updates
        result = bothy_update.latest_release()
        ok = result.get("status") in ("available", "current", "unpublished", "incompatible")
        if result.get("status") == "available":
            tag = result.get("tag")
    except Exception:  # noqa: BLE001  offline, GitHub down: try again later
        pass
    with _UPDATE_LOCK:
        if ok:
            _UPDATE["tag"] = tag
        _UPDATE["next"] = time.monotonic() + (UPDATE_EVERY if ok else UPDATE_RETRY)
        _UPDATE["running"] = False


GPS_TTL = float(os.environ.get("BOTHY_STATUS_GPS_TTL", "5"))


def _gps_uncached() -> dict[str, Any]:
    """The GPS receiver's summary from bothy-gps.service: on or off, the fix and the satellites. Never the position:
    the map and Tools get that through the Settings gateway."""
    import urllib.request
    try:
        with urllib.request.urlopen("http://127.0.0.1:8110/api/status", timeout=1.5) as response:
            data = json.loads(response.read(4096))
    except (OSError, ValueError):
        return {"enabled": None, "state": "unknown"}
    sats = data.get("satellites") if isinstance(data.get("satellites"), dict) else {}
    clock = data.get("clock") if isinstance(data.get("clock"), dict) else {}
    return {
        "enabled": bool(data.get("enabled")),
        "state": str(data.get("state") or "unknown"),
        "fix": data.get("fix") if data.get("fix") in ("2d", "3d") else None,
        "satellites": {"used": sats.get("used") if isinstance(sats.get("used"), int) else None,
                       "seen": sats.get("seen") if isinstance(sats.get("seen"), int) else None},
        "clock": str(clock.get("source") or "unknown"),
    }


def gps_status(force: bool = False) -> dict[str, Any]:
    return CACHE.get("gps", GPS_TTL, _gps_uncached, force=force)


def _mesh_uncached() -> dict[str, Any]:
    """BOTHY_MESH_BADGE_V1: when the last text messages from other radios came in (bothy-meshtastic-demo), so the top
    bar can count the new ones on the Mesh link. Only times, never who sent what."""
    import urllib.request
    try:
        with urllib.request.urlopen("http://127.0.0.1:8093/api/inbox", timeout=1.5) as response:
            data = json.loads(response.read(16384))
    except (OSError, ValueError):
        return {"enabled": None, "texts": []}
    texts = [float(ts) for ts in (data.get("texts") or [])[-99:]
             if isinstance(ts, (int, float)) and not isinstance(ts, bool)]
    return {"enabled": data.get("mode") != "none", "connected": bool(data.get("connected")), "texts": texts}


def mesh_status(force: bool = False) -> dict[str, Any]:
    return CACHE.get("mesh", GPS_TTL, _mesh_uncached, force=force)


def update_notice() -> dict[str, Any]:
    """Whether a newer release is out, from the last check. The check runs in the background, so the status never
    waits for GitHub; an update installed since then hides the notice straight away."""
    if not UPDATE_CHECK:
        return {"available": False}
    with _UPDATE_LOCK:
        if not _UPDATE["running"] and time.monotonic() >= _UPDATE["next"]:
            _UPDATE["running"] = True
            threading.Thread(target=_check_update, name="update-check", daemon=True).start()
        tag = _UPDATE["tag"]
    if not tag:
        return {"available": False}
    try:
        import bothy_update
        if bothy_update.version_key(tag) <= bothy_update.version_key(bothy_update.installed_version()):
            return {"available": False}
    except Exception:  # noqa: BLE001
        return {"available": False}
    return {"available": True, "tag": tag}


def critical_file_status() -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for label, relative in CRITICAL_FILES:
        path = WEB_ROOT / relative
        try:
            size = path.stat().st_size
            ok = path.is_file() and size > 0
            rows.append({"label": label, "path": relative, "ok": ok, "size_bytes": size if ok else 0})
        except OSError:
            rows.append({"label": label, "path": relative, "ok": False, "error": "missing"})
    return rows


def health_summary(
    temp: float | None,
    throttle_value: int | None,
    data_disk: dict[str, Any] | None,
    services: dict[str, dict[str, Any]],
    power: dict[str, Any],
    backup: dict[str, Any],
    map_data: dict[str, Any],
    kiwix: dict[str, Any],
) -> dict[str, Any]:
    issues: list[dict[str, str]] = []

    if temp is not None and temp >= 80:
        issues.append({"level": "critical", "code": "temperature", "message": f"CPU temperature is {temp:.1f}°C"})
    elif temp is not None and temp >= 70:
        issues.append({"level": "warning", "code": "temperature", "message": f"CPU is warm at {temp:.1f}°C"})

    if throttle_value is not None:
        if throttle_value & 0xF:
            issues.append({"level": "critical", "code": "throttle-current", "message": "Power or thermal throttling is active"})
        elif throttle_value & 0xF0000:
            issues.append({"level": "warning", "code": "throttle-history", "message": "A power or thermal event was recorded since boot"})

    if data_disk:
        percent = float(data_disk.get("percent_value") or 0)
        free = float(data_disk.get("free_gb") or 0)
        if percent >= 95 or free < 3:
            issues.append({"level": "critical", "code": "storage", "message": f"Storage is nearly full ({data_disk.get('percent', '--')})"})
        elif percent >= 90 or free < 10:
            issues.append({"level": "warning", "code": "storage", "message": f"Storage is getting low ({free:.1f} GB free)"})

    for key in ("nginx", "bothy-status-api", "bothy-settings-api", "bothy-api-gateway"):
        item = services.get(key, {})
        if item.get("classification") != "active":
            issues.append({"level": "critical", "code": f"service:{key}", "message": f"{item.get('label', key)} is not active"})

    for key, item in services.items():
        if item.get("importance") != "field" or item.get("classification") in {"active", "disabled"}:
            continue
        level = "critical" if item.get("classification") == "failed" else "warning"
        issues.append({"level": level, "code": f"service:{key}", "message": f"{item.get('label', key)} is {item.get('classification', 'unavailable')}"})

    if power.get("drift"):
        issues.append({"level": "warning", "code": "power-drift", "message": "The active power state differs from the selected profile"})

    if backup.get("status") == "missing":
        issues.append({"level": "warning", "code": "backup-missing", "message": "No Bothy backup was found"})
    elif backup.get("status") in {"unavailable", "unverified"}:
        issues.append({"level": "warning", "code": "backup", "message": f"Backup status is {backup.get('status')}"})
    if (backup.get("automatic") or {}).get("state") == "failed":
        issues.append({"level": "warning", "code": "backup-failed", "message": "The last automatic backup didn't work"})
    elif backup.get("too_old") and backup.get("status") != "missing":
        issues.append({"level": "warning", "code": "backup-old", "message": f"The last backup is {backup.get('age_display')}"})

    if not map_data.get("valid"):
        issues.append({"level": "critical", "code": "map-data", "message": "The active PMTiles basemap is missing or invalid"})
    if int(kiwix.get("count") or 0) < 1:
        issues.append({"level": "warning", "code": "kiwix-data", "message": "No offline Kiwix libraries were found"})
    elif not kiwix.get("catalog_available"):
        issues.append({"level": "warning", "code": "kiwix-catalog", "message": "The live Kiwix catalog has not been generated"})
    elif not kiwix.get("catalog_match"):
        issues.append({"level": "warning", "code": "kiwix-catalog-count", "message": "The Kiwix catalog does not match the live ZIM collection"})

    if any(item["level"] == "critical" for item in issues):
        level = "degraded"
    elif issues:
        level = "attention"
    else:
        level = "ready"

    profile = str(power.get("profile") or "unknown")
    if issues:
        first = issues[0]["message"]
        summary = first if len(issues) == 1 else f"{first} · +{len(issues) - 1} more"
    else:
        summary = f"Field-ready · {profile} profile · backup {backup.get('age_display', 'unknown')}"

    counts = {"active": 0, "disabled": 0, "failed": 0, "inactive": 0, "unknown": 0}
    for item in services.values():
        classification = str(item.get("classification") or "unknown")
        counts[classification] = counts.get(classification, 0) + 1

    return {"level": level, "summary": summary, "issues": issues, "service_counts": counts}


def payload(force: bool = False, include_self_test: bool = False) -> dict[str, Any]:
    temp = cpu_temp(force=force)
    throttle_code, throttle_short, throttle_value = throttle(force=force)
    root_disk = disk("/", force=force)
    data_disk = disk(bothy_conf.CONTENT, force=force) or root_disk
    details = service_details(force=force)
    legacy_services = {key: str(value.get("active") or "unknown") for key, value in details.items()}
    power = power_status(force=force)
    backup = backup_status(force=force)
    map_data = map_health(force=force)
    kiwix = kiwix_inventory(force=force)
    manifest = manifest_summary(force=force)
    health = health_summary(temp, throttle_value, data_disk, details, power, backup, map_data, kiwix)

    result: dict[str, Any] = {
        "ok": True,
        "api_version": VERSION,
        "hostname": HOSTNAME,
        "primary_ip": ip_addr(force=force),
        "local_time": time.strftime("%H:%M"),
        "generated_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "temp_c": temp,
        "temp_display": f"{temp:.1f}°C" if temp is not None else "--.-°C",
        "throttle": throttle_code,
        "throttle_short": throttle_short,
        "platform": PLATFORM,
        "uptime": uptime(),
        "memory": memory(force=force),
        "data_disk": data_disk,
        "root_disk": root_disk,
        "services": legacy_services,
        "service_detail": details,
        "power": power,
        "backup": backup,
        "map_data": map_data,
        "kiwix_inventory": kiwix,
        "web_manifest": manifest,
        "health": health,
        "update": update_notice(),
        "gps": gps_status(force=force),
        "mesh": mesh_status(force=force),
    }
    if include_self_test:
        result["self_test"] = {
            "read_only": True,
            "critical_files": critical_file_status(),
            "manifest": manifest,
        }
    return result


class StatusServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: object) -> None:
        return

    def send_common_headers(self, code: int, content_type: str, length: int = 0) -> None:
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()

    def do_OPTIONS(self) -> None:
        self.send_common_headers(204, "text/plain", 0)

    def do_HEAD(self) -> None:
        path = urlsplit(self.path).path
        if path in ("/", "/api/status"):
            self.send_common_headers(200, "application/json", 0)
        else:
            self.send_common_headers(404, "text/plain", 0)

    def do_GET(self) -> None:
        parsed = urlsplit(self.path)
        if parsed.path in ("/", "/api/status"):
            query = parse_qs(parsed.query)
            force = query.get("fresh", ["0"])[0].lower() in ("1", "true", "yes")
            include_self_test = query.get("self_test", ["0"])[0].lower() in ("1", "true", "yes")
            body = json.dumps(payload(force=force, include_self_test=include_self_test), separators=(",", ":")).encode("utf-8")
            self.send_common_headers(200, "application/json; charset=utf-8", len(body))
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass
            return

        body = b"not found"
        self.send_common_headers(404, "text/plain; charset=utf-8", len(body))
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass


if __name__ == "__main__":
    server = StatusServer((HOST, PORT), Handler)
    print(f"Bothy status API listening on {HOST}:{PORT} (release3b v{VERSION})", flush=True)
    server.serve_forever()
