#!/usr/bin/env python3
"""Updating a Meshtastic radio's firmware (services/mesh/bothy_radio_firmware.py), without a radio or the internet:
a stand-in for Meshtastic's servers, for the USB device tree, for the bridge, and for esptool with a "flash" file."""
import hashlib
import importlib.util
import json
import os
import pathlib
import shutil
import stat
import struct
import sys
import tempfile
import threading
import time
import types

REPO = pathlib.Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("bothy_radio_firmware", REPO / "services/mesh/bothy_radio_firmware.py")
fw = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = fw
spec.loader.exec_module(fw)

NEW, OLD = "2.7.26.54e0d8d", "2.7.15.567b8ea"
IMAGE = bytearray(os.urandom(200_000))
IMAGE[0] = 0xE9
struct.pack_into("<H", IMAGE, 12, 9)  # ESP32-S3
IMAGE = bytes(IMAGE)
NAME = f"firmware-heltec-v4-{NEW}.bin"

STAND_IN_ESPTOOL = r'''#!/usr/bin/env python3
import json, os, pathlib, sys, time
here = pathlib.Path(__file__).resolve().parent
a = sys.argv[1:]
assert a[:2] == ["-m", "esptool"], a
opts = dict(zip(a[2:12:2], a[3:12:2])); cmd = a[12:]
assert list(opts) == ["--chip", "--port", "--baud", "--before", "--after"], a
with open(here / "calls.jsonl", "a") as f: f.write(json.dumps([opts, cmd]) + "\n")
fault = json.loads((here / "fault.json").read_text())
if opts["--chip"] != fault.get("chip", "esp32s3"):
    print("A fatal error occurred: This chip is ESP32, not ESP32-S3. Wrong chip argument?"); sys.exit(2)
if opts["--before"] in fault.get("unreachable", []):
    print("Connecting......\nA fatal error occurred: Failed to connect to ESP32-S3: No serial data received."); sys.exit(2)
flash = here / "flash.bin"
if cmd[0] == "read-flash":
    data = flash.read_bytes(); start, size = int(cmd[1], 0), int(cmd[2], 0)
    pathlib.Path(cmd[3]).write_bytes(data[start:start + size]); print("Read 3072 bytes 100.0%")
elif cmd[0] == "write-flash":
    new = pathlib.Path(cmd[2]).read_bytes(); start = int(cmd[1], 0); data = bytearray(flash.read_bytes())
    for part in range(1, 11):
        if fault.get("break") == part: print("A serial exception error occurred: device disconnected"); sys.exit(1)
        if fault.get("hang") == part: time.sleep(60)
        stop = len(new) * part // 10; data[start:start + stop] = new[:stop]; flash.write_bytes(data)
        print(f"Writing at 0x{start + stop:08x} [===>   ]  {part * 10:5.1f}% {stop}/{len(new)} bytes...", flush=True)
        time.sleep(0.03)
    print("Hash of data verified.")
elif cmd[0] == "write-mem": assert cmd[1:] == ["0x6000812c", "0x0", "0x1"], cmd
elif cmd[0] != "read-mac": sys.exit("unknown command")
(here / "bootloader").write_text("no" if opts["--after"] in fault.get("restarts", ["watchdog-reset"]) else "yes")
print("Resetting...")
'''


def partition(kind, subtype, offset, size, name):
    return struct.pack("<HBBII16sI", 0x50AA, kind, subtype, offset, size, name.encode(), 0)


def manifest(target="heltec-v4", version=NEW, mcu="esp32s3", image=IMAGE, **more):
    name = f"firmware-{target}-{version}.bin"
    return {"version": version, "platformioTarget": target, "mcu": mcu, "displayName": "Heltec V4",
            "files": [{"name": name.replace(".bin", ".factory.bin"), "md5": "0" * 32, "bytes": 5},
                      {"name": name, "md5": hashlib.md5(image).hexdigest(), "bytes": len(image), "part_name": "app0"}],
            "part": [{"name": "nvs", "type": "data", "subtype": "nvs", "offset": "0x9000", "size": "0x5000"},
                     {"name": "app0", "type": "app", "subtype": "ota_0", "offset": "0x10000", "size": "0x640000"}], **more}


class Scene:
    """One radio on USB port 3-2 of a Bothy, running OLD."""

    def __init__(self, target="heltec-v4", installed=OLD, model=110, app_size=0x640000):
        self.root = pathlib.Path(tempfile.mkdtemp(prefix="bothy-firmware-"))
        for name in ("dev", "tools", "sys/class/tty"):
            (self.root / name).mkdir(parents=True)
        self.installed, self.target, self.model = installed, target, model
        self.bridge, self.log, self.online, self.other_command, self.backup_fails = True, [], True, False, False
        self.plug("ttyACM0", "3-2")
        self.plug("ttyUSB0", "3-1", "1a86")  # something else on USB, which must never be touched
        flash = bytearray(b"\xff" * 0x100000)
        table = (partition(1, 2, 0x9000, 0x5000, "nvs") + partition(1, 0, 0xE000, 0x2000, "otadata")
                 + partition(0, 0x10, 0x10000, app_size, "app0"))
        flash[0x8000:0x8000 + len(table)] = table
        flash[0x9000:0x9010] = b"channels+keys!!!"
        (self.root / "tools/flash.bin").write_bytes(flash)
        self.before = bytes(flash)
        self.python = self.root / "tools/python"
        self.python.write_text(STAND_IN_ESPTOOL)
        self.python.chmod(self.python.stat().st_mode | stat.S_IXUSR)
        self.fault()
        self.files = {fw.RELEASES_URL: {"releases": {
            "stable": [{"id": "v2.7.15.567b8ea"}, {"id": "v" + NEW}, {"id": "nonsense"}],
            "alpha": [{"id": "v2.8.1.aaaaaaa"}]}},
            fw.DEVICES_URL: [{"hwModel": 110, "platformioTarget": "heltec-v4"}, {"hwModel": 43, "platformioTarget": "heltec-v3"},
                             {"hwModel": 50, "platformioTarget": "t-deck"}, {"hwModel": 50, "platformioTarget": "t-deck-tft"}],
            self.url("heltec-v4", ".mt.json"): manifest(), self.url("heltec-v4", ".bin"): IMAGE,
            self.url("rak4631", ".mt.json"): manifest("rak4631", mcu="nrf52840")}
        self.touched = []
        self.updater = self.make()

    def url(self, target, ending):
        return fw.FILES_URL.format(version=NEW, name=f"firmware-{target}-{NEW}{ending}")

    def make(self):
        hooks = types.SimpleNamespace(bridge_status=self.status, stop_bridge=self.stop, start_bridge=self.start,
                                      busy=lambda: self.other_command, backup=self.backup)
        updater = fw.Updater(self.root / "state", hooks, python=str(self.python), dev=self.root / "dev",
                             sys_tty=self.root / "sys/class/tty", connection=lambda: self.kind)
        updater.answer_timeout, updater.port_timeout, updater.settle, updater.silence = 0.6, 0.3, 0.0, 3
        updater.touch = self.touched.append
        return updater

    kind = "auto"

    def plug(self, tty, usb, vendor="303a"):
        device = self.root / f"sys/devices/usb3/{usb}"
        (device / f"{usb}:1.0").mkdir(parents=True, exist_ok=True)
        (device / "idVendor").write_text(vendor + "\n")
        (self.root / "sys/class/tty" / tty).mkdir()
        (self.root / "sys/class/tty" / tty / "device").symlink_to(device / f"{usb}:1.0")
        (self.root / "dev" / tty).write_text("")

    def unplug(self, tty):
        shutil.rmtree(self.root / "sys/class/tty" / tty)
        (self.root / "dev" / tty).unlink()

    def fault(self, **faults):
        (self.root / "tools/fault.json").write_text(json.dumps(faults))

    def flash(self):
        return (self.root / "tools/flash.bin").read_bytes()

    def calls(self):
        path = self.root / "tools/calls.jsonl"
        return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []

    def boots(self):
        """What the radio runs: the new image, the old one, or nothing (a half-written application)."""
        if self.flash()[0x10000:0x10000 + len(IMAGE)] == IMAGE:
            return NEW
        return self.installed if self.flash() == self.before else ""

    def status(self):
        waits = self.root / "tools/bootloader"
        version = self.boots() if self.bridge and not (waits.exists() and waits.read_text() == "yes") else ""
        if not version:
            return {"connected": False, "mode": "serial", "radio": {}}
        return {"connected": True, "mode": "serial", "serial_health": {"resolved": "/dev/ttyACM0"},
                "radio": {"firmware": version, "target": self.target, "model": self.model, "model_name": "HELTEC_V4"}}

    def stop(self):
        self.bridge = False
        self.log.append("stop")

    def start(self):
        self.bridge = True
        self.log.append("start")

    def backup(self):
        assert not self.bridge, "the bridge still holds the radio"
        self.log.append("backup")
        if self.backup_fails:
            raise RuntimeError("no answer")
        return "/data/backups/meshtastic-config/x.yaml"

    def fetch(self, url, limit, progress=None):
        if not self.online:
            raise fw.Problem("offline")
        if url not in self.files:
            raise fw.Problem("missing", "HTTP 404")
        data = self.files[url]
        data = data if isinstance(data, bytes) else json.dumps(data).encode()
        assert len(data) <= limit
        if progress:
            progress(len(data))
        return data

    def __enter__(self):
        fw.fetch = self.fetch
        return self

    def __exit__(self, *_):
        shutil.rmtree(self.root)

    def wait(self):
        self.updater.thread.join(20)
        assert not self.updater.thread.is_alive(), "the job never ended"
        assert self.bridge, "the bridge was left stopped"
        return self.updater.status()


def problem(work):
    try:
        work()
    except fw.Problem as exc:
        return exc.code
    raise AssertionError("it was accepted")


# An update, from the check to the new version.
with Scene() as s:
    first = s.updater.status()
    assert first["radio"]["installed"] == OLD and not first["update"] and not first["checked"] and not first["reason"], first
    assert problem(lambda: s.updater.start(NEW)) == "no_update", "nothing may be written before a check"
    found = s.updater.check()
    assert found["update"] and found["latest"] == NEW and found["board"] == "Heltec V4", found
    assert problem(lambda: s.updater.start("2.8.1.aaaaaaa")) == "no_update", "only the version found is written"
    seen = []
    step = s.updater._step
    s.updater._step = lambda name, percent=None: (seen.append((name, percent)), step(name, percent))
    assert s.updater.start(NEW)["job"]["state"] == "running"
    done = s.wait()
    assert done["job"]["state"] == "done" and done["job"]["code"] == "updated" and done["job"]["from"] == OLD, done
    assert done["radio"]["installed"] == NEW and not done["update"] and not done["retry"], done
    assert list(dict.fromkeys(n for n, _ in seen)) == ["download", "backup", "prepare", "write", "restart"], seen
    written = [percent for name, percent in seen if name == "write"]  # a busy machine reads several steps at once
    assert written[0] == 0 and written[-1] == 100 and written == sorted(written) and len(set(written)) > 2, seen
    assert s.log.index("stop") < s.log.index("backup") and s.log[-1] == "start", s.log
    flash = s.flash()
    assert flash[0x10000:0x10000 + len(IMAGE)] == IMAGE
    assert flash[:0x10000] == s.before[:0x10000] and flash[0x10000 + len(IMAGE):] == s.before[0x10000 + len(IMAGE):], \
        "only the application may change"
    assert all(opts["--port"].endswith("/ttyACM0") for opts, _ in s.calls()), s.calls()
    assert [(cmd[0], opts["--after"]) for opts, cmd in s.calls()] == [
        ("read-flash", "no-reset"), ("write-flash", "no-reset"), ("write-mem", "watchdog-reset")], s.calls()
    assert s.calls()[1][1][1] == "0x10000", s.calls()
    assert s.touched and not list((s.root / "state").glob("*.bin")) and not list((s.root / "state").glob("table-*"))
print("PASS an update writes only the application, after a backup, and the new version is confirmed")

with Scene(installed=NEW) as s:
    assert not s.updater.check()["update"]
with Scene(installed="2.8.0.abcdef0") as s:
    found = s.updater.check()
    assert not found["update"] and found["latest"] == NEW and problem(lambda: s.updater.start(NEW)) == "no_update", found

# How Meshtastic describes the boards with 4 MB (LilyGO T-Beam and others): the partition is called "app".
small = manifest("tbeam", mcu="esp32")
small["part"][1].update(name="app", offset="0x010000", size="0x250000")
plan = fw.plan_from_manifest(small, NEW, "tbeam")
assert (plan["offset"], plan["size"], plan["chip"]) == (0x10000, 0x250000, "esp32"), plan
small["files"][1]["part_name"] = "app1"
assert problem(lambda: fw.plan_from_manifest(small, NEW, "tbeam")) == "manifest"
small["part"] = small["part"][:1]
assert problem(lambda: fw.plan_from_manifest(small, NEW, "tbeam")) == "manifest"
print("PASS both ways Meshtastic names the application partition are read")
print("PASS nothing is offered when the radio is up to date or newer, and alpha versions never are")

# Radios that can't be updated here, and ones that can't be identified.
for scene, reason in ((dict(target="rak4631", model=9), "board"), (dict(target="own-board", model=255), "no_build"),
                      (dict(target="", model=50), "unknown_board"), (dict(target="../x", model=0), "unknown_board")):
    with Scene(**scene) as s:
        found = s.updater.check()
        assert found["reason"] == reason and not found["update"], (scene, found)
        assert problem(lambda: s.updater.start(NEW)) == reason and not s.calls()
with Scene(target="") as s:
    assert s.updater.check()["update"], "an older radio is known by its model when only one build fits"
    s.target, s.model = "heltec-v3", 43
    assert not s.updater.status()["checked"], "a check belongs to the radio it was made for"
for kind in ("tcp", "ble"):
    with Scene() as s:
        s.kind = kind
        assert s.updater.status()["reason"] == "connection"
with Scene() as s:
    s.updater.check()
    s.bridge = False
    assert s.updater.status()["reason"] == "not_connected" and problem(s.updater.check) == "not_connected"
print("PASS other boards, unknown ones, and network or Bluetooth radios are refused with a reason")

# Anything that isn't right stops the update before the radio is written to.
def refused(code, **changes):
    with Scene(**changes.pop("scene", {})) as s:
        s.updater.check()
        prepare = changes.pop("prepare", None)
        if prepare:
            prepare(s)
        s.updater.start(NEW)
        result = s.wait()
        assert result["job"]["state"] == "failed" and result["job"]["code"] == code, (code, result["job"])
        assert s.flash() == s.before and not result["retry"], code
        assert "write-flash" not in [cmd[0] for _, cmd in s.calls()], code
        return s.calls()


def bad_download(s):
    s.files[s.url("heltec-v4", ".bin")] = IMAGE[:-1] + bytes([IMAGE[-1] ^ 1])


def wrong_chip_image(s):
    image = IMAGE[:12] + b"\x00\x00" + IMAGE[14:]
    s.files[s.url("heltec-v4", ".bin")] = image
    s.files[s.url("heltec-v4", ".mt.json")] = manifest(image=image)


refused("damaged", prepare=bad_download)
refused("damaged", prepare=wrong_chip_image)
refused("offline", prepare=lambda s: setattr(s, "online", False))
refused("backup", prepare=lambda s: setattr(s, "backup_fails", True))
refused("manifest", prepare=lambda s: s.files.update({s.url("heltec-v4", ".mt.json"): manifest("heltec-v3")}))
refused("wrong_chip", prepare=lambda s: s.fault(chip="esp32"))
refused("connect", prepare=lambda s: s.fault(unreachable=["default-reset", "no-reset"]))
calls = refused("partitions", scene={"app_size": 0x330000})
assert calls[-1][1][0] == "write-mem" and calls[-1][0]["--after"] == "watchdog-reset", "the radio must be started again"
with Scene() as s:  # a radio with a serial converter is restarted with its reset line
    s.unplug("ttyACM0")
    s.plug("ttyACM0", "3-2", "10c4")
    s.fault(restarts=["hard-reset"])
    s.updater.check()
    s.updater.start(NEW)
    assert s.wait()["job"]["code"] == "updated" and not s.touched, s.updater.job
    assert s.calls()[-1][1] == ["read-mac"] and s.calls()[-1][0]["--after"] == "hard-reset", s.calls()
print("PASS the radio is restarted completely, or with its reset line when it has a serial converter")
with Scene() as s:
    s.updater.check()
    s.other_command = True
    assert problem(lambda: s.updater.start(NEW)) == "busy"
print("PASS a damaged download, a wrong board, chip or partition table, a failed backup or no internet writes nothing")

# An interrupted write: the radio stays in its bootloader, under another name, and can be written again offline.
for fault in ({"break": 5}, {"hang": 5}):
    with Scene() as s:
        s.updater.check()
        s.fault(**fault)
        s.updater.silence = 1
        s.updater.start(NEW)
        broken = s.wait()
        assert broken["job"]["code"] == "write" and broken["retry"] and broken["retry_version"] == NEW, broken
        assert not s.boots() and not broken["radio"]["connected"] and not broken["update"] and not broken["reason"], broken
        s.online = False
        s.unplug("ttyACM0")
        assert s.updater.retry()["job"]["state"] == "running"
        assert s.wait()["job"]["code"] == "unplugged" and s.updater.status()["retry"]
        s.plug("ttyACM1", "3-2")
        s.fault(unreachable=["default-reset"])
        s.updater = s.make()  # also after a restart of the Bothy
        assert s.updater.status()["retry"]
        s.updater.retry()
        repaired = s.wait()
        assert repaired["job"]["code"] == "updated" and not repaired["retry"] and s.boots() == NEW, repaired
        assert s.calls()[-1][0]["--port"].endswith("/ttyACM1")
        assert problem(s.updater.retry) == "no_update"
print("PASS an interrupted or stuck write can be tried again, offline, after a restart and under another port name")

with Scene() as s:  # the Bothy loses power while it writes
    s.updater.check()
    s.fault(**{"break": 5})
    s.updater.start(NEW)
    s.wait()
    s.updater.job["state"] = "running"
    s.updater._save()
    s.updater = s.make()
    after = s.updater.status()
    assert s.updater.interrupted and after["job"]["code"] == "interrupted" and after["retry"], after
    (s.root / "tools/flash.bin").write_bytes(s.before)  # repaired with another program
    (s.root / "tools/bootloader").write_text("no")
    after = s.updater.status()
    assert not after["retry"] and after["job"]["state"] == "idle" and after["update"], after
print("PASS a power cut is remembered, and forgotten when the radio answers again")

with Scene() as s:  # written and verified, but the radio doesn't come back
    s.updater.check()
    s.start = lambda: setattr(s, "bridge", True)
    real = s.status
    s.updater.hooks.bridge_status = lambda: real() if s.boots() == OLD else {"connected": False}
    s.updater.start(NEW)
    result = s.wait()
    assert result["job"]["code"] == "no_answer" and not result["retry"], result
    s.updater.hooks.bridge_status = real  # plugged in again
    result = s.updater.status()
    assert result["job"]["state"] == "done" and result["radio"]["installed"] == NEW and not result["update"], result
print("PASS a radio that doesn't answer after a verified write is reported")

# The service: routes, the confirmation, and other radio commands during an update.
os.environ["BOTHY_GATEWAY_TOKEN"] = "test"
os.environ["BOTHY_USER"] = "root"
import urllib.error  # noqa: E402
import urllib.request  # noqa: E402

spec = importlib.util.spec_from_file_location("mesh_settings", REPO / "services/mesh/mesh-settings-api.py")
api = importlib.util.module_from_spec(spec)
spec.loader.exec_module(api)
server = api.ThreadingHTTPServer(("127.0.0.1", 0), api.Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()


def call(path, body=None, token="test"):
    request = urllib.request.Request(f"http://127.0.0.1:{server.server_port}/api/{path}", headers={"X-Bothy-Gateway": token},
                                     data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as exc:
        return exc.code, json.load(exc)


with Scene() as s:
    api.FIRMWARE = s.updater
    api.bothy_radio_firmware.Problem = fw.Problem
    assert call("firmware", token="wrong")[0] == 403
    assert call("firmware")[1]["radio"]["installed"] == OLD
    assert call("firmware/update", {"version": NEW})[0] == 400, "an update needs the confirmation"
    assert call("firmware/update", {"version": NEW, "confirmed": True})[1]["code"] == "no_update"
    assert call("firmware/check", {})[1]["update"]
    gate = threading.Event()
    s.backup = s.updater.hooks.backup = lambda: gate.wait(10) and "x.yaml"
    code, started = call("firmware/update", {"version": NEW, "confirmed": True})
    assert code == 202 and started["job"]["state"] == "running", (code, started)
    assert call("firmware/update", {"version": NEW, "confirmed": True})[0] == 423
    for other in ("read-info", "restart-bridge", "apply-lora", "backup-config"):
        assert call(other, {})[0] == 423, other
    gate.set()
    s.wait()
    assert call("firmware")[1]["job"]["state"] == "done"
server.shutdown()
print("PASS the service asks for the confirmation and keeps other radio commands away during an update")

# The gateway passes on only what an update needs.
gateway = (REPO / "services/api-gateway/bothy-api-gateway.py").read_text(encoding="utf-8")
space = {"re": __import__("re"), "Any": object, "require_object": lambda value: value}
start = gateway.index("def mesh_firmware(")
exec(gateway[start:gateway.index("\ndef ", start + 5)], space)  # noqa: S102
assert space["mesh_firmware"]({"confirmed": True, "version": NEW, "x": 1}) == {"confirmed": True, "version": NEW}
assert space["mesh_firmware"]({"confirmed": True, "retry": True, "version": "x"}) == {"confirmed": True, "retry": True}
for bad in ({"version": NEW}, {"confirmed": "true", "version": NEW}, {"confirmed": True, "version": "../x"}, {"confirmed": True}):
    try:
        space["mesh_firmware"](bad)
    except ValueError:
        continue
    raise AssertionError(bad)
print("PASS the gateway lets through only a confirmed update to a version, or a retry")
