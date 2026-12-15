"""Updates the Meshtastic firmware of a radio on USB (Mesh > Radio settings > Firmware).

Used by mesh-settings-api.py. Only ESP32 radios on USB can be updated: their firmware is written with esptool, a
separate program in the Mesh environment. Everything else shows its version and Meshtastic's own web flasher.

An update writes one file, the application, to the radio's application partition, like Meshtastic's own
device-update.sh. The partitions with the name, channels and keys are never touched, and nothing is erased beyond
the file's own space. The radio must report the board it was built for, the file must match the manifest
Meshtastic publishes for that board, and the partition table read from the radio must match it too.

A write that is interrupted leaves the radio waiting in its bootloader. What was being written, and to which USB
port, is therefore kept until the write is verified, so "Try again" works without asking the radio and offline.

Problems are codes (Problem.code); the page has the texts in both languages.
"""
from __future__ import annotations

import fcntl
import hashlib
import json
import os
import pwd
import re
import select
import shutil
import signal
import struct
import subprocess
import tempfile
import termios
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

RELEASES_URL = "https://api.meshtastic.org/github/firmware/list"
DEVICES_URL = "https://api.meshtastic.org/resource/deviceHardware"
FILES_URL = "https://raw.githubusercontent.com/meshtastic/meshtastic.github.io/master/firmware-{version}/{name}"
FLASHER_URL = "https://flasher.meshtastic.org"
ESPTOOL_PYTHON = "/opt/bothy-meshtastic-demo/venv/bin/python"

# The manifest's mcu -> esptool's name for the chip, and the chip number in an image's header.
CHIPS = {"esp32": 0x0000, "esp32s2": 0x0002, "esp32s3": 0x0009, "esp32c3": 0x0005, "esp32c6": 0x000D}
PARTITION_TABLE, PARTITION_TABLE_SIZE = 0x8000, 0xC00
ESPRESSIF = "303a"  # USB vendor of chips connected without a separate serial converter
# Where these chips keep "start in the bootloader", which survives a restart: (address, bit).
STAY_IN_BOOTLOADER = {"esp32s2": ("0x3f408128", "0x1"), "esp32s3": ("0x6000812c", "0x1")}
MAX_JSON, MAX_IMAGE = 16 * 1024**2, 16 * 1024**2

VERSION = re.compile(r"v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})(?:\.([0-9a-zA-Z]{1,40}))?")
TARGET = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9_-]|\.(?!\.)){0,63}")
PERCENT = re.compile(r"(\d{1,3})(?:\.\d+)?\s?%")
NOT_CONNECTED = re.compile(r"failed to connect|no serial data received|could not open|port is busy|doesn't exist|"
                           r"could not configure port|device disconnected|no such file or directory", re.I)


class Problem(Exception):
    """Something the page explains: a code it has a text for, and an optional technical detail."""

    def __init__(self, code: str, detail: str = "") -> None:
        super().__init__(f"{code}: {detail}" if detail else code)
        self.code, self.detail = code, detail


def version_key(text: Any) -> Optional[Tuple[int, int, int]]:
    """"v2.7.26.54e0d8d" -> (2, 7, 26); None when it isn't a version."""
    match = VERSION.fullmatch(str(text or "").strip())
    return (int(match[1]), int(match[2]), int(match[3])) if match else None


def is_newer(candidate: Any, installed: Any) -> bool:
    new, old = version_key(candidate), version_key(installed)
    return bool(new and old and new > old)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def fetch(url: str, limit: int, progress: Optional[Callable[[int], None]] = None) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "Bothy", "Accept": "*/*"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            if not response.geturl().startswith("https://"):
                raise Problem("download", "the address was redirected away from https")
            data = bytearray()
            while chunk := response.read(64 * 1024):
                data += chunk
                if len(data) > limit:
                    raise Problem("download", "the file is larger than expected")
                if progress:
                    progress(len(data))
            return bytes(data)
    except urllib.error.HTTPError as exc:
        raise Problem("missing" if exc.code == 404 else "download", f"HTTP {exc.code}") from exc
    except (OSError, ValueError) as exc:  # URLError, timeouts and broken connections are OSErrors
        raise Problem("offline", str(getattr(exc, "reason", "") or exc)) from exc


def fetch_json(url: str) -> Any:
    try:
        return json.loads(fetch(url, MAX_JSON))
    except (UnicodeDecodeError, ValueError) as exc:
        raise Problem("download", "the answer could not be read") from exc


def latest_stable(releases: Any) -> Dict[str, str]:
    """The newest stable release. Alpha releases are in a list of their own and never offered."""
    try:
        stable = [r for r in releases["releases"]["stable"] if version_key(r.get("id"))]
        newest = max(stable, key=lambda r: version_key(r["id"]))
    except (KeyError, TypeError, AttributeError, ValueError) as exc:
        raise Problem("download", "the list of versions could not be read") from exc
    version = str(newest["id"]).lstrip("v")
    return {"version": version, "url": f"https://github.com/meshtastic/firmware/releases/tag/v{version}"}


def target_from_model(devices: Any, model: Any) -> str:
    """The build for a hardware model, for radios whose firmware is too old to name its build. Only when there is
    exactly one: several builds for one model (with and without a display, say) can't be told apart from here."""
    found = {str(d.get("platformioTarget") or "") for d in devices if isinstance(d, dict) and d.get("hwModel") == model}
    found.discard("")
    return found.pop() if model and len(found) == 1 else ""


def plan_from_manifest(manifest: Any, version: str, target: str) -> Dict[str, Any]:
    """What to write and where, from the manifest of one version and board."""
    try:
        if manifest["version"] != version or manifest["platformioTarget"] != target:
            raise Problem("manifest", "it is for another version or board")
        mcu = str(manifest["mcu"])
        if mcu not in CHIPS:
            raise Problem("board", mcu)
        name = f"firmware-{target}-{version}.bin"
        image = next(f for f in manifest["files"] if f["name"] == name)
        if image["part_name"] != "app0":
            raise Problem("manifest", "the file is not for the application partition")
        # by its role: boards with 4 MB call it "app", the others "app0"
        part, = [p for p in manifest["part"] if p["type"] == "app" and p["subtype"] == "ota_0"]
        plan = {"version": version, "target": target, "chip": mcu, "file": name,
                "md5": str(image["md5"]).lower(), "bytes": int(image["bytes"]),
                "offset": int(str(part["offset"]), 0), "size": int(str(part["size"]), 0)}
    except (KeyError, TypeError, ValueError, StopIteration) as exc:
        raise Problem("manifest", "it could not be read") from exc
    if not re.fullmatch(r"[0-9a-f]{32}", plan["md5"]) or not 0 < plan["bytes"] <= min(plan["size"], MAX_IMAGE) \
            or plan["offset"] < 0x10000 or plan["offset"] % 0x10000:
        raise Problem("manifest", "its sizes don't add up")
    return plan


def check_image(data: bytes, plan: Dict[str, Any]) -> None:
    if len(data) != plan["bytes"] or hashlib.md5(data, usedforsecurity=False).hexdigest() != plan["md5"]:
        raise Problem("damaged")
    if len(data) < 24 or data[0] != 0xE9 or struct.unpack_from("<H", data, 12)[0] != CHIPS[plan["chip"]]:
        raise Problem("damaged", "not an application for this chip")


def check_partitions(table: bytes, plan: Dict[str, Any]) -> None:
    """The radio's own partition table must have the application where the manifest says it is."""
    for start in range(0, len(table) - 31, 32):
        magic, kind, subtype, offset, size = struct.unpack_from("<HBBII", table, start)
        if magic != 0x50AA:
            break
        if kind == 0 and subtype == 0x10:  # app, ota_0
            if offset == plan["offset"] and size == plan["size"]:
                return
            raise Problem("partitions", f"application at {offset:#x}, {size:#x} bytes")
    raise Problem("partitions", "no application partition found")


class Updater:
    """One radio, one job at a time. `hooks` gives it the service's own functions: bridge_status(), stop_bridge(),
    start_bridge(), backup() (returns the file's path) and busy() (another radio command is running)."""

    def __init__(self, folder: Path, hooks: Any, user: str = "", connection: Callable[[], str] = lambda: "auto",
                 python: str = ESPTOOL_PYTHON, sys_tty: Path = Path("/sys/class/tty"), dev: Path = Path("/dev")) -> None:
        self.folder, self.hooks, self.user, self.connection = Path(folder), hooks, user, connection
        self.python, self.sys_tty, self.dev = python, Path(sys_tty), Path(dev)
        self.state_file = self.folder / "state.json"
        self.lock = threading.RLock()
        self.thread: Optional[threading.Thread] = None
        self.answer_timeout, self.port_timeout, self.settle, self.silence = 150.0, 15.0, 1.5, 120.0
        self.saved = self._load()
        self.job: Dict[str, Any] = self.saved.get("job") or {"state": "idle"}
        self.interrupted = self.job.get("state") == "running"  # the service or the whole Bothy stopped in the middle
        if self.interrupted:
            self._finish("failed", "interrupted")
            for old in self.folder.glob("table-*"):  # from _write
                shutil.rmtree(old, ignore_errors=True)

    # -- state -------------------------------------------------------------------------------------------------
    def _load(self) -> Dict[str, Any]:
        try:
            value = json.loads(self.state_file.read_text(encoding="utf-8"))
            return value if isinstance(value, dict) else {}
        except (OSError, ValueError):
            return {}

    def _save(self) -> None:
        with self.lock:
            self.saved["job"] = self.job
            self.folder.mkdir(parents=True, exist_ok=True)
            new = self.state_file.with_suffix(".new")
            with open(new, "w", encoding="utf-8") as handle:
                json.dump(self.saved, handle, indent=1)
                handle.flush()
                os.fsync(handle.fileno())  # a retry after a power cut depends on it
            os.replace(new, self.state_file)

    def _step(self, step: str, percent: Optional[int] = None) -> None:
        with self.lock:
            changed = self.job.get("step") != step
            self.job.update(step=step, percent=percent)
            if changed:
                self._save()

    def _finish(self, state: str, code: str, detail: str = "") -> None:
        with self.lock:
            self.job.update(state=state, code=code, detail=detail[-600:], percent=None, finished=now_iso())
            self._save()

    def running(self) -> bool:
        return self.job.get("state") == "running"

    # -- what the page shows -----------------------------------------------------------------------------------
    def radio(self) -> Dict[str, Any]:
        """The connected radio, as the bridge reports it."""
        status = self.hooks.bridge_status() or {}
        radio = status.get("radio") if status.get("connected") and isinstance(status.get("radio"), dict) else {}
        target = str(radio.get("target") or "")
        return {"connected": bool(status.get("connected")), "mode": str(status.get("mode") or ""),
                "installed": str(radio.get("firmware") or ""),
                "target": target if TARGET.fullmatch(target) else "", "model": radio.get("model"),
                "model_name": str(radio.get("model_name") or ""),
                "port": str((status.get("serial_health") or {}).get("resolved") or "")}

    def status(self) -> Dict[str, Any]:
        radio = self.radio() if not self.running() else {}
        with self.lock:
            if radio.get("installed") and self.saved.get("pending"):
                # the radio runs again (the write had finished, or it was repaired elsewhere): nothing left to retry
                self._forget_pending()
            if (self.job.get("state") == "failed" and self.job.get("code") in ("no_answer", "same_version")
                    and version_key(radio.get("installed")) == version_key(self.job.get("version"))):
                self._finish("done", "updated")  # it came back later, for example after it was plugged in again
            pending, check = self.saved.get("pending"), self.saved.get("check") or {}
            job = dict(self.job)
        if check and radio.get("connected") and (check.get("model") != radio["model"]
                                                 or (radio["target"] and check.get("target") != radio["target"])):
            check = {}  # another radio is plugged in now
        reason = ""
        if not self.running() and not pending:
            if self.connection() in ("tcp", "ble"):
                reason = "connection"
            elif self.connection() in ("none", "demo") or radio.get("mode") == "demo":
                reason = "no_radio"
            elif not radio.get("connected"):
                reason = "not_connected"
            elif not radio.get("installed"):
                reason = "unknown_version"
            else:
                reason = str(check.get("problem") or "")
        latest = str(check.get("version") or "")
        return {"ok": True, "radio": {k: radio.get(k) for k in ("connected", "installed", "target", "model_name")},
                "board": check.get("board") or "", "latest": latest, "notes": check.get("url") or "",
                "checked": check.get("checked") or "", "reason": reason,
                "update": bool(latest and not reason and not pending and is_newer(latest, radio.get("installed"))),
                "retry": bool(pending and not self.running()), "retry_version": (pending or {}).get("version", ""),
                "flasher": FLASHER_URL, "job": job}

    # -- checking ----------------------------------------------------------------------------------------------
    def check(self) -> Dict[str, Any]:
        """Asks Meshtastic for the newest stable version, and whether it exists for this radio's board."""
        if self.running():
            raise Problem("busy")
        radio = self.radio()
        if not radio["connected"]:
            raise Problem("not_connected")
        latest = latest_stable(fetch_json(RELEASES_URL))
        result = {**latest, "checked": now_iso(), "target": radio["target"], "model": radio["model"], "problem": ""}
        if not result["target"]:
            devices = fetch_json(DEVICES_URL)
            result["target"] = target_from_model(devices if isinstance(devices, list) else [], radio["model"])
        if not TARGET.fullmatch(result["target"]):
            result.update(target="", problem="unknown_board")
        else:
            try:
                manifest = self._manifest(latest["version"], result["target"])
                result["board"] = str(manifest.get("displayName") or "")[:80] if isinstance(manifest, dict) else ""
                plan_from_manifest(manifest, latest["version"], result["target"])
            except Problem as exc:
                if exc.code not in ("missing", "board", "manifest"):
                    raise
                result["problem"] = "no_build" if exc.code == "missing" else exc.code
        with self.lock:
            self.saved["check"] = result
            self._save()
        return self.status()

    @staticmethod
    def _manifest(version: str, target: str) -> Any:
        return fetch_json(FILES_URL.format(version=version, name=f"firmware-{target}-{version}.mt.json"))

    # -- starting ----------------------------------------------------------------------------------------------
    def start(self, version: str) -> Dict[str, Any]:
        """Starts the update to `version`: the one the page showed, which must still be the one found."""
        with self.lock:
            if self.running() or self.hooks.busy():
                raise Problem("busy")
            status = self.status()
            if status["reason"]:
                raise Problem(status["reason"])
            if not status["update"] or version != status["latest"]:
                raise Problem("no_update")
            radio = self.radio()
            usb = self.usb_position(Path(radio["port"]).name) if radio["port"] else ""
            if not usb:
                raise Problem("not_usb")
            return self._launch({"version": version, "from": radio["installed"]},
                                lambda: self._update(version, str(self.saved["check"]["target"]), usb))

    def retry(self) -> Dict[str, Any]:
        with self.lock:
            if self.running() or self.hooks.busy():
                raise Problem("busy")
            self.status()  # forgets the pending write when the radio answers again
            pending = self.saved.get("pending")
            if not pending:
                raise Problem("no_update")
            return self._launch({"version": pending["version"], "from": self.job.get("from", "")},
                                lambda: self._write(dict(pending)))

    def _launch(self, facts: Dict[str, Any], work: Callable[[], None]) -> Dict[str, Any]:
        if not Path(self.python).exists():
            raise Problem("tool")
        self.job = {"state": "running", "step": "download", "percent": None, "code": "", "detail": "",
                    "started": now_iso(), **facts}
        self._save()
        self.thread = threading.Thread(target=self._run, args=(work,), name="radio-firmware", daemon=True)
        self.thread.start()
        return self.status()

    def _run(self, work: Callable[[], None]) -> None:
        bridge_started = False
        try:
            work()
            self._step("restart")
            self.hooks.start_bridge()
            bridge_started = True
            self._confirm()
        except Problem as exc:
            self._finish("failed", exc.code, exc.detail)
        except Exception as exc:  # noqa: BLE001  (the job must always end, with the bridge running again)
            self._finish("failed", "error", f"{type(exc).__name__}: {exc}")
        finally:
            if not bridge_started:
                self.hooks.start_bridge()

    # -- the job -----------------------------------------------------------------------------------------------
    def _update(self, version: str, target: str, usb: str) -> None:
        plan = {**plan_from_manifest(self._manifest(version, target), version, target), "usb": usb}
        self._image(plan)
        self._step("backup")
        self.hooks.stop_bridge()
        try:
            backup = self.hooks.backup()
        except Exception as exc:  # noqa: BLE001
            raise Problem("backup", str(exc)) from exc
        with self.lock:
            self.job["backup"] = backup
        self._write(plan)

    def _image(self, plan: Dict[str, Any]) -> Path:
        """The verified file: the one already here, or a fresh download."""
        path = self.folder / plan["file"]
        try:
            check_image(path.read_bytes(), plan)
            return path
        except (OSError, Problem):
            pass
        self._step("download", 0)
        data = fetch(FILES_URL.format(version=plan["version"], name=plan["file"]), plan["bytes"],
                     lambda done: self._step("download", min(100, done * 100 // plan["bytes"])))
        check_image(data, plan)
        self.folder.mkdir(parents=True, exist_ok=True)
        for old in self.folder.glob("firmware-*.bin"):
            old.unlink()
        with open(path, "wb") as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(path, 0o644)
        return path

    def _write(self, plan: Dict[str, Any]) -> None:
        path = self._image(plan)
        self._step("prepare")
        self.hooks.stop_bridge()
        resets = self._enter_bootloader(plan)
        with tempfile.TemporaryDirectory(prefix="table-", dir=self.folder) as temp:
            if self.user and os.geteuid() == 0:
                entry = pwd.getpwnam(self.user)
                os.chown(temp, entry.pw_uid, entry.pw_gid)
            table = Path(temp) / "partitions.bin"
            self._esptool(plan, resets, "no-reset",
                          ["read-flash", hex(PARTITION_TABLE), hex(PARTITION_TABLE_SIZE), str(table)])
            data = table.read_bytes()
        try:
            check_partitions(data, plan)
        except Problem:
            self._leave_bootloader(plan)  # nothing was written: start the radio's own firmware again
            raise
        with self.lock:
            self.saved["pending"] = plan
            self._save()
        self._step("write", 0)
        self._esptool(plan, ["no-reset", "default-reset"], "no-reset", ["write-flash", hex(plan["offset"]), str(path)],
                      lambda percent: self._step("write", percent))
        self._step("restart")
        self._leave_bootloader(plan)
        with self.lock:  # esptool compared what the radio holds with the file
            self._forget_pending()

    def _forget_pending(self) -> None:
        pending = self.saved.pop("pending", None)
        if pending:
            (self.folder / pending["file"]).unlink(missing_ok=True)
            if self.job.get("state") == "failed":  # its "Try again" is gone, so is its message
                self.job = {"state": "idle"}
            self._save()

    def _confirm(self) -> None:
        """Waits until the bridge reaches the radio again and reports the new version."""
        deadline = time.monotonic() + self.answer_timeout
        while time.monotonic() < deadline:
            installed = self.radio()["installed"]
            if installed:
                if version_key(installed) == version_key(self.job["version"]):
                    self._finish("done", "updated")
                else:
                    self._finish("failed", "same_version", installed)
                return
            time.sleep(min(2.0, self.settle + 0.01))
        self._finish("failed", "no_answer")

    # -- USB and esptool ---------------------------------------------------------------------------------------
    def _usb_device(self, tty: str) -> Optional[Path]:
        """The USB device a serial port belongs to, from the kernel's device tree."""
        if not tty or not (self.sys_tty / tty / "device").exists():
            return None
        folder = (self.sys_tty / tty / "device").resolve()
        for parent in (folder, *folder.parents):
            if (parent / "idVendor").exists():
                return parent
        return None

    def usb_position(self, tty: str) -> str:
        """Where the radio is plugged in ("3-2"). Its name and even its USB ID change in the bootloader; this stays."""
        device = self._usb_device(tty)
        return device.name if device else ""

    def port(self, usb: str) -> Tuple[str, str]:
        """The serial port at a USB position and its USB vendor, waiting for a radio that is just restarting."""
        deadline = time.monotonic() + self.port_timeout
        while True:
            for entry in sorted(self.sys_tty.glob("tty[AU]*")):
                device = self._usb_device(entry.name)
                if device and device.name == usb and (self.dev / entry.name).exists():
                    return str(self.dev / entry.name), (device / "idVendor").read_text().strip().lower()
            if time.monotonic() >= deadline:
                raise Problem("unplugged")
            time.sleep(0.25)

    def _enter_bootloader(self, plan: Dict[str, Any]) -> List[str]:
        """Radios with their own USB restart into the bootloader when the port is opened at 1200 baud, the way
        Meshtastic's and Arduino's tools do it. The others are reset by esptool through the serial converter."""
        port, vendor = self.port(plan["usb"])
        if vendor == ESPRESSIF:
            self.touch(port)
            time.sleep(self.settle)
            self.port(plan["usb"])
        return ["default-reset", "no-reset"]

    def _leave_bootloader(self, plan: Dict[str, Any]) -> None:
        """Starts the radio's firmware. Over a serial converter esptool pulls the reset line. A radio with its own USB
        has none: the usual reset restarts only part of the chip, and a Heltec V4 didn't come back from it until it was
        unplugged. There the chip's watchdog restarts all of it. A failure isn't the update's: _confirm sees the result."""
        try:
            _, vendor = self.port(plan["usb"])
            if vendor == ESPRESSIF:
                address, bit = STAY_IN_BOOTLOADER.get(plan["chip"], ("", ""))
                self._esptool(plan, ["no-reset", "default-reset"], "watchdog-reset",
                              ["write-mem", address, "0x0", bit] if address else ["read-mac"])
                time.sleep(self.settle)  # it leaves USB for a moment
            else:
                self._esptool(plan, ["no-reset", "default-reset"], "hard-reset", ["read-mac"])
        except Problem as exc:
            print(f"radio firmware: the radio could not be restarted: {exc}", flush=True)

    @staticmethod
    def touch(port: str) -> None:
        try:
            handle = os.open(port, os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)
        except OSError:
            return  # esptool reports it properly
        try:
            settings = termios.tcgetattr(handle)
            settings[4] = settings[5] = termios.B1200
            termios.tcsetattr(handle, termios.TCSANOW, settings)
            fcntl.ioctl(handle, termios.TIOCMBIC, struct.pack("I", termios.TIOCM_DTR))
            time.sleep(0.1)
        except (OSError, termios.error):
            pass  # the radio restarted at once and the port is gone
        finally:
            try:
                os.close(handle)
            except OSError:
                pass

    def _esptool(self, plan: Dict[str, Any], resets: List[str], after: str, command: List[str],
                 progress: Optional[Callable[[int], None]] = None) -> str:
        """Runs esptool, trying each way of reaching the bootloader. Only a failed connection is tried again."""
        output = ""
        for before in resets:
            port, _ = self.port(plan["usb"])
            args = [self.python, "-m", "esptool", "--chip", plan["chip"], "--port", port, "--baud", "115200",
                    "--before", before, "--after", after, *command]
            if self.user and os.geteuid() == 0:
                args = ["runuser", "-u", self.user, "--", *args]
            code, output, wrote = self._stream(args, progress)
            print(f"radio firmware: {command[0]} (before {before}, after {after}): exit {code}", flush=True)
            if code == 0:
                return output
            last = next((line for line in reversed(output.splitlines()) if line.strip()), "")
            if re.search(r"this chip is|wrong --chip|not an? ESP32", output, re.I):
                raise Problem("wrong_chip", last)
            if wrote or not NOT_CONNECTED.search(output):
                raise Problem("write" if command[0] == "write-flash" else "connect", output)
            time.sleep(self.settle)
        raise Problem("write" if self.saved.get("pending") else "connect", output)

    def _stream(self, args: List[str], progress: Optional[Callable[[int], None]]) -> Tuple[int, str, bool]:
        """Runs a command, reads its percentages while it works, and stops it when it goes silent."""
        env = {**os.environ, "PYTHONUNBUFFERED": "1", "COLUMNS": "200", "NO_COLOR": "1", "TERM": "dumb"}
        process = subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                   cwd=self.folder, env=env, start_new_session=True)
        output, wrote = "", False
        assert process.stdout is not None
        try:
            while True:
                if not select.select([process.stdout], [], [], self.silence)[0]:
                    output += "\nno answer from the radio"
                    break
                chunk = os.read(process.stdout.fileno(), 4096)
                if not chunk:
                    break
                output = (output + chunk.decode("utf-8", "replace"))[-8000:]
                found = PERCENT.findall(output[-400:])
                if progress and found:
                    wrote = True
                    progress(min(100, int(found[-1])))
        finally:
            if process.stdout:
                process.stdout.close()
            for sign in (signal.SIGTERM, signal.SIGKILL):  # the whole group: runuser starts esptool as its child
                try:
                    process.wait(timeout=5)
                    break
                except subprocess.TimeoutExpired:
                    os.killpg(process.pid, sign)
            process.wait()
        return process.returncode, output, wrote
