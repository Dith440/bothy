#!/usr/bin/env python3
# BOTHY_MESH_SETTINGS_API_V8
# BOTHY_MESH_SETTINGS_COMMAND_FIX_V10
# BOTHY_RELEASE2A_GATEWAY_GUARD_V1
# BOTHY_MESH_SETTINGS_API_V9_CLI_FIX
# BOTHY_MESH_SETTINGS_COMMAND_FIX_V10
from __future__ import annotations

import hmac
import json
import os
import re
import shlex
import shutil
import subprocess
import time
import urllib.request
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, List, Tuple
import sys

sys.path.insert(0, "/usr/local/lib/bothy")
sys.path.insert(1, str(Path(__file__).resolve().parent.parent / "common"))
import bothy_conf  # noqa: E402  (deck settings: content folder, desktop user)
import bothy_hardware  # noqa: E402
sys.path.insert(2, str(Path(__file__).resolve().parent))
import bothy_radio_firmware  # noqa: E402

API_HOST = os.environ.get("BOTHY_MESH_SETTINGS_HOST", "127.0.0.1")
API_PORT = int(os.environ.get("BOTHY_MESH_SETTINGS_PORT", "8096"))
GATEWAY_MARKER = os.environ.get("BOTHY_GATEWAY_TOKEN", "")
BRIDGE_SERVICE = os.environ.get("BOTHY_MESH_BRIDGE_SERVICE", "bothy-meshtastic-demo")
REAL_USER = os.environ.get("BOTHY_USER") or os.environ.get("SUDO_USER") or bothy_conf.USER
REAL_HOME = Path(os.environ.get("BOTHY_HOME") or f"/home/{REAL_USER}")
BACKUP_DIR = Path(bothy_conf.content("backups/meshtastic-config"))
STATE_FILE = Path("/var/lib/bothy-mesh-settings/state.json")
LOCK_FILE = Path("/run/bothy-mesh-settings.lock")

REGIONS = [
    "UNSET", "US", "EU_433", "EU_868", "CN", "JP", "ANZ", "KR", "TW", "RU", "IN", "NZ_865", "TH", "UA_433", "UA_868", "MY_433", "MY_919", "SG_923", "LORA_24"
]
PRESETS = {
    "": [],
    "LONG_FAST": ["--ch-longfast"],
    "LONG_SLOW": ["--ch-longslow"],
    "VERY_LONG_SLOW": ["--ch-vlongslow"],
    "MEDIUM_FAST": ["--ch-medfast"],
    "MEDIUM_SLOW": ["--ch-medslow"],
    "SHORT_FAST": ["--ch-shortfast"],
    "SHORT_SLOW": ["--ch-shortslow"],
}


def now_iso() -> str:
    return datetime.now().isoformat(timespec="seconds")


def write_state(update: Dict[str, Any]) -> None:
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    old: Dict[str, Any] = {}
    if STATE_FILE.exists():
        try:
            old = json.loads(STATE_FILE.read_text())
        except Exception:
            old = {}
    old.update(update)
    old["updated"] = now_iso()
    STATE_FILE.write_text(json.dumps(old, indent=2, ensure_ascii=False) + "\n")


def read_state() -> Dict[str, Any]:
    if STATE_FILE.exists():
        try:
            return json.loads(STATE_FILE.read_text())
        except Exception:
            return {}
    return {}


def run(cmd: List[str], timeout: int = 20) -> Tuple[int, str, str]:
    try:
        p = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=timeout)
        return p.returncode, p.stdout.strip(), p.stderr.strip()
    except subprocess.TimeoutExpired as exc:
        return 124, exc.stdout or "", f"Timeout after {timeout}s"
    except Exception as exc:
        return 1, "", str(exc)


def service_state(name: str) -> str:
    code, out, _ = run(["systemctl", "is-active", name], timeout=5)
    if code == 0:
        return out or "active"
    return out or "inactive"


def bridge_running() -> bool:
    return service_state(BRIDGE_SERVICE) == "active"


def stop_bridge() -> None:
    run(["systemctl", "stop", BRIDGE_SERVICE], timeout=15)
    time.sleep(0.8)


def start_bridge() -> None:
    run(["systemctl", "start", BRIDGE_SERVICE], timeout=15)


def detect_serial() -> str:
    """The radio the command line talks to: BOTHY_MESH first, then the older MESH_PORT."""
    mesh = bothy_hardware.mesh_setting()
    if mesh["kind"] == "tcp":
        return "tcp:" + mesh["label"]
    if mesh["kind"] == "ble":
        return "ble:" + (mesh["address"] or "any")
    if mesh["kind"] == "serial" and mesh["path"]:
        return mesh["path"]
    # Prefer explicit env/default config.
    for f in [Path("/etc/default/bothy-meshtastic-demo"), Path("/etc/default/bothy-mesh")]:
        if f.exists():
            text = f.read_text(errors="replace")
            for key in ["MESH_PORT", "MESHTASTIC_PORT", "SERIAL_PORT"]:
                m = re.search(rf"^\s*{key}\s*=\s*['\"]?([^'\"\n]+)", text, re.M)
                if m:
                    val = m.group(1).strip()
                    if val and val.lower() not in {"auto", "none", "demo"}:
                        return val
    byid = sorted(Path("/dev/serial/by-id").glob("*")) if Path("/dev/serial/by-id").exists() else []
    if byid:
        return str(byid[0])
    for pat in ["/dev/ttyACM*", "/dev/ttyUSB*"]:
        matches = sorted(Path("/dev").glob(Path(pat).name))
        if matches:
            return str(matches[0])
    return "auto"


def meshtastic_base_args() -> List[str]:
    serial = detect_serial()
    args: List[str] = []
    if serial.startswith("tcp:"):
        args += ["--host", serial[4:]]
    elif serial.startswith("ble:"):
        args += ["--ble", serial[4:]]
    elif serial != "auto":
        args += ["--port", serial]
    return args


def mesh_cli_command(args: List[str]) -> List[str]:
    # BOTHY_MESH_SETTINGS_COMMAND_FIX_V10
    # Return argv, not a shell command string. This avoids the old
    # "fi if" bash syntax error when applying LoRa/Bluetooth settings.
    return ["/usr/local/bin/bothy-meshtastic-cli"] + list(args)

def run_mesh_cli(args: List[str], timeout: int = 45, exclusive: bool = True) -> Dict[str, Any]:
    # BOTHY_MESH_SETTINGS_COMMAND_FIX_V10
    LOCK_FILE.parent.mkdir(parents=True, exist_ok=True)
    if LOCK_FILE.exists():
        try:
            age = time.time() - LOCK_FILE.stat().st_mtime
            if age < 120:
                return {"ok": False, "error": "another mesh settings operation is running", "code": 423, "stdout": "", "stderr": ""}
        except Exception:
            pass
    LOCK_FILE.write_text(str(os.getpid()))
    was_running = bridge_running()
    try:
        if exclusive and was_running:
            stop_bridge()
        full_args = meshtastic_base_args() + args
        cmd = mesh_cli_command(full_args)
        if REAL_USER and REAL_USER != "root":
            cmd = ["runuser", "-u", str(REAL_USER), "--"] + cmd
        code, out, err = run(cmd, timeout=timeout)
        ok = code == 0
        return {
            "ok": ok,
            "code": code,
            "stdout": out,
            "stderr": err,
            "serial": detect_serial(),
            "bridge_was_running": was_running,
            "args": full_args,
            "cmd": cmd,
            "marker": "BOTHY_MESH_SETTINGS_COMMAND_FIX_V10",
        }
    finally:
        if exclusive and was_running:
            start_bridge()
        try:
            LOCK_FILE.unlink()
        except Exception:
            pass

def radio_command_running() -> bool:
    try:
        return time.time() - LOCK_FILE.stat().st_mtime < 120
    except OSError:
        return False


def backup_config() -> Dict[str, Any]:
    """Saves the radio's settings as a file in the content folder."""
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    out_path = BACKUP_DIR / f"meshtastic-config-{stamp}.yaml"
    res = run_mesh_cli(["--export-config"], timeout=90)
    if res.get("ok"):
        out_path.write_text(res.get("stdout", "") + "\n")
        res["backup_path"] = str(out_path)
        write_state({"last_backup": str(out_path)})
    return res


class FirmwareHooks:
    """What the firmware update needs from this service."""

    @staticmethod
    def bridge_status() -> Dict[str, Any]:
        return fetch_bridge_status()

    @staticmethod
    def stop_bridge() -> None:
        stop_bridge()

    @staticmethod
    def start_bridge() -> None:
        start_bridge()

    @staticmethod
    def busy() -> bool:
        return radio_command_running()

    @staticmethod
    def backup() -> str:
        res = backup_config()
        if not res.get("ok"):
            raise RuntimeError(res.get("stderr") or res.get("error") or res.get("stdout") or "no answer")
        return res["backup_path"]


FIRMWARE = bothy_radio_firmware.Updater(
    STATE_FILE.parent / "firmware", FirmwareHooks, user="" if REAL_USER == "root" else str(REAL_USER),
    connection=lambda: bothy_hardware.mesh_setting()["kind"])


def firmware_reply(handler: BaseHTTPRequestHandler, action: Any, code: int = 200) -> None:
    try:
        json_reply(handler, action(), code)
    except bothy_radio_firmware.Problem as exc:
        json_reply(handler, {"ok": False, "error": str(exc), "code": exc.code, "detail": exc.detail[-600:]},
                   423 if exc.code == "busy" else 409)


def fetch_bridge_status() -> Dict[str, Any]:
    try:
        with urllib.request.urlopen("http://127.0.0.1:8093/api/status", timeout=2) as r:
            return json.loads(r.read().decode("utf-8", errors="replace"))
    except Exception as exc:
        return {"api": "offline", "error": str(exc)}


def list_ports() -> List[str]:
    out: List[str] = []
    if Path("/dev/serial/by-id").exists():
        for p in sorted(Path("/dev/serial/by-id").glob("*")):
            try:
                out.append(f"{p} -> {os.readlink(p)}")
            except Exception:
                out.append(str(p))
    for pat in ["ttyACM*", "ttyUSB*"]:
        for p in sorted(Path("/dev").glob(pat)):
            out.append(str(p))
    return out


def json_reply(handler: BaseHTTPRequestHandler, obj: Any, code: int = 200) -> None:
    data = json.dumps(obj, ensure_ascii=False, indent=2).encode("utf-8")
    handler.send_response(code)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(data)))
    handler.send_header("Cache-Control", "no-store")
    handler.send_header("X-Content-Type-Options", "nosniff")
    handler.end_headers()
    if handler.command != "HEAD":
        handler.wfile.write(data)


def read_json(handler: BaseHTTPRequestHandler) -> Dict[str, Any]:
    try:
        length = int(handler.headers.get("Content-Length", "0") or 0)
    except ValueError as exc:
        raise ValueError("invalid Content-Length") from exc
    if length < 0 or length > 64 * 1024:
        raise ValueError("request body is too large")
    raw = handler.rfile.read(length).decode("utf-8", "replace") if length else "{}"
    try:
        value = json.loads(raw or "{}")
    except Exception as exc:
        raise ValueError("invalid JSON body") from exc
    if not isinstance(value, dict):
        raise ValueError("JSON body must be an object")
    return value


def clean_text(value: str, limit: int = 40) -> str:
    value = re.sub(r"[^A-Za-z0-9 _+./:-]", "", str(value or "")).strip()
    return value[:limit]


class Handler(BaseHTTPRequestHandler):
    server_version = "BothyMeshSettings/8"

    def log_message(self, fmt: str, *args: Any) -> None:
        print("%s - %s" % (self.address_string(), fmt % args), flush=True)

    def gateway_ok(self) -> bool:
        return bool(GATEWAY_MARKER) and self.client_address[0] in {"127.0.0.1", "::1"} and hmac.compare_digest(self.headers.get("X-Bothy-Gateway", ""), GATEWAY_MARKER)

    def do_OPTIONS(self) -> None:
        json_reply(self, {"ok": False, "error": "authenticated gateway required"}, 403)

    def do_HEAD(self) -> None:
        self.do_GET()

    def do_GET(self) -> None:
        if not self.gateway_ok():
            json_reply(self, {"ok": False, "error": "authenticated gateway required"}, 403)
            return
        path = self.path.split("?", 1)[0]
        if path == "/api/status":
            json_reply(self, {
                "ok": True,
                "marker": "BOTHY_MESH_SETTINGS_API_V8",
                "api": "online",
                "cli_wrapper": "/usr/local/bin/bothy-meshtastic-cli",
                "cli_wrapper_exists": Path("/usr/local/bin/bothy-meshtastic-cli").exists(),
                "bridge_service": BRIDGE_SERVICE,
                "bridge_state": service_state(BRIDGE_SERVICE),
                "serial": detect_serial(),
                "ports": list_ports(),
                "mesh": fetch_bridge_status(),
                "last_state": read_state(),
                "regions": REGIONS,
                "presets": list(PRESETS.keys()),
                "warning": "Changing radio/LoRa settings may briefly stop the mesh bridge and can affect legal compliance. Use the correct region for your location.",
            })
        elif path == "/api/ports":
            json_reply(self, {"ok": True, "ports": list_ports(), "serial": detect_serial()})
        elif path == "/api/firmware":
            firmware_reply(self, FIRMWARE.status)
        else:
            json_reply(self, {"ok": False, "error": "not found"}, 404)

    def do_POST(self) -> None:
        if not self.gateway_ok():
            json_reply(self, {"ok": False, "error": "authenticated gateway required"}, 403)
            return
        path = self.path.split("?", 1)[0]
        try:
            payload = read_json(self)
        except ValueError as exc:
            json_reply(self, {"ok": False, "error": str(exc)}, 400)
            return
        if path == "/api/firmware/check":
            firmware_reply(self, FIRMWARE.check)
            return
        if path == "/api/firmware/update":
            if payload.get("confirmed") is not True:
                json_reply(self, {"ok": False, "error": "the firmware update was not confirmed"}, 400)
            elif payload.get("retry") is True:
                firmware_reply(self, FIRMWARE.retry, 202)
            else:
                firmware_reply(self, lambda: FIRMWARE.start(str(payload.get("version") or "")), 202)
            return
        if FIRMWARE.running():
            json_reply(self, {"ok": False, "error": "the radio's firmware is being updated; try again when it is done"}, 423)
            return
        if path == "/api/read-info":
            res = run_mesh_cli(["--info"], timeout=60)
            json_reply(self, res, 200 if res.get("ok") else 500)
            return
        if path == "/api/backup-config":
            res = backup_config()
            json_reply(self, res, 200 if res.get("ok") else 500)
            return
        if path == "/api/restart-bridge":
            stop_bridge(); start_bridge()
            time.sleep(1)
            json_reply(self, {"ok": True, "bridge_state": service_state(BRIDGE_SERVICE)})
            return
        if path == "/api/apply-owner":
            long_name = clean_text(payload.get("longName", ""), 40)
            short_name = clean_text(payload.get("shortName", ""), 4)
            if not long_name:
                json_reply(self, {"ok": False, "error": "long name required"}, 400); return
            args = ["--set-owner", long_name]
            if short_name:
                args += ["--set-owner-short", short_name]
            res = run_mesh_cli(args, timeout=90)
            if res.get("ok"):
                write_state({"longName": long_name, "shortName": short_name})
            json_reply(self, res, 200 if res.get("ok") else 500)
            return
        if path == "/api/apply-bluetooth":
            enabled = bool(payload.get("enabled", False))
            res = run_mesh_cli(["--set", "bluetooth.enabled", "true" if enabled else "false"], timeout=90)
            if res.get("ok"):
                write_state({"bluetooth_enabled": enabled})
            json_reply(self, res, 200 if res.get("ok") else 500)
            return
        if path == "/api/apply-lora":
            region = str(payload.get("region", "")).strip().upper()
            preset = str(payload.get("preset", "")).strip().upper()
            hop = str(payload.get("hopLimit", "")).strip()
            args: List[str] = []
            if region:
                if region not in REGIONS:
                    json_reply(self, {"ok": False, "error": f"unsupported region: {region}"}, 400); return
                args += ["--set", "lora.region", region]
            if preset:
                if preset not in PRESETS:
                    json_reply(self, {"ok": False, "error": f"unsupported preset: {preset}"}, 400); return
                args += PRESETS[preset]
            if hop:
                try:
                    hop_i = int(hop)
                    if not 0 <= hop_i <= 7:
                        raise ValueError
                except Exception:
                    json_reply(self, {"ok": False, "error": "hop limit must be 0-7"}, 400); return
                args += ["--set", "lora.hop_limit", str(hop_i)]
            if not args:
                json_reply(self, {"ok": False, "error": "no lora changes selected"}, 400); return
            res = run_mesh_cli(args, timeout=120)
            if res.get("ok"):
                write_state({"region": region, "preset": preset, "hopLimit": hop})
            json_reply(self, res, 200 if res.get("ok") else 500)
            return
        json_reply(self, {"ok": False, "error": "not found"}, 404)


def main() -> None:
    if FIRMWARE.interrupted:  # it had stopped the bridge
        start_bridge()
    server = ThreadingHTTPServer((API_HOST, API_PORT), Handler)
    print(f"Bothy mesh settings API v8 release2a on {API_HOST}:{API_PORT}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
