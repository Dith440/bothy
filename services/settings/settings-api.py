#!/usr/bin/env python3
# BOTHY_SETTINGS_CONTROL_PLANE_V2
# BOTHY_RELEASE1_STABILIZATION_V1
# BOTHY_RELEASE2A_API_ISOLATION_V1
# BOTHY_RELEASE2A1_LAN_PIN_V1
# BOTHY_RELEASE7A_OPERATIONS_RECOVERY_V1
# BOTHY_RELEASE7A1_OPERATIONS_RADIO_FIX_V1
# BOTHY_RELEASE7C_CONNECTIVITY_MANAGER_V1
# BOTHY_RELEASE8A_RECOVERY_KIT_V1
# BOTHY_RELEASE7D_FIELD_HOTSPOT_V1
# BOTHY_RELEASE8C1_EXCHANGE_HOTSPOT_V1
# BOTHY_BACKUP_CENTER_V1
"""Bothy Settings control API v2.

Security model:
- listens on loopback only;
- accepts requests only through the nginx same-origin proxy;
- local kiosk sessions are paired automatically;
- remote browsers require the Settings administrator PIN;
- every mutating request requires a signed session, same-origin checks and a
  per-session CSRF token;
- privileged operations are delegated over a root-owned systemd Unix socket.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import pwd
import re
import secrets
import shutil
import socket
import subprocess
import threading
import time
from dataclasses import dataclass
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit
import urllib.error
import urllib.parse
import urllib.request
import sys

sys.path.insert(0, "/usr/local/lib/bothy")
import bothy_conf  # noqa: E402  (deck settings: content folder, desktop user)
import bothy_apps  # noqa: E402  (apps that can be switched off)
import bothy_look  # noqa: E402  (the device's design and theme)

import bothy_update

STORAGE_SCAN = threading.Lock()
API_VERSION = "2.6.0"
USER_NAME = bothy_conf.USER
USER_HOME = Path(os.environ.get("BOTHY_HOME", f"/home/{USER_NAME}"))
CONFIG_JSON = Path(os.environ.get("BOTHY_KIOSK_CONFIG_JSON", str(USER_HOME / ".config/bothy-kiosk/config.json")))
LEGACY_CONFIG = Path(os.environ.get("BOTHY_KIOSK_CONFIG_LEGACY", str(USER_HOME / ".config/bothy-kiosk/config")))
KIOSK_PROFILE = USER_HOME / ".config/bothy-kiosk/chromium-profile"
BACKUP_PROGRESS = Path("/var/lib/bothy-backup-center/backup-progress.json")  # written by bothy-backup
STATE_PATH = Path(os.environ.get("BOTHY_SETTINGS_STATE", "/var/lib/bothy-settings/state.json"))
AUDIT_PATH = Path(os.environ.get("BOTHY_SETTINGS_AUDIT", "/var/lib/bothy-settings/audit.jsonl"))
AUDIT_KEY_PATH = Path(os.environ.get("BOTHY_SETTINGS_AUDIT_KEY", "/etc/bothy-settings/audit.key"))
AUDIT_MAX_RECORDS = 2000
DIAGNOSTIC_ROOTS = (Path("/var/lib/bothy-settings/diagnostics"), Path("/var/backups/bothy-diagnostics"))
SECURITY_PATH = Path(os.environ.get("BOTHY_SETTINGS_SECURITY", "/etc/bothy-settings/security.json"))
HELPER_SOCKET = os.environ.get("BOTHY_SETTINGS_HELPER_SOCKET", "/run/bothy-settings-helper.sock")
POWER_TOOL = os.environ.get("BOTHY_POWER_TOOL", "/usr/local/bin/bothy-power")
BACKUP_TOOL = os.environ.get("BOTHY_BACKUP_TOOL", "/usr/local/bin/bothy-backup")
PROXY_MARKER = os.environ.get("BOTHY_SETTINGS_PROXY_MARKER", "bothy-settings-v2")
SESSION_COOKIE = "bothy_settings_session"
SESSION_PATH = "/api/settings/"
MAX_BODY = 64 * 1024
PIN_PATTERN = re.compile(r"^[0-9]{4,16}$")
WIFI_UUID_PATTERN = re.compile(r"^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$")
BLUETOOTH_MAC_PATTERN = re.compile(r"^[0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5}$")
HOTSPOT_SSID_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 ._-]{0,31}$")
HOTSPOT_PASSWORD_PATTERN = re.compile(r"^[A-Za-z0-9!@#$%^&*()_+\-=\[\]{}:,.?]{8,63}$")
HOTSPOT_BANDS = {"bg", "a"}

KIOSK_ZOOMS = ("auto", "1.00", "0.90", "0.85", "0.80", "0.75")  # auto: fit the pages to the screen
KIOSK_TARGETS: dict[str, str] = {
    "home": "http://127.0.0.1/",
    "ask": "http://127.0.0.1/ask/",
    "medical": "http://127.0.0.1/medical/",
    "maps": "http://127.0.0.1/maps/viewer.html",
    "kiwix": "http://127.0.0.1/kiwix/",
    "mesh": "http://127.0.0.1/mesh/",
    "notes": "http://127.0.0.1/ops/",
    "tools": "http://127.0.0.1/tools/",
    "translate": "http://127.0.0.1/translate/",
    "media": "http://127.0.0.1/media/",
    "vault": "http://127.0.0.1/vault/",
    "knowledge": "http://127.0.0.1/knowledge/",
    "settings": "http://127.0.0.1/settings/",
}
POWER_MODES = {"full", "balanced", "cool", "mesh", "maps", "ai-on", "ai-off"}

SERVICE_CATALOG: tuple[dict[str, Any], ...] = (
    {"key": "nginx", "unit": "nginx.service", "label": "Nginx web", "description": "Dashboard web server", "manageable": False, "critical": True},
    {"key": "bothy-settings-api", "unit": "bothy-settings-api.service", "label": "Settings API", "description": "This protected control service", "manageable": False, "critical": True},
    {"key": "bothy-api-gateway", "unit": "bothy-api-gateway.service", "label": "API gateway", "description": "Authenticated same-origin application action gateway", "manageable": False, "critical": True},
    {"key": "bothy-status-api", "unit": "bothy-status-api.service", "label": "Status API", "description": "Header temperature and system status", "manageable": True, "critical": False},
    {"key": "bothy-kiwix", "unit": "bothy-kiwix.service", "label": "Kiwix library", "description": "Offline ZIM library", "manageable": True, "critical": False},
    {"key": "bothy-kiwix-delayed-start", "unit": "bothy-kiwix-delayed-start.timer", "label": "Kiwix delayed start", "description": "Boot timer that starts Kiwix after the kiosk", "manageable": False, "critical": False},
    {"key": "ollama", "unit": "ollama.service", "label": "Ollama AI", "description": "Local language-model runtime", "manageable": True, "critical": False,
     "needs": "/usr/local/bin/ollama", "hint": "Not installed. Add it with the installer's Ask AI option, or: sudo bothy content ai"},
    {"key": "bothy-ask", "unit": "bothy-ask.service", "label": "Ask AI web", "description": "Offline retrieval and answer interface", "manageable": True, "critical": False},
    {"key": "bothy-meshtastic-demo", "unit": "bothy-meshtastic-demo.service", "label": "Mesh bridge", "description": "Meshtastic messaging bridge", "manageable": True, "critical": False},
    {"key": "bothy-mesh-settings", "unit": "bothy-mesh-settings.service", "label": "Mesh settings", "description": "Meshtastic radio configuration API", "manageable": True, "critical": False},
    {"key": "bothy-media-api", "unit": "bothy-media-api.service", "label": "Media library", "description": "Local media index and playback API", "manageable": True, "critical": False},
    {"key": "bothy-translator-api", "unit": "bothy-translator-api.service", "label": "Translator", "description": "Local free-text translation API", "manageable": True, "critical": False},
    {"key": "bothy-vault", "unit": "bothy-vault.socket", "label": "Secure Vault", "description": "Loopback-only encrypted Vault socket", "manageable": True, "critical": False},
)
SERVICE_BY_KEY = {item["key"]: item for item in SERVICE_CATALOG}


def run(cmd: list[str], timeout: float = 20.0) -> tuple[int, str, str]:
    try:
        completed = subprocess.run(
            cmd,
            check=False,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=timeout,
        )
        return completed.returncode, completed.stdout.strip(), completed.stderr.strip()
    except subprocess.TimeoutExpired as exc:
        return 124, (exc.stdout or "").strip() if isinstance(exc.stdout, str) else "", f"timeout after {timeout:g}s"
    except Exception as exc:  # pragma: no cover - defensive boundary
        return 1, "", str(exc)


def json_file(path: Path, default: Any) -> Any:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
        return value
    except Exception:
        return default


def atomic_json(path: Path, value: Any, mode: int = 0o600) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.tmp.{os.getpid()}")
    temporary.write_text(json.dumps(value, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    os.chmod(temporary, mode)
    os.replace(temporary, path)


# Read the monitor's existing snapshot. Do not start a second hardware poller.
ENERGY_PATH = STATE_PATH.with_name("energy-24h.json")


def battery_point(sample, now):
    if not sample.get("ok") or not 0 <= now - sample.get("timestamp_epoch", 0) <= 120:
        return None
    battery = sample.get("battery", {})
    percent = battery.get("estimated_percent")
    watts = battery.get("net_power_w")
    if not isinstance(percent, (float, int)) or not 0 <= percent <= 100:
        return None
    return {"at": int(sample["timestamp_epoch"]), "percent": percent,
            "watts": watts if isinstance(watts, (float, int)) and abs(watts) < 10000 else None,
            "charging": sample.get("operating_state") == "charging",
            "external": bool(sample.get("charger_present"))}


def energy_samples(now):
    values = json_file(ENERGY_PATH, [])
    return [v for v in values if isinstance(v, dict) and now - 86400 <= v.get("at", 0) <= now][-288:]


def record_energy():
    while True:
        try:
            now = time.time()
            point = battery_point(json_file(Path("/run/bothy-ups-monitor/status.json"), {}), now)
            if point:
                history = energy_samples(now)
                if not history or point["at"] - history[-1]["at"] >= 295:
                    atomic_json(ENERGY_PATH, (history + [point])[-288:], 0o600)
        except (ValueError, TypeError, OSError, AttributeError) as error:
            print("Battery history unavailable:", error, flush=True)
        time.sleep(300)


def service_metrics():
    # cgroup v2 counters include child processes. Measure all workers in one interval.
    root = Path("/sys/fs/cgroup/system.slice")
    units = {item["unit"]: item["label"] for item in SERVICE_CATALOG}
    units.update({"bothy-media-api.service": "Media", "bothy-library.service": "Library",
                  "bothy-gaming.service": "Games", "bothy-sdr.service": "Radio", "bothy-maps.service": "Maps"})
    for path in root.glob("bothy-*.service"):
        units.setdefault(path.name, path.stem.removeprefix("bothy-"))

    def memory(unit):
        try:
            return int((root / unit / "memory.current").read_text())
        except OSError:
            # Raspberry Pi OS can ship without the memory controller. Resident pages
            # are still available per process; shared pages can be counted twice.
            pages = []
            for pid in (root / unit / "cgroup.procs").read_text().split():
                try:
                    pages.append(int(Path("/proc", pid, "statm").read_text().split()[1]))
                except (OSError, ValueError, IndexError):
                    continue
            return sum(pages) * os.sysconf("SC_PAGE_SIZE") if pages else None

    def sample():
        result = {}
        for unit in units:
            if not unit.endswith(".service"):
                continue
            try:
                cpu = dict(line.split() for line in (root / unit / "cpu.stat").read_text().splitlines())
                result[unit] = int(cpu["usage_usec"])
            except (OSError, KeyError, ValueError):
                continue
        return result

    start = time.monotonic()
    before = sample()
    time.sleep(0.35)
    after = sample()
    elapsed = (time.monotonic() - start) * 1000000
    services = []
    for key, cpu in after.items():
        if key in before and cpu >= before[key]:
            try:
                used = memory(key)
            except (OSError, ValueError):
                used = None
            services.append({"name": units[key], "unit": key, "memory": used,
                             "cpu": round(100 * (cpu - before[key]) / elapsed, 1)})
    return sorted(services, key=lambda x: (-x["cpu"], -(x["memory"] or 0)))


def read_state() -> dict[str, Any]:
    value = json_file(STATE_PATH, {})
    return value if isinstance(value, dict) else {}


def write_state(**values: Any) -> None:
    state = read_state()
    state.update(values)
    state["updated_utc"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    try:
        atomic_json(STATE_PATH, state, 0o600)
    except OSError:
        pass


def service_statuses(items: tuple[dict[str, Any], ...]) -> list[dict[str, Any]]:
    """Every service's state from one systemctl call: the Settings page asks again every 20 seconds."""
    names = ("LoadState", "ActiveState", "UnitFileState")
    # One block of NAME=value lines per unit, in the order asked for, with an empty line between them.
    rc, out, error = run(["systemctl", "show", "-p", ",".join(names), *(str(item["unit"]) for item in items)], timeout=10)
    blocks = [dict(line.split("=", 1) for line in block.splitlines() if "=" in line) for block in out.split("\n\n")]
    if rc != 0 or len(blocks) != len(items):
        error = error or "systemctl did not answer for every service"
        blocks = [{} for _ in items]
    else:
        error = ""
    result = []
    for item, block in zip(items, blocks):
        load, active, enabled = (block.get(name, "") for name in names)
        present = load not in {"", "not-found"}
        # A unit whose program comes later (Ollama) counts as not installed until the program is there.
        if present and item.get("needs") and not os.path.exists(str(item["needs"])):
            present = False
        result.append({
            **item,
            "present": present,
            "active": active or "inactive",
            "enabled": enabled or ("not-found" if load == "not-found" else "disabled"),
            "error": error,
            "enabled_error": error,
        })
    return result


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


def temp_c() -> float | None:
    for path in temp_paths():
        try:
            value = float(path.read_text().strip())
            return round(value / 1000 if value > 1000 else value, 1)
        except (OSError, ValueError):
            continue
    rc, out, _ = run(["vcgencmd", "measure_temp"], timeout=4)
    match = re.search(r"temp=([0-9.]+)", out) if rc == 0 else None
    return float(match.group(1)) if match else None


def throttle() -> str:
    rc, out, _ = run(["vcgencmd", "get_throttled"], timeout=4)
    if rc != 0 or not out:
        return "--"
    return "OK" if out.endswith("0x0") else out.replace("throttled=", "")


def primary_ip() -> str:
    _, out, _ = run(["hostname", "-I"], timeout=4)
    return out.split()[0] if out.split() else ""


def cpu_info() -> dict[str, Any]:
    root = Path("/sys/devices/system/cpu/cpu0/cpufreq")

    def read_int(name: str) -> int | None:
        try:
            return int((root / name).read_text().strip())
        except (OSError, ValueError):
            return None

    def read_text(name: str) -> str:
        try:
            return (root / name).read_text().strip()
        except OSError:
            return ""

    current = read_int("scaling_cur_freq")
    maximum = read_int("scaling_max_freq")
    return {
        "current_mhz": round(current / 1000) if current else None,
        "max_mhz": round(maximum / 1000) if maximum else None,
        "governor": read_text("scaling_governor"),
        "available_governors": read_text("scaling_available_governors").split(),
    }


def disk_info(path: str = bothy_conf.CONTENT) -> dict[str, Any]:
    try:
        usage = shutil.disk_usage(path)
        percent = round(usage.used / usage.total * 100) if usage.total else 0
        return {
            "path": path,
            "total_gb": round(usage.total / 1024**3, 1),
            "used_gb": round(usage.used / 1024**3, 1),
            "free_gb": round(usage.free / 1024**3, 1),
            "percent": f"{percent}%",
        }
    except OSError:
        return {}


def _radio_blocked(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    return str(value or "").strip().lower() in {"1", "yes", "true", "on", "blocked"}


def _normalize_radio(value: Any, source: str = "unknown") -> dict[str, Any]:
    item = value if isinstance(value, dict) else {}
    return {
        "present": bool(item.get("present", False)),
        "blocked": _radio_blocked(item.get("blocked", False)),
        "partially_blocked": bool(item.get("partially_blocked", False)),
        "soft_blocked": _radio_blocked(item.get("soft_blocked", False)),
        "hard_blocked": _radio_blocked(item.get("hard_blocked", False)),
        "devices": [str(device) for device in (item.get("devices") or []) if str(device).strip()][:16],
        "source": str(item.get("source") or source),
        "state_limited": bool(item.get("state_limited", False)),
    }


def _local_rfkill_status() -> dict[str, Any]:
    result: dict[str, Any] = {
        "wifi": {"blocked": False, "present": False, "source": "local-fallback"},
        "bluetooth": {"blocked": False, "present": False, "source": "local-fallback"},
    }
    rc, out, _ = run(["rfkill", "-J"], timeout=5)
    if rc == 0 and out:
        try:
            payload = json.loads(out)
            devices = payload.get("rfkilldevices") or payload.get("rfkill") or payload.get("devices") or []
            grouped: dict[str, list[bool]] = {"wifi": [], "bluetooth": []}
            names: dict[str, list[str]] = {"wifi": [], "bluetooth": []}
            for device in devices if isinstance(devices, list) else []:
                if not isinstance(device, dict):
                    continue
                kind = str(device.get("type", "")).lower()
                target = "wifi" if any(token in kind for token in ("wlan", "wifi", "wireless")) else "bluetooth" if "bluetooth" in kind else ""
                if not target:
                    continue
                grouped[target].append(_radio_blocked(device.get("soft")) or _radio_blocked(device.get("hard")))
                names[target].append(str(device.get("device") or device.get("name") or device.get("id") or target))
            for target in ("wifi", "bluetooth"):
                if grouped[target]:
                    result[target] = {
                        "present": True,
                        "blocked": all(grouped[target]),
                        "partially_blocked": any(grouped[target]) and not all(grouped[target]),
                        "devices": names[target],
                        "source": "local-rfkill-json",
                    }
            return result
        except (ValueError, TypeError):
            pass
    _, out, _ = run(["rfkill", "list"], timeout=5)
    result["wifi"]["present"] = bool(re.search(r"Wireless|WLAN|phy", out, re.I))
    result["wifi"]["blocked"] = bool(re.search(r"(?:Wireless LAN|phy)[\s\S]*?Soft blocked: yes", out, re.I))
    result["bluetooth"]["present"] = bool(re.search(r"Bluetooth", out, re.I))
    result["bluetooth"]["blocked"] = bool(re.search(r"Bluetooth[\s\S]*?Soft blocked: yes", out, re.I))
    return result


def rfkill_status() -> dict[str, Any]:
    # The long-running Settings API uses PrivateDevices=yes, so /dev/rfkill is
    # intentionally hidden from it. Read radio state through the short-lived,
    # root-owned helper instead of weakening the API sandbox.
    try:
        response = helper_call("radio-status", timeout=10)
        radios = response.get("radios") if isinstance(response, dict) else None
        if isinstance(radios, dict):
            return {
                "wifi": _normalize_radio(radios.get("wifi"), str(response.get("source") or "privileged-helper")),
                "bluetooth": _normalize_radio(radios.get("bluetooth"), str(response.get("source") or "privileged-helper")),
            }
    except Exception:
        pass
    return _local_rfkill_status()


def brightness_status() -> dict[str, Any]:
    root = Path("/sys/class/backlight")
    if not root.is_dir():
        return {"available": False, "reason": "This screen's brightness can't be changed from here. Use the buttons on the screen."}
    for device in root.iterdir():
        try:
            current = int((device / "brightness").read_text().strip())
            maximum = int((device / "max_brightness").read_text().strip())
            if maximum > 0:
                return {
                    "available": True,
                    "device": device.name,
                    "current": current,
                    "max": maximum,
                    "percent": round(current / maximum * 100),
                    "reason": "",
                }
        except (OSError, ValueError):
            continue
    return {"available": False, "reason": "This screen's brightness can't be changed from here."}


def kiosk_session() -> dict[str, Any]:
    try:
        account = pwd.getpwnam(USER_NAME)
    except KeyError:
        return {"available": False, "reason": f"User {USER_NAME} does not exist."}
    runtime = Path(f"/run/user/{account.pw_uid}")
    wayland = next((candidate.name for candidate in sorted(runtime.glob("wayland-*")) if candidate.is_socket()), "") if runtime.is_dir() else ""
    labwc = False
    for proc in Path("/proc").glob("[0-9]*"):
        try:
            if proc.stat().st_uid != account.pw_uid:
                continue
            command = (proc / "comm").read_text(errors="ignore").strip()
            if command == "labwc":
                labwc = True
                break
        except OSError:
            continue
    return {"available": bool(wayland and labwc), "wayland_display": wayland, "labwc": labwc, "uid": account.pw_uid}


def screen_power_status() -> dict[str, Any]:
    session = kiosk_session()
    if shutil.which("wlr-randr") and session.get("available"):
        return {"available": True, "method": "wlr-randr", "reason": ""}
    return {
        "available": False,
        "method": "none",
        "reason": "The screen can't be switched from here because the program wlr-randr isn't installed.",
    }


def safe_legacy_config() -> tuple[str, str]:
    url = KIOSK_TARGETS["home"]
    zoom = "auto"
    try:
        for raw in LEGACY_CONFIG.read_text(errors="ignore").splitlines():
            key, separator, value = raw.partition("=")
            if not separator:
                continue
            key = key.strip()
            value = value.strip().strip('"\'')
            if key == "BOTHY_KIOSK_URL":
                url = value
            elif key == "BOTHY_KIOSK_ZOOM":
                zoom = value
    except OSError:
        pass
    return url, zoom


def target_for_url(url: str) -> str:
    for key, expected in KIOSK_TARGETS.items():
        if url == expected:
            return key
    return "custom"


KIOSK_LOADING = "http://127.0.0.1/boot/?"


def active_kiosk() -> dict[str, Any]:
    try:
        uid = pwd.getpwnam(USER_NAME).pw_uid
    except KeyError:
        return {"running": False, "pid": None, "zoom": None, "url": None}
    candidates: list[tuple[int, int, list[str]]] = []
    for proc in Path("/proc").glob("[0-9]*"):
        try:
            if proc.stat().st_uid != uid:
                continue
            raw = (proc / "cmdline").read_bytes()
            args = [part.decode("utf-8", "replace") for part in raw.split(b"\0") if part]
            if len(args) == 1 and " --" in args[0]:
                # Chromium rewrites its command line into one space-separated string.
                args = args[0].split(" ")
            if not args or "chromium" not in Path(args[0]).name:
                continue
            if f"--user-data-dir={KIOSK_PROFILE}" not in args:
                continue
            # Chromium renderer/GPU subprocesses can repeat --user-data-dir. The
            # browser process is the one that carries --kiosk, the scale factor
            # and the launch URL, so prefer it deterministically.
            score = 0
            if "--kiosk" in args:
                score += 8
            if any(arg.startswith("--force-device-scale-factor=") for arg in args):
                score += 4
            if any(arg.startswith(("http://", "https://")) for arg in args):
                score += 2
            if not any(arg.startswith("--type=") for arg in args):
                score += 1
            candidates.append((score, -int(proc.name), args))
        except (OSError, ValueError):
            continue
    if not candidates:
        return {"running": False, "pid": None, "zoom": None, "url": None}
    score, negative_pid, args = max(candidates, key=lambda item: (item[0], item[1]))
    pid = -negative_pid
    zoom = next((arg.split("=", 1)[1] for arg in args if arg.startswith("--force-device-scale-factor=")), None)
    url = next((arg for arg in reversed(args) if arg.startswith(("http://", "https://"))), None)
    # The kiosk opens the loading page first (web/boot/, bothy-kiosk); the start page is its ?to=.
    if url and url.startswith(KIOSK_LOADING):
        to = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query).get("to", ["/"])[0]
        url = "http://127.0.0.1" + (to if to.startswith("/") and not to.startswith("//") else "/")
    return {"running": True, "pid": pid, "zoom": zoom, "url": url, "browser_score": score}


def kiosk_config() -> dict[str, Any]:
    payload = json_file(CONFIG_JSON, {})
    if not payload:
        # The desktop user's home folder is usually 0700, so this service can't read config.json itself.
        try:
            payload = helper_call("kiosk-config", {}, timeout=10)
        except Exception:  # noqa: BLE001 - fall back to the defaults below
            payload = {}
    if isinstance(payload, dict):
        target = str(payload.get("target", ""))
        url = str(payload.get("url", ""))
        zoom = str(payload.get("zoom", ""))
    else:
        target = url = zoom = ""
    if target not in KIOSK_TARGETS:
        legacy_url, legacy_zoom = safe_legacy_config()
        url = url if url in KIOSK_TARGETS.values() else legacy_url
        target = target_for_url(url)
        zoom = zoom or legacy_zoom
    if target not in KIOSK_TARGETS:
        target = "home"
    url = KIOSK_TARGETS[target]
    if zoom not in KIOSK_ZOOMS:
        zoom = "auto"
    active = active_kiosk()
    try:  # the running browser reports e.g. "1.0" for "1.00"; "auto" is whatever fits the screen
        zoom_differs = zoom != "auto" and abs(float(active.get("zoom") or 0) - float(zoom)) > 0.001
    except ValueError:
        zoom_differs = True
    restart_required = bool(active.get("running") and (zoom_differs or active.get("url") != url))
    return {
        "target": target,
        "target_key": target,
        "url": url,
        "zoom": zoom,
        "active": active,
        "active_zoom": active.get("zoom"),
        "active_url": active.get("url"),
        "restart_required": restart_required,
        "allowed_targets": list(KIOSK_TARGETS),
        "allowed_zooms": list(KIOSK_ZOOMS),
    }


def command_json(command: list[str], timeout: float = 10.0) -> dict[str, Any]:
    rc, out, err = run(command, timeout=timeout)
    if rc != 0:
        return {"ok": False, "error": err or out or f"command exited {rc}"}
    try:
        value = json.loads(out)
        return value if isinstance(value, dict) else {"ok": False, "error": "invalid JSON response"}
    except ValueError:
        return {"ok": False, "error": "invalid JSON response", "output": out[-1000:]}


def power_status() -> dict[str, Any]:
    if not Path(POWER_TOOL).is_file():
        return {"ok": False, "error": f"Missing {POWER_TOOL}", "inferred_profile": "manual"}
    return command_json([POWER_TOOL, "status", "--json"], timeout=12)


def backup_status() -> dict[str, Any]:
    if not Path(BACKUP_TOOL).is_file():
        return {"ok": False, "error": f"Missing {BACKUP_TOOL}", "destinations": {}}
    try:
        return helper_call("backup-status", timeout=20)
    except HelperError as exc:
        # Preserve diagnostics when the helper socket is temporarily unavailable.
        fallback = command_json([BACKUP_TOOL, "--status", "--json"], timeout=12)
        if fallback.get("ok"):
            fallback["status_source"] = "unprivileged-fallback"
            fallback["status_warning"] = str(exc)
            return fallback
        return {
            "ok": False,
            "error": f"Backup status unavailable: {exc}",
            "destinations": {},
            "fallback": fallback,
        }


def status_payload() -> dict[str, Any]:
    temperature = temp_c()
    service_values = service_statuses(SERVICE_CATALOG)
    services = {item["key"]: item for item in service_values}
    power = power_status()
    mode = str(power.get("inferred_profile") or power.get("selected_profile") or "manual")
    backups = backup_status()
    return {
        "ok": True,
        "api_version": API_VERSION,
        "hostname": socket.gethostname(),
        "primary_ip": primary_ip(),
        "local_time": time.strftime("%H:%M"),
        "temp_c": temperature,
        "temp_display": f"{temperature:.1f}°C" if isinstance(temperature, (int, float)) else "--.-°C",
        "throttle_short": throttle(),
        "cpu": cpu_info(),
        "data_disk": disk_info(bothy_conf.CONTENT),
        "services": services,
        "service_catalog": service_values,
        "radios": rfkill_status(),
        "display": {"brightness": brightness_status(), "screen_power": screen_power_status()},
        "brightness": brightness_status(),  # compatibility with the previous frontend
        "kiosk": kiosk_config(),
        "power_mode": mode,
        "power": power,
        "backups": backups,
        "last_action": read_state().get("last_action"),
        "apps": apps_status(),
        "look": look_status(),
    }


def look_status() -> dict[str, Any]:
    """The device's design and theme (bothy look) and every design's themes, for Settings > Appearance."""
    current = bothy_look.setting()
    return {"design": current["design"], "theme": current["theme"],
            "designs": [{"id": design, "en": en, "de": de,
                         "themes": [{"id": t, "en": t_en, "de": t_de} for t, (t_en, t_de) in themes.items()]}
                        for design, (en, de, themes) in bothy_look.DESIGNS.items()]}


def apps_status() -> dict[str, Any]:
    """The apps that can be switched off, for Settings > Services (the same list as `bothy apps`)."""
    off = set(bothy_apps.off())
    return {"off": [a for a in bothy_apps.APPS if a in off],
            "list": [{"id": app, "en": en, "de": de, "services": len(units), "on": app not in off}
                     for app, (en, de, units) in bothy_apps.APPS.items()]}


# The audio output helper runs as the desktop user's own service on 127.0.0.1:8791. The page reaches
# it only through these Settings routes, so a Settings session (and the PIN off the device) is needed.
AUDIO_HELPER = "http://127.0.0.1:8791"


def audio_call(path: str, body: dict[str, Any] | None = None) -> tuple[int, dict[str, Any]]:
    data = None if body is None else json.dumps(body).encode("utf-8")
    request = urllib.request.Request(AUDIO_HELPER + path, data=data, method="GET" if body is None else "POST",
                                     headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=8) as response:
            return response.status, json.loads(response.read(256 * 1024) or b"{}")
    except urllib.error.HTTPError as exc:
        try:
            return exc.code, json.loads(exc.read(64 * 1024) or b"{}")
        except ValueError:
            return exc.code, {"ok": False, "error": f"audio helper answered {exc.code}"}
    except (OSError, ValueError) as exc:
        return 503, {"ok": False, "error": f"audio helper unavailable: {exc}"}


class HelperError(RuntimeError):
    def __init__(self, message: str, details: dict[str, Any] | None = None):
        super().__init__(message)
        self.details = details or {}


def helper_call(command: str, args: dict[str, Any] | None = None, timeout: float = 60.0) -> dict[str, Any]:
    request = {"command": command, "args": args or {}, "request_id": secrets.token_hex(8)}
    raw = (json.dumps(request, separators=(",", ":")) + "\n").encode("utf-8")
    client = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    client.settimeout(timeout)
    try:
        client.connect(HELPER_SOCKET)
        client.sendall(raw)
        client.shutdown(socket.SHUT_WR)
        chunks: list[bytes] = []
        total = 0
        while True:
            chunk = client.recv(65536)
            if not chunk:
                break
            chunks.append(chunk)
            total += len(chunk)
            if total > 2 * 1024 * 1024:
                raise HelperError("Privileged helper response was too large")
    except (OSError, TimeoutError) as exc:
        raise HelperError(f"Privileged helper unavailable: {exc}") from exc
    finally:
        client.close()
    response_text = b"".join(chunks).decode("utf-8", "replace").strip()
    try:
        response = json.loads(response_text)
    except ValueError as exc:
        raise HelperError("Privileged helper returned invalid JSON", {"output": response_text[-1000:]}) from exc
    if not isinstance(response, dict):
        raise HelperError("Privileged helper returned an invalid response")
    if response.get("ok") is False:
        raise HelperError(str(response.get("error") or response.get("message") or "Privileged action failed"), response)
    return response


@dataclass(frozen=True)
class SecurityConfig:
    salt: bytes
    pin_hash: bytes
    iterations: int
    session_secret: bytes
    session_seconds: int


class SecurityStore:
    def __init__(self, path: Path) -> None:
        self.path = path
        self._lock = threading.RLock()
        self._mtime_ns = -1
        self._config: SecurityConfig | None = None

    def load(self) -> SecurityConfig:
        with self._lock:
            stat_result = self.path.stat()
            if self._config is not None and stat_result.st_mtime_ns == self._mtime_ns:
                return self._config
            payload = json.loads(self.path.read_text(encoding="utf-8"))
            config = SecurityConfig(
                salt=base64.urlsafe_b64decode(str(payload["pin_salt"]) + "=="),
                pin_hash=base64.urlsafe_b64decode(str(payload["pin_hash"]) + "=="),
                iterations=int(payload.get("iterations", 250_000)),
                session_secret=base64.urlsafe_b64decode(str(payload["session_secret"]) + "=="),
                session_seconds=max(300, min(86_400, int(payload.get("session_seconds", 3600)))),
            )
            self._mtime_ns = stat_result.st_mtime_ns
            self._config = config
            return config


SECURITY = SecurityStore(SECURITY_PATH)
AUDIT_LOCK = threading.RLock()


def sanitize_audit_value(value: Any, depth: int = 0) -> Any:
    if depth > 3:
        return "<depth-limit>"
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if isinstance(value, str):
        return value[:500]
    if isinstance(value, list):
        return [sanitize_audit_value(item, depth + 1) for item in value[:20]]
    if isinstance(value, dict):
        clean: dict[str, Any] = {}
        for key, item in list(value.items())[:40]:
            lowered = str(key).lower()
            if any(token in lowered for token in ("pin", "password", "passwd", "secret", "token", "cookie", "authorization")):
                clean[str(key)] = "<redacted>"
            else:
                clean[str(key)] = sanitize_audit_value(item, depth + 1)
        return clean
    return str(value)[:500]


def audit_key() -> bytes:
    try:
        value = AUDIT_KEY_PATH.read_bytes()
    except OSError as exc:
        raise RuntimeError(f"Settings audit key is unavailable: {exc}") from exc
    if len(value) < 32:
        raise RuntimeError("Settings audit key is invalid")
    return value


def audit_signature(record: dict[str, Any]) -> str:
    raw = json.dumps(record, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode("utf-8")
    return hmac.new(audit_key(), raw, hashlib.sha256).hexdigest()


def read_audit_records() -> tuple[list[dict[str, Any]], bool, str]:
    try:
        lines = [line for line in AUDIT_PATH.read_text(encoding="utf-8").splitlines() if line.strip()]
    except OSError:
        return [], True, ""
    records: list[dict[str, Any]] = []
    previous = ""
    valid = True
    error = ""
    for line_number, line in enumerate(lines, start=1):
        try:
            item = json.loads(line)
        except ValueError:
            valid = False; error = f"invalid JSON at audit line {line_number}"; break
        if not isinstance(item, dict):
            valid = False; error = f"invalid record at audit line {line_number}"; break
        supplied = str(item.get("hmac") or "")
        core = {key: value for key, value in item.items() if key != "hmac"}
        if str(core.get("previous_hmac") or "") != previous or not hmac.compare_digest(supplied, audit_signature(core)):
            valid = False; error = f"audit chain mismatch at line {line_number}"; break
        records.append(item)
        previous = supplied
    return records, valid, error


def append_audit(action: str, outcome: str, message: str, details: Any = None, local_client: bool = False) -> None:
    with AUDIT_LOCK:
        records, valid, _ = read_audit_records()
        if not valid:
            # Do not overwrite evidence of a broken chain. Record the event only in state.json.
            write_state(audit_warning="Audit chain verification failed; new entries are paused until the file is reviewed.")
            return
        previous = str(records[-1].get("hmac") or "") if records else ""
        core = {
            "seq": int(records[-1].get("seq", 0)) + 1 if records else 1,
            "time_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "client": "local-kiosk" if local_client else "lan-session",
            "action": str(action)[:80],
            "outcome": str(outcome)[:40],
            "message": str(message)[:500],
            "details": sanitize_audit_value(details or {}),
            "previous_hmac": previous,
        }
        record = {**core, "hmac": audit_signature(core)}
        AUDIT_PATH.parent.mkdir(parents=True, exist_ok=True)
        with AUDIT_PATH.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(record, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n")
        try:
            os.chmod(AUDIT_PATH, 0o600)
        except OSError:
            pass
        if len(records) + 1 > AUDIT_MAX_RECORDS:
            # Keep the complete chain instead of silently truncating it. A future release may add signed rotation.
            write_state(audit_warning=f"Audit log contains more than {AUDIT_MAX_RECORDS} records; export or archive it during maintenance.")


def audit_payload(limit: int = 60) -> dict[str, Any]:
    records, valid, error = read_audit_records()
    visible = []
    for item in records[-max(1, min(limit, 200)):]:
        visible.append({
            "seq": item.get("seq"),
            "time_utc": item.get("time_utc"),
            "client": item.get("client"),
            "action": item.get("action"),
            "outcome": item.get("outcome"),
            "message": item.get("message"),
            "details": item.get("details") or {},
        })
    return {"valid": valid, "error": error, "records": len(records), "entries": visible}


def previous_verified_profile() -> str:
    current = power_status()
    current_mode = str(current.get("selected_profile") or current.get("inferred_profile") or "")
    records, valid, _ = read_audit_records()
    if not valid:
        return ""
    for item in reversed(records):
        if item.get("action") not in {"profile", "previous-profile"}:
            continue
        if item.get("outcome") not in {"active", "completed", "verified"}:
            continue
        details = item.get("details") or {}
        request = details.get("request") if isinstance(details, dict) else {}
        mode = str((request or {}).get("mode") or (details.get("mode") if isinstance(details, dict) else ""))
        if mode in POWER_MODES and mode != current_mode:
            return mode
    return ""


def operations_payload() -> dict[str, Any]:
    try:
        operations = helper_call("operations-status", timeout=60)
    except HelperError as exc:
        operations = {"ok": False, "error": str(exc), "details": exc.details}
    previous = previous_verified_profile()
    return {
        "ok": operations.get("ok") is not False,
        "operations": operations,
        "audit": audit_payload(),
        "previous_profile": previous,
    }


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def b64url_decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def verify_pin(pin: str) -> bool:
    config = SECURITY.load()
    candidate = hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), config.salt, config.iterations)
    return hmac.compare_digest(candidate, config.pin_hash)


def issue_session(client_ip: str, local_client: bool) -> tuple[str, dict[str, Any]]:
    config = SECURITY.load()
    now = int(time.time())
    payload = {
        "v": 1,
        "ip": client_ip,
        "local": bool(local_client),
        "csrf": b64url(secrets.token_bytes(24)),
        "iat": now,
        "exp": now + config.session_seconds,
        "nonce": b64url(secrets.token_bytes(16)),
    }
    encoded = b64url(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    signature = b64url(hmac.new(config.session_secret, encoded.encode("ascii"), hashlib.sha256).digest())
    return f"{encoded}.{signature}", payload


def decode_session(token: str, client_ip: str) -> dict[str, Any] | None:
    try:
        encoded, signature = token.split(".", 1)
        config = SECURITY.load()
        expected = b64url(hmac.new(config.session_secret, encoded.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(expected, signature):
            return None
        payload = json.loads(b64url_decode(encoded).decode("utf-8"))
        if not isinstance(payload, dict):
            return None
        if int(payload.get("exp", 0)) <= int(time.time()):
            return None
        if not hmac.compare_digest(str(payload.get("ip", "")), client_ip):
            return None
        return payload
    except Exception:
        return None


class LoginLimiter:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._failures: dict[str, list[float]] = {}

    def allowed(self, client_ip: str) -> tuple[bool, int]:
        now = time.monotonic()
        with self._lock:
            recent = [stamp for stamp in self._failures.get(client_ip, []) if now - stamp < 600]
            self._failures[client_ip] = recent
            if len(recent) < 5:
                return True, 0
            wait = max(1, int(600 - (now - recent[0])))
            return False, wait

    def failure(self, client_ip: str) -> None:
        with self._lock:
            self._failures.setdefault(client_ip, []).append(time.monotonic())

    def success(self, client_ip: str) -> None:
        with self._lock:
            self._failures.pop(client_ip, None)


LOGIN_LIMITER = LoginLimiter()


class SettingsServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "BothySettings/2"

    def log_message(self, fmt: str, *args: object) -> None:
        return

    def client_ip(self) -> str:
        value = self.headers.get("X-Bothy-Client-IP", "").strip()
        return value or self.client_address[0]

    def is_local_client(self) -> bool:
        if not bothy_conf.own_name(self.headers.get("Host")):
            return False  # a website opened on the device, whose name leads here
        try:
            return socket.inet_pton(socket.AF_INET, self.client_ip()) is not None and self.client_ip().startswith("127.")
        except OSError:
            return self.client_ip() == "::1"

    def proxy_ok(self) -> bool:
        peer = self.client_address[0]
        peer_local = peer == "::1" or peer.startswith("127.")
        return peer_local and hmac.compare_digest(self.headers.get("X-Bothy-Proxy", ""), PROXY_MARKER)

    def cookie_token(self) -> str:
        jar = cookies.SimpleCookie()
        try:
            jar.load(self.headers.get("Cookie", ""))
            morsel = jar.get(SESSION_COOKIE)
            return morsel.value if morsel else ""
        except cookies.CookieError:
            return ""

    def session(self) -> dict[str, Any] | None:
        token = self.cookie_token()
        return decode_session(token, self.client_ip()) if token else None

    def https(self) -> bool:
        # nginx passes the scheme it was reached on (proxy_ok makes sure the request came through it).
        return self.headers.get("X-Forwarded-Proto", "").strip().lower() == "https"

    def set_session_cookie(self, token: str, max_age: int) -> str:
        secure = "; Secure" if self.https() else ""
        return f"{SESSION_COOKIE}={token}; Path={SESSION_PATH}; Max-Age={max_age}; HttpOnly; SameSite=Strict{secure}"

    def clear_session_cookie(self) -> str:
        secure = "; Secure" if self.https() else ""
        return f"{SESSION_COOKIE}=; Path={SESSION_PATH}; Max-Age=0; HttpOnly; SameSite=Strict{secure}"

    def end_json(self, value: Any, code: int = 200, headers: list[tuple[str, str]] | None = None) -> None:
        raw = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Pragma", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        for name, item in headers or []:
            self.send_header(name, item)
        self.end_headers()
        if self.command != "HEAD":
            try:
                self.wfile.write(raw)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def send_file(self, path: Path, filename: str) -> None:
        try:
            size = path.stat().st_size
            handle = path.open("rb")
        except OSError as exc:
            self.end_json({"ok": False, "error": f"Diagnostics file is unavailable: {exc}"}, 404)
            return
        safe_name = re.sub(r"[^A-Za-z0-9._-]+", "-", filename) or "bothy-diagnostics.tar.gz"
        self.send_response(200)
        self.send_header("Content-Type", "application/gzip")
        self.send_header("Content-Length", str(size))
        self.send_header("Content-Disposition", f'attachment; filename="{safe_name}"')
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":
            try:
                shutil.copyfileobj(handle, self.wfile, length=1024 * 1024)
            except (BrokenPipeError, ConnectionResetError):
                pass
        handle.close()

    def read_json(self) -> dict[str, Any]:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as exc:
            raise ValueError("Invalid Content-Length") from exc
        if length < 0 or length > MAX_BODY:
            raise ValueError("Request body is too large")
        content_type = self.headers.get("Content-Type", "")
        if length and not content_type.lower().startswith("application/json"):
            raise ValueError("Content-Type must be application/json")
        raw = self.rfile.read(length) if length else b"{}"
        try:
            payload = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, ValueError) as exc:
            raise ValueError("Invalid JSON body") from exc
        if not isinstance(payload, dict):
            raise ValueError("JSON body must be an object")
        return payload

    def origin_ok(self) -> bool:
        fetch_site = self.headers.get("Sec-Fetch-Site", "").lower()
        if fetch_site == "cross-site":
            return False
        host = self.headers.get("Host", "").lower()
        origin = self.headers.get("Origin", "")
        referer = self.headers.get("Referer", "")
        if origin:
            parsed = urlsplit(origin)
            return parsed.scheme in {"http", "https"} and parsed.netloc.lower() == host
        if referer:
            parsed = urlsplit(referer)
            return parsed.scheme in {"http", "https"} and parsed.netloc.lower() == host
        return False

    def require_session(self, require_csrf: bool = False) -> dict[str, Any] | None:
        session = self.session()
        if session is None:
            self.end_json({"ok": False, "error": "authentication required", "authentication_required": True}, 401)
            return None
        if require_csrf:
            supplied = self.headers.get("X-Bothy-CSRF", "")
            expected = str(session.get("csrf", ""))
            if not supplied or not hmac.compare_digest(supplied, expected):
                self.end_json({"ok": False, "error": "invalid CSRF token"}, 403)
                return None
            if not self.origin_ok():
                self.end_json({"ok": False, "error": "request origin was rejected"}, 403)
                return None
        return session

    def do_OPTIONS(self) -> None:
        if not self.proxy_ok():
            self.end_json({"ok": False, "error": "proxy required"}, 403)
            return
        # No CORS headers are emitted. Same-origin browser requests do not need a preflight.
        self.end_json({"ok": True}, 204)

    def do_HEAD(self) -> None:
        self.do_GET()

    def do_GET(self) -> None:
        if not self.proxy_ok():
            self.end_json({"ok": False, "error": "Settings API is available only through the dashboard proxy"}, 403)
            return
        path = urlsplit(self.path).path.rstrip("/") or "/"
        if path == "/api/auth/status":
            session = self.session()
            headers: list[tuple[str, str]] = []
            if session is None and self.is_local_client():
                token, session = issue_session(self.client_ip(), True)
                headers.append(("Set-Cookie", self.set_session_cookie(token, SECURITY.load().session_seconds)))
            if session is None:
                self.end_json({
                    "ok": False,
                    "authenticated": False,
                    "authentication_required": True,
                    "local_client": False,
                    "message": "Enter the Bothy Settings administrator PIN.",
                }, 401)
                return
            self.end_json({
                "ok": True,
                "authenticated": True,
                "local_client": bool(session.get("local")),
                "csrf_token": session.get("csrf"),
                "expires_at": session.get("exp"),
                "api_version": API_VERSION,
            }, headers=headers)
            return
        if path in {"/api/update", "/api/update/check"}:
            if self.require_session() is None:
                return
            try:
                result = (bothy_update.latest_release() if path.endswith('/check') else {
                    "current": bothy_update.installed_version(), "simulation": bothy_update.SIMULATION,
                    "job": bothy_update.job_status(),
                })
                self.end_json({"ok": True, **result})
            except (OSError, bothy_update.UpdateError) as exc:
                self.end_json({"ok": False, "error": str(exc)}, 502)
            return
        if path == "/api/status":
            session = self.require_session()
            if session is None:
                return
            if urlsplit(self.path).query == "quick=1":
                try:
                    data = helper_call("quick-status", {}, timeout=11)
                    self.end_json({**data, "brightness": brightness_status(), "local_client": bool(session.get("local"))})
                except HelperError as exc:
                    self.end_json({"ok": False, "error": str(exc)}, 503)
                return
            payload = status_payload()
            payload["auth"] = {
                "local_client": bool(session.get("local")),
                "expires_at": session.get("exp"),
            }
            self.end_json(payload)
            return
        if path == "/api/operations":
            if self.require_session() is None:
                return
            self.end_json(operations_payload())
            return
        if path == "/api/backup-center":
            if self.require_session() is None:
                return
            try:
                self.end_json(helper_call("backup-center-status", {}, timeout=120))
            except HelperError as exc:
                self.end_json({"ok": False, "error": str(exc), "details": exc.details}, 500)
            return
        if path == "/api/backup-progress":
            # Written by bothy-backup while it runs (phase, bytes written, expected size); read every second.
            if self.require_session() is None:
                return
            value = json_file(BACKUP_PROGRESS, {})
            running = isinstance(value, dict) and value.get("phase") not in (None, "done", "failed") \
                and time.time() - float(value.get("updated") or 0) < 30
            self.end_json({"ok": True, "running": running, **(value if isinstance(value, dict) else {})})
            return
        if path == "/api/usb-mounts":
            # Cheap enough to poll every few seconds: the Backup page refreshes fully when this list changes.
            # The disks the kernel knows and the automount's folders (made and removed with every stick); the
            # mount table itself isn't used, because this service's sandbox may not see new mounts.
            if self.require_session() is None:
                return
            seen: list[str] = []
            for folder, prefix in ((Path("/sys/block"), "disk:"), (Path("/media") / USER_NAME, "folder:")):
                try:
                    seen.extend(prefix + entry.name for entry in folder.iterdir()
                                if prefix == "folder:" or entry.name.startswith(("sd", "mmcblk", "nvme")))
                except OSError:
                    continue
            self.end_json({"ok": True, "mounts": sorted(seen)})
            return
        if path == "/api/diagnostics/latest":
            if self.require_session() is None:
                return
            try:
                latest = helper_call("operations-latest-diagnostics", timeout=30)
            except HelperError as exc:
                self.end_json({"ok": False, "error": str(exc)}, 404)
                return
            raw_path = str(latest.get("archive") or "")
            candidate = Path(raw_path)
            try:
                resolved = candidate.resolve(strict=True)
            except OSError:
                self.end_json({"ok": False, "error": "No report yet."}, 404)
                return
            allowed = False
            for root in DIAGNOSTIC_ROOTS:
                try:
                    resolved.relative_to(root.resolve())
                    allowed = True
                    break
                except (OSError, ValueError):
                    continue
            if not allowed or not resolved.is_file():
                self.end_json({"ok": False, "error": "Diagnostics path was rejected."}, 403)
                return
            self.send_file(resolved, str(latest.get("filename") or resolved.name))
            return
        if path == "/api/audio":
            if self.require_session() is None:
                return
            code, payload = audio_call("/api/audio")
            self.end_json(payload, code)
            return
        if path == "/api/connectivity":
            if self.require_session() is None:
                return
            try:
                self.end_json(helper_call("connectivity-status", {}, timeout=45))
            except HelperError as exc:
                self.end_json({"ok": False, "error": str(exc), "details": exc.details}, 500)
            return
        if path == "/api/health":
            self.end_json({"ok": True, "api_version": API_VERSION})
            return
        self.end_json({"ok": False, "error": "not found"}, 404)

    def do_POST(self) -> None:
        if not self.proxy_ok():
            self.end_json({"ok": False, "error": "Settings API is available only through the dashboard proxy"}, 403)
            return
        path = urlsplit(self.path).path.rstrip("/") or "/"
        if path == "/api/auth/login":
            if not self.origin_ok():
                self.end_json({"ok": False, "error": "request origin was rejected"}, 403)
                return
            # BOTHY_TLS_V1: from another device the PIN only travels encrypted. (nginx already sends those devices
            # to https://; this holds even if that is changed.) The Bothy's own screen is on the device itself.
            if not self.is_local_client() and not self.https():
                self.end_json({"ok": False, "https_required": True,
                               "error": "Sign in over https:// so the PIN travels encrypted."}, 403)
                return
            allowed, wait = LOGIN_LIMITER.allowed(self.client_ip())
            if not allowed:
                self.end_json({"ok": False, "error": f"Too many failed attempts. Try again in {wait} seconds.", "retry_after": wait}, 429, [("Retry-After", str(wait))])
                return
            try:
                payload = self.read_json()
                pin = str(payload.get("pin", ""))
            except ValueError as exc:
                self.end_json({"ok": False, "error": str(exc)}, 400)
                return
            if not (4 <= len(pin) <= 128) or not verify_pin(pin):
                LOGIN_LIMITER.failure(self.client_ip())
                time.sleep(0.25)
                self.end_json({"ok": False, "error": "Invalid Settings administrator PIN"}, 401)
                return
            LOGIN_LIMITER.success(self.client_ip())
            token, session = issue_session(self.client_ip(), self.is_local_client())
            self.end_json({
                "ok": True,
                "authenticated": True,
                "local_client": bool(session.get("local")),
                "csrf_token": session["csrf"],
                "expires_at": session["exp"],
                "message": "Settings controls unlocked.",
            }, headers=[("Set-Cookie", self.set_session_cookie(token, SECURITY.load().session_seconds))])
            return
        if path == "/api/auth/logout":
            if self.require_session(require_csrf=True) is None:
                return
            self.end_json({"ok": True, "message": "Settings session locked."}, headers=[("Set-Cookie", self.clear_session_cookie())])
            return
        if path == "/api/auth/change-pin":
            session = self.require_session(require_csrf=True)
            if session is None:
                return
            try:
                payload = self.read_json()
                current_pin = str(payload.get("current_pin", ""))
                new_pin = str(payload.get("new_pin", ""))
                confirm_pin = str(payload.get("confirm_pin", ""))
            except ValueError as exc:
                self.end_json({"ok": False, "error": str(exc)}, 400)
                return
            if not PIN_PATTERN.fullmatch(new_pin):
                self.end_json({"ok": False, "error": "The new PIN must contain 4–16 digits."}, 400)
                return
            if new_pin != confirm_pin:
                self.end_json({"ok": False, "error": "The two new PIN entries do not match."}, 400)
                return
            if hmac.compare_digest(current_pin, new_pin):
                self.end_json({"ok": False, "error": "Choose a different PIN."}, 400)
                return
            if not verify_pin(current_pin):
                time.sleep(0.25)
                self.end_json({"ok": False, "error": "The current Settings PIN is incorrect."}, 403)
                return
            try:
                result = helper_call("change-pin", {"pin": new_pin}, timeout=30)
            except HelperError as exc:
                self.end_json({"ok": False, "outcome": "failed", "error": str(exc), "details": exc.details}, 500)
                return
            LOGIN_LIMITER.success(self.client_ip())
            token, new_session = issue_session(self.client_ip(), bool(session.get("local")))
            message = str(result.get("message") or "LAN Settings PIN changed. Other unlocked LAN browsers were signed out.")
            write_state(last_action={
                "action": "change-pin",
                "outcome": "completed",
                "message": "LAN Settings PIN changed; existing sessions were invalidated.",
                "time_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            })
            append_audit("change-pin", "completed", "LAN Settings PIN changed; existing sessions were invalidated.", {}, bool(session.get("local")))
            self.end_json({
                "ok": True,
                "outcome": "completed",
                "message": message,
                "sessions_invalidated": True,
                "authenticated": True,
                "local_client": bool(new_session.get("local")),
                "csrf_token": new_session.get("csrf"),
                "expires_at": new_session.get("exp"),
                "api_version": API_VERSION,
            }, headers=[("Set-Cookie", self.set_session_cookie(token, SECURITY.load().session_seconds))])
            return
        if path == "/api/connectivity":
            session = self.require_session(require_csrf=True)
            if session is None:
                return
            action = "connectivity"
            request: dict[str, Any] = {}
            try:
                request = self.read_json()
                action = str(request.get("action", ""))
                response, code = self.perform_connectivity_action(action, request)
                # Connectivity responses may contain SSIDs, Bluetooth names or addresses for
                # the requesting browser. Keep those details out of persistent Settings state
                # and the administrative audit log. Passwords and PINs never enter either log.
                safe_message = {
                    "wifi-scan": "Wi-Fi scan completed.",
                    "wifi-connect": "Wi-Fi connection action completed.",
                    "wifi-connect-saved": "Saved Wi-Fi connection action completed.",
                    "wifi-disconnect": "Wi-Fi disconnect action completed.",
                    "wifi-forget": "Saved Wi-Fi profile removal completed.",
                    "wifi-hotspot-start": "Hotspot start action completed.",
                    "wifi-hotspot-stop": "Hotspot stop action completed.",
                    "bluetooth-scan": "Bluetooth scan completed.",
                    "bluetooth-pair": "Bluetooth pairing action completed.",
                    "bluetooth-connect": "Bluetooth connect action completed.",
                    "bluetooth-disconnect": "Bluetooth disconnect action completed.",
                    "bluetooth-remove": "Bluetooth removal action completed.",
                }.get(action, "Connectivity action completed.")
                write_state(last_action={
                    "action": action,
                    "outcome": response.get("outcome"),
                    "message": safe_message,
                    "time_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                })
                details = response.get("details") if isinstance(response.get("details"), dict) else {}
                audit_details: dict[str, Any] = {"kind": "connectivity"}
                if action == "wifi-scan":
                    audit_details["network_count"] = len((details.get("wifi") or {}).get("networks") or []) if isinstance(details.get("wifi"), dict) else 0
                elif action == "bluetooth-scan":
                    audit_details["device_count"] = len((details.get("bluetooth") or {}).get("devices") or []) if isinstance(details.get("bluetooth"), dict) else 0
                elif action.startswith("wifi-"):
                    audit_details["wifi_action"] = action
                elif action.startswith("bluetooth-"):
                    audit_details["bluetooth_action"] = action
                append_audit(action, str(response.get("outcome") or "completed"), safe_message, audit_details, bool(session.get("local")))
                self.end_json(response, code)
            except HelperError as exc:
                safe_error = "Connectivity action failed."
                write_state(last_action={"action": action, "outcome": "failed", "message": safe_error, "time_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
                append_audit(action, "failed", safe_error, {"kind": "connectivity"}, bool(session.get("local")))
                self.end_json({"ok": False, "outcome": "failed", "error": str(exc), "details": exc.details}, 500)
            except (ValueError, RuntimeError) as exc:
                append_audit(action, "failed", "Connectivity request validation failed.", {"kind": "connectivity"}, bool(session.get("local")))
                self.end_json({"ok": False, "outcome": "failed", "error": str(exc)}, 400)
            except Exception as exc:  # pragma: no cover - defensive boundary
                append_audit(action, "failed", "Unexpected connectivity error.", {"kind": "connectivity"}, bool(session.get("local")))
                self.end_json({"ok": False, "outcome": "failed", "error": f"Unexpected connectivity error: {exc}"}, 500)
            return
        if path == "/api/audio/default":
            session = self.require_session(require_csrf=True)
            if session is None:
                return
            try:
                name = str(self.read_json().get("name", "")).strip()
            except ValueError as exc:
                self.end_json({"ok": False, "error": str(exc)}, 400)
                return
            if not name or len(name) > 256:
                self.end_json({"ok": False, "error": "No audio output selected"}, 400)
                return
            code, payload = audio_call("/api/audio/default", {"name": name})
            append_audit("audio-output", "active" if code == 200 else "failed",
                         "Audio output changed." if code == 200 else str(payload.get("error") or "Audio output not changed."),
                         {"kind": "audio"}, bool(session.get("local")))
            self.end_json(payload, code)
            return
        if path == "/api/screen-look":
            # The look the device's own screen shows (the loading page reports it at every kiosk start, Settings ›
            # Appearance on Apply), which the boot splash follows. Only the device itself may say it; it isn't an
            # administrative change, so it stays out of the audit log and the last action.
            session = self.require_session(require_csrf=True)
            if session is None:
                return
            if not (session.get("local") and self.is_local_client()):
                self.end_json({"ok": False, "error": "Only the device's own screen reports its look."}, 403)
                return
            try:
                request = self.read_json()
                design, theme = str(request.get("design", "")), str(request.get("theme", ""))
                if design and design not in bothy_look.DESIGNS:  # empty: the screen shows the device's look
                    raise ValueError("Unknown design")
                if design and theme and theme not in bothy_look.DESIGNS[design][2]:
                    raise ValueError("Unknown theme for this design")
                result = helper_call("screen-look", {"design": design, "theme": theme}, timeout=15)
            except ValueError as exc:
                self.end_json({"ok": False, "error": str(exc)}, 400)
                return
            except HelperError as exc:
                self.end_json({"ok": False, "error": str(exc)}, 500)
                return
            self.end_json({"ok": True, "design": result.get("design"), "theme": result.get("theme"),
                           "changed": bool(result.get("changed"))})
            return
        if path != "/api/action":
            self.end_json({"ok": False, "error": "not found"}, 404)
            return
        session = self.require_session(require_csrf=True)
        if session is None:
            return
        action = "unknown"
        request: dict[str, Any] = {}
        try:
            request = self.read_json()
            action = str(request.get("action", ""))
            response, code = self.perform_action(action, request)
            if action in ("gaming-emulators-status", "storage-analysis", "task-weights", "energy-history", "service-metrics"):
                self.end_json(response, code)
                return
            write_state(last_action={
                "action": action,
                "outcome": response.get("outcome"),
                "message": response.get("message"),
                "time_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            })
            append_audit(action, str(response.get("outcome") or "completed"), str(response.get("message") or action), {"request": request, "result": response.get("details") or {}}, bool(session.get("local")))
            self.end_json(response, code)
        except HelperError as exc:
            response = {"ok": False, "outcome": "failed", "error": str(exc), "details": exc.details}
            write_state(last_action={"action": action, "outcome": "failed", "message": str(exc), "time_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
            append_audit(action, "failed", str(exc), {"request": request, "details": exc.details}, bool(session.get("local")))
            self.end_json(response, 500)
        except (ValueError, RuntimeError) as exc:
            append_audit(action, "failed", str(exc), {"request": request}, bool(session.get("local")))
            self.end_json({"ok": False, "outcome": "failed", "error": str(exc)}, 400)
        except Exception as exc:  # pragma: no cover - defensive boundary
            append_audit(action, "failed", f"Unexpected Settings error: {exc}", {"request": request}, bool(session.get("local")))
            self.end_json({"ok": False, "outcome": "failed", "error": f"Unexpected Settings error: {exc}"}, 500)

    def perform_connectivity_action(self, action: str, request: dict[str, Any]) -> tuple[dict[str, Any], int]:
        if action == "wifi-scan":
            result = helper_call("wifi-scan", {}, timeout=75)
            return self.success(action, "completed", result.get("message", "Wi-Fi scan completed."), result), 200

        if action == "wifi-connect":
            ssid = str(request.get("ssid", "")).strip()
            password = str(request.get("password", ""))
            hidden = bool(request.get("hidden"))
            security = str(request.get("security", ""))
            bssid = str(request.get("bssid", "")).strip().upper()
            if not ssid or len(ssid.encode("utf-8")) > 32 or any(character in ssid for character in ("\x00", "\n", "\r")):
                raise ValueError("Wi-Fi network name must be 1–32 UTF-8 bytes")
            if len(password) > 128 or any(character in password for character in ("\x00", "\n", "\r")):
                raise ValueError("Wi-Fi password is invalid")
            if bssid and not BLUETOOTH_MAC_PATTERN.fullmatch(bssid):
                raise ValueError("Wi-Fi access-point address is invalid")
            result = helper_call("wifi-connect", {"ssid": ssid, "password": password, "hidden": hidden, "security": security, "bssid": bssid}, timeout=95)
            return self.success(action, "active", result.get("message", "Wi-Fi connected."), result), 200

        if action == "wifi-connect-saved":
            connection_uuid = str(request.get("uuid", "")).strip().lower()
            if not WIFI_UUID_PATTERN.fullmatch(connection_uuid):
                raise ValueError("Saved Wi-Fi profile identifier is invalid")
            result = helper_call("wifi-connect-saved", {"uuid": connection_uuid}, timeout=90)
            return self.success(action, "active", result.get("message", "Saved Wi-Fi profile connected."), result), 200

        if action == "wifi-disconnect":
            result = helper_call("wifi-disconnect", {}, timeout=55)
            return self.success(action, "completed", result.get("message", "Wi-Fi disconnected."), result), 200

        if action == "wifi-forget":
            connection_uuid = str(request.get("uuid", "")).strip().lower()
            if not WIFI_UUID_PATTERN.fullmatch(connection_uuid):
                raise ValueError("Saved Wi-Fi profile identifier is invalid")
            result = helper_call("wifi-forget", {"uuid": connection_uuid}, timeout=50)
            return self.success(action, "completed", result.get("message", "Saved Wi-Fi profile removed."), result), 200

        if action == "wifi-hotspot-start":
            ssid = str(request.get("ssid", "")).strip()
            password = str(request.get("password", ""))
            band = str(request.get("band", "bg")).strip().lower()
            if not HOTSPOT_SSID_PATTERN.fullmatch(ssid) or len(ssid.encode("utf-8")) > 32:
                raise ValueError("Hotspot name must be 1–32 characters using letters, numbers, spaces, dots, dashes or underscores")
            if not HOTSPOT_PASSWORD_PATTERN.fullmatch(password):
                raise ValueError("Hotspot password must be 8–63 characters using letters, numbers or common punctuation")
            if band not in HOTSPOT_BANDS:
                raise ValueError("Hotspot band must be 2.4 GHz or 5 GHz")
            result = helper_call("wifi-hotspot-start", {"ssid": ssid, "password": password, "band": band}, timeout=120)
            return self.success(action, "active", result.get("message", "Hotspot started."), result), 200

        if action == "wifi-hotspot-stop":
            restore_previous = bool(request.get("restore_previous", True))
            result = helper_call("wifi-hotspot-stop", {"restore_previous": restore_previous}, timeout=110)
            return self.success(action, "completed", result.get("message", "Hotspot stopped."), result), 200

        if action == "bluetooth-scan":
            result = helper_call("bluetooth-scan", {}, timeout=80)
            return self.success(action, "completed", result.get("message", "Bluetooth scan completed."), result), 200

        if action in {"bluetooth-pair", "bluetooth-connect", "bluetooth-disconnect", "bluetooth-remove"}:
            address = str(request.get("address", "")).strip().upper()
            if not BLUETOOTH_MAC_PATTERN.fullmatch(address):
                raise ValueError("Bluetooth device address is invalid")
            helper_args: dict[str, Any] = {"address": address}
            if action == "bluetooth-pair":
                pin = str(request.get("pin", ""))
                if pin and (not pin.isdigit() or len(pin) > 16):
                    raise ValueError("Bluetooth PIN/passkey must contain at most 16 digits")
                helper_args["pin"] = pin
            timeout = 100 if action == "bluetooth-pair" else 65
            result = helper_call(action, helper_args, timeout=timeout)
            outcome = "active" if action in {"bluetooth-pair", "bluetooth-connect"} else "completed"
            return self.success(action, outcome, result.get("message", f"{action} completed."), result), 200

        raise ValueError("Unknown connectivity action")

    def perform_action(self, action: str, request: dict[str, Any]) -> tuple[dict[str, Any], int]:
        if action == "energy-history":
            return self.success(action, "completed", "Energy", {"samples": energy_samples(time.time())}), 200
        if action == "service-metrics":
            return self.success(action, "completed", "Resources", {"services": service_metrics()}), 200
        if action == "storage-analysis":
            if not STORAGE_SCAN.acquire(blocking=False):
                raise ValueError("A storage scan is already running")
            try:
                data = helper_call(action, {"verify": request.get("verify") is True}, timeout=14)
            finally:
                STORAGE_SCAN.release()
            return self.success(action, "completed", "Storage scan", data), 200

        if action in ("task-priority", "task-weights"):
            result = helper_call(action, {"task": request.get("task"), "level": request.get("level")}, timeout=10)
            return self.success(action, "completed", "Task priorities", result), 200

        if action in ("gaming-emulators-estimate", "gaming-emulators-install", "gaming-emulators-status"):
            phase = action.rsplit("-", 1)[-1]
            result = helper_call("gaming-emulators", {"phase": phase, "estimate": request.get("estimate", "")}, timeout=12)
            return self.success(action, "active", "Emulator setup status.", result), 200

        if action in {"software-preview", "software-review", "software-rollback"}:
            result = helper_call(action, {"tag": str(request.get("tag", "")),
                                          "digest": str(request.get("digest", ""))}, timeout=30)
            return self.success(action, "completed" if action=="software-review" else "accepted",
                                "Version check" if action=="software-review" else "Job started", result), 200
        if action == "software-update":
            result = helper_call("software-update", {"tag": str(request.get("tag", "")),
                                                     "digest": str(request.get("digest", ""))}, timeout=12)
            return self.success(action, "accepted", "Software update started.", result), 202

        if action in {"adaptive", "volume"}:
            key = "enabled" if action == "adaptive" else "percent"
            result = helper_call(action, {key: request.get(key)}, timeout=15)
            return self.success(action, "active", "Setting updated.", result), 200

        if action == "profile":
            mode = str(request.get("mode", ""))
            if mode not in POWER_MODES:
                raise ValueError("Unknown power profile")
            result = helper_call("profile", {"mode": mode}, timeout=180)
            return self.success(action, "active", result.get("message", f"{mode} profile active."), result), 200

        if action == "radio":
            radio = str(request.get("radio", ""))
            if radio not in {"wifi", "bluetooth"}:
                raise ValueError("Unknown radio")
            blocked = bool(request.get("blocked"))
            result = helper_call("radio", {"radio": radio, "blocked": blocked}, timeout=30)
            return self.success(action, "active", result.get("message", f"{radio} updated."), result), 200

        if action == "app":
            app = str(request.get("app", ""))
            if app not in bothy_apps.APPS:
                raise ValueError("Unknown app")
            enable = bool(request.get("enable"))
            result = helper_call("apps", {"app": app, "enable": enable}, timeout=180)
            return self.success(action, "active", result.get("message", "App updated."), result), 200

        if action == "look-default":
            design = str(request.get("design", ""))
            theme = str(request.get("theme", ""))
            if design not in bothy_look.DESIGNS:
                raise ValueError("Unknown design")
            if theme and theme not in bothy_look.DESIGNS[design][2]:
                raise ValueError("Unknown theme for this design")
            result = helper_call("look-default", {"design": design, "theme": theme}, timeout=30)
            return self.success(action, "active", result.get("message", "Device look updated."), result), 200

        if action == "service":
            key = str(request.get("service", ""))
            item = SERVICE_BY_KEY.get(key)
            if not item or not item.get("manageable"):
                raise ValueError("Service is not manageable from the dashboard")
            enable = bool(request.get("enable"))
            result = helper_call("service", {"service": key, "enable": enable}, timeout=90)
            return self.success(action, "active", result.get("message", f"{item['label']} updated."), result), 200

        if action == "brightness":
            capability = brightness_status()
            if not capability.get("available"):
                return self.unsupported(action, str(capability.get("reason"))), 409
            try:
                percent = int(request.get("percent", 60))
            except (TypeError, ValueError) as exc:
                raise ValueError("Brightness must be a number") from exc
            if not 1 <= percent <= 100:
                raise ValueError("Brightness must be between 1 and 100")
            result = helper_call("brightness", {"percent": percent}, timeout=30)
            return self.success(action, "active", result.get("message", "Brightness updated."), result), 200

        if action == "screen":
            capability = screen_power_status()
            if not capability.get("available"):
                return self.unsupported(action, str(capability.get("reason"))), 409
            state = str(request.get("state", ""))
            if state not in {"on", "off"}:
                raise ValueError("Unknown screen state")
            result = helper_call("screen", {"state": state}, timeout=30)
            return self.success(action, "active", result.get("message", f"Screen {state}."), result), 200

        if action in {"kiosk", "kiosk-target", "kiosk-zoom"}:
            current = kiosk_config()
            if action == "kiosk":
                target = str(request.get("target", current["target_key"]))
                zoom = str(request.get("zoom", current["zoom"]))
            elif action == "kiosk-target":
                target = str(request.get("target", current["target_key"]))
                zoom = current["zoom"]
            else:
                target = current["target_key"]
                zoom = str(request.get("zoom", current["zoom"]))
            if target not in KIOSK_TARGETS:
                raise ValueError("Unknown kiosk target")
            if zoom not in KIOSK_ZOOMS:
                raise ValueError("Unsupported kiosk zoom")
            result = helper_call("kiosk", {"target": target, "zoom": zoom, "restart": True}, timeout=30)
            outcome = "scheduled" if result.get("restart_scheduled") else "saved"
            code = 202 if outcome == "scheduled" else 200
            return self.success(action, outcome, result.get("message", "Kiosk configuration saved."), result), code

        if action == "refresh-kiwix":
            result = helper_call("refresh-kiwix", {}, timeout=360)
            return self.success(action, "completed", result.get("message", "Kiwix index refreshed."), result), 200

        if action == "restart-web":
            result = helper_call("restart-web", {}, timeout=120)
            return self.success(action, "active", result.get("message", "Web services reloaded."), result), 200

        if action == "restart-mesh":
            result = helper_call("restart-mesh", {}, timeout=120)
            return self.success(action, "active", result.get("message", "Mesh services restarted."), result), 200

        if action == "backup":
            mode = str(request.get("mode", "core"))
            destination = str(request.get("destination", "primary"))
            if mode not in {"core", "state"}:
                raise ValueError("Dashboard backups support core or state mode")
            if destination not in {"primary", "external"}:
                raise ValueError("Unknown backup destination")
            result = helper_call("backup", {"mode": mode, "destination": destination}, timeout=1800)
            return self.success(action, "completed", result.get("message", "Backup completed and verified."), result), 200

        if action == "backup-schedule":
            every = str(request.get("every", ""))
            clock = str(request.get("time", "03:00"))
            weekday = request.get("weekday", 6)
            destination = str(request.get("destination", "primary"))
            if every not in {"off", "daily", "weekly"}:
                raise ValueError("Automatic backups can be off, daily or weekly")
            if not re.fullmatch(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]", clock) or type(weekday) is not int or not 0 <= weekday <= 6:
                raise ValueError("Choose a day and a time for automatic backups")
            if destination not in {"primary", "external"}:
                raise ValueError("Unknown backup destination")
            result = helper_call("backup-schedule", {"every": every, "time": clock, "weekday": weekday, "destination": destination}, timeout=70)
            return self.success(action, "saved", result.get("message", "Automatic backups saved."), result), 200

        if action == "verify-backup":
            destination = str(request.get("destination", "primary"))
            if destination not in {"primary", "external"}:
                raise ValueError("Unknown backup destination")
            result = helper_call("verify-backup", {"destination": destination}, timeout=600)
            return self.success(action, "verified", result.get("message", "Latest backup verified."), result), 200

        if action == "backup-inspect":
            destination = str(request.get("destination", "primary"))
            name = str(request.get("name", ""))
            if destination not in {"primary", "external"}:
                raise ValueError("Unknown backup destination")
            if not name or len(name) > 240:
                raise ValueError("Select a backup archive")
            result = helper_call("backup-center-inspect", {"destination": destination, "name": name}, timeout=1900)
            return self.success(action, "verified", result.get("message", "Backup inspected."), result), 200

        if action == "backup-drill":
            destination = str(request.get("destination", "primary"))
            name = str(request.get("name", ""))
            if destination not in {"primary", "external"}:
                raise ValueError("Unknown backup destination")
            if not name or len(name) > 240:
                raise ValueError("Select a backup archive")
            result = helper_call("backup-center-drill", {"destination": destination, "name": name}, timeout=3700)
            return self.success(action, "verified", result.get("message", "Restore test passed."), result), 200

        if action == "backup-restore":
            destination = str(request.get("destination", "primary"))
            name = str(request.get("name", ""))
            confirmation = str(request.get("confirmation", ""))
            if destination not in {"primary", "external"}:
                raise ValueError("Unknown backup destination")
            if not name or len(name) > 240:
                raise ValueError("Select a backup archive")
            if confirmation != "RESTORE":
                raise ValueError("Type RESTORE exactly to confirm")
            result = helper_call(
                "backup-center-restore",
                {"destination": destination, "name": name, "confirmation": confirmation},
                timeout=7600,
            )
            return self.success(action, "scheduled", result.get("message", "Restore scheduled."), result), 202

        if action == "previous-profile":
            mode = previous_verified_profile()
            if not mode:
                raise ValueError("No previous verified power profile is available")
            result = helper_call("profile", {"mode": mode}, timeout=180)
            result["mode"] = mode
            return self.success(action, "active", result.get("message", f"Returned to {mode} profile."), result), 200

        if action == "health-snapshot":
            result = helper_call("operations-snapshot", {}, timeout=210)
            return self.success(action, "completed", result.get("message", "Health snapshot recorded."), result), 200

        if action == "set-external-backup":
            mountpoint = str(request.get("mountpoint", ""))
            result = helper_call("operations-set-external", {"mountpoint": mountpoint}, timeout=90)
            return self.success(action, "verified", result.get("message", "External backup destination configured."), result), 200

        if action == "clear-external-backup":
            result = helper_call("operations-clear-external", {}, timeout=60)
            return self.success(action, "completed", result.get("message", "External backup destination cleared."), result), 200

        if action == "restore-drill":
            destination = str(request.get("destination", "primary"))
            if destination not in {"primary", "external"}:
                raise ValueError("Unknown backup destination")
            result = helper_call("operations-restore-drill", {"destination": destination}, timeout=1900)
            return self.success(action, "verified", result.get("message", "Restore drill passed."), result), 200

        if action == "diagnostics":
            result = helper_call("operations-diagnostics", {}, timeout=660)
            result["download_url"] = "/api/settings/diagnostics/latest"
            return self.success(action, "completed", result.get("message", "Diagnostics bundle created."), result), 200

        if action == "recovery-kit":
            destination = str(request.get("destination", "primary"))
            if destination not in {"primary", "external"}:
                raise ValueError("Unknown recovery-kit destination")
            include_state = bool(request.get("include_state"))
            result = helper_call("operations-create-recovery", {"destination": destination, "include_state": include_state}, timeout=3900)
            return self.success(action, "verified", result.get("message", "Recovery kit created and verified."), result), 200

        if action == "verify-recovery-kit":
            destination = str(request.get("destination", "primary"))
            if destination not in {"primary", "external"}:
                raise ValueError("Unknown recovery-kit destination")
            result = helper_call("operations-verify-recovery", {"destination": destination}, timeout=2400)
            return self.success(action, "verified", result.get("message", "Recovery kit verified."), result), 200

        if action == "reboot":
            result = helper_call("reboot", {}, timeout=20)
            return self.success(action, "scheduled", result.get("message", "Reboot scheduled."), result), 202

        if action == "shutdown":
            result = helper_call("shutdown", {}, timeout=20)
            return self.success(action, "scheduled", result.get("message", "Shutdown scheduled."), result), 202

        raise ValueError("Unknown action")

    @staticmethod
    def success(action: str, outcome: str, message: str, details: dict[str, Any]) -> dict[str, Any]:
        return {"ok": True, "action": action, "outcome": outcome, "message": message, "details": details}

    @staticmethod
    def unsupported(action: str, message: str) -> dict[str, Any]:
        return {"ok": False, "action": action, "outcome": "unsupported", "error": message, "message": message}


def main() -> None:
    host = os.environ.get("BOTHY_SETTINGS_HOST", "127.0.0.1")
    port = int(os.environ.get("BOTHY_SETTINGS_PORT", "8095"))
    if not SECURITY_PATH.is_file():
        raise SystemExit(f"Settings security configuration is missing: {SECURITY_PATH}")
    server = SettingsServer((host, port), Handler)
    print(f"Bothy Settings API v{API_VERSION} listening on {host}:{port}", flush=True)
    threading.Thread(target=record_energy, daemon=True, name="energy-history").start()
    server.serve_forever()


if __name__ == "__main__":
    main()
