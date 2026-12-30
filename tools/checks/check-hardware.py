#!/usr/bin/env python3
"""Checks hardware detection and the battery drivers against stand-in /sys and /proc folders.

    python3 tools/checks/check-hardware.py
"""
import importlib.util
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "services/common"))
os.environ["BOTHY_CONF"] = os.devnull
os.environ.pop("BOTHY_POWER", None)
os.environ.pop("BOTHY_DISPLAY_SCALE", None)
import bothy_hardware as hw  # noqa: E402

spec = importlib.util.spec_from_file_location("monitor", REPO / "services/power/monitor.py")
monitor = importlib.util.module_from_spec(spec)
sys.modules["monitor"] = monitor  # dataclasses look their module up here
spec.loader.exec_module(monitor)


def write(root, files):
    for name, value in files.items():
        path = Path(root) / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(str(value) + "\n")


def stand_in(files):
    root = tempfile.TemporaryDirectory()
    write(root.name, files)
    os.environ["BOTHY_SYS_ROOT"] = os.environ["BOTHY_PROC_ROOT"] = os.environ["BOTHY_DEV_ROOT"] = root.name
    return root


LAPTOP = {
    "class/power_supply/BAT0/type": "Battery", "class/power_supply/BAT0/capacity": 62,
    "class/power_supply/BAT0/status": "Discharging", "class/power_supply/BAT0/voltage_now": 11400000,
    "class/power_supply/BAT0/power_now": 8000000, "class/power_supply/BAT0/energy_full": 50000000,
    "class/power_supply/BAT0/model_name": "Test pack",
    "class/power_supply/AC/type": "Mains", "class/power_supply/AC/online": 0,
}

# Screens: the deck's panel keeps the scale it always had; big screens aren't shrunk or enlarged.
for width, expected in ((1024, 0.8), (800, 0.62), (1280, 1.0), (1920, 1.0), (3840, 1.0), (320, 0.5)):
    assert hw.scale_for(width) == expected, (width, hw.scale_for(width))
with stand_in({"class/drm/card1-HDMI-A-1/status": "connected", "class/drm/card1-HDMI-A-1/modes": "1024x600\n800x480",
               "class/drm/card1-HDMI-A-2/status": "disconnected"}):
    assert hw.displays() == [("HDMI-A-1", 1024, 600)]
    assert hw.display_scale() == 0.8
    os.environ["BOTHY_DISPLAY_SCALE"] = "1.25"
    assert hw.display_scale() == 1.25
    os.environ["BOTHY_DISPLAY_SCALE"] = "nonsense"
    assert hw.display_scale() == 0.8
    os.environ.pop("BOTHY_DISPLAY_SCALE")
with stand_in({"class/drm/card1-DSI-1/status": "connected", "class/drm/card1-DSI-1/modes": "1920x1080i"}):
    assert hw.displays() == [("DSI-1", 1920, 1080)] and hw.display_scale() == 1.0
with stand_in({}):
    assert hw.displays() == [] and hw.display_scale() == 1.0
print("PASS screen scale from the screen, the setting and with no screen")

# Batteries: which ones count.
with stand_in({**LAPTOP,
               "class/power_supply/hidpp_battery_0/type": "Battery", "class/power_supply/hidpp_battery_0/scope": "Device",
               "class/power_supply/hidpp_battery_0/capacity": 90,
               "class/power_supply/BAT1/type": "Battery", "class/power_supply/BAT1/present": 0}):
    assert [Path(p).name for p in hw.battery_folders()] == ["BAT0"]
    assert hw.mains_online() is False
print("PASS a mouse battery or an empty battery bay is not the system battery")

# Linux battery: units, direction and runtime.
with stand_in(LAPTOP):
    data = monitor.linux_battery_snapshot()
    assert data["driver"] == "linux-battery" and data["operating_state"] == "on-battery" and not data["charger_present"]
    battery = data["battery"]
    assert battery["estimated_percent"] == 62 and battery["voltage_v"] == 11.4 and battery["net_power_w"] == 8
    assert battery["model"] == "Test pack" and battery["estimated_remaining_wh"] == 31 and battery["estimated_runtime_hours"] == 3.88
    assert "Test pack" in monitor.format_text(data) and "62.0%" in monitor.format_text(data)
    json.dumps(data)
with stand_in({**LAPTOP, "class/power_supply/BAT0/status": "Charging", "class/power_supply/BAT0/current_now": -2000000,
               "class/power_supply/AC/online": 1}):
    data = monitor.linux_battery_snapshot()
    assert data["operating_state"] == "charging" and data["charger_present"] and data["battery"]["estimated_runtime_hours"] is None
    assert data["battery"]["net_power_w"] < 0, "charging counts as negative, like the RP15"
with stand_in({**LAPTOP, "class/power_supply/BAT0/status": "Unknown", "class/power_supply/AC/online": 1}):
    assert monitor.linux_battery_snapshot()["charger_present"]
print("PASS Linux battery units, charging direction and runtime")

# Sparse drivers: only charge figures, or no voltage at all.
with stand_in({"class/power_supply/x/type": "Battery", "class/power_supply/x/charge_now": 1500000,
               "class/power_supply/x/charge_full": 3000000, "class/power_supply/x/voltage_min_design": 3700000}):
    battery = monitor.linux_battery_snapshot()["battery"]
    assert battery["estimated_percent"] == 50 and battery["voltage_v"] == 3.7 and battery["rated_energy_wh"] == 11.1
with stand_in({"class/power_supply/x/type": "Battery", "class/power_supply/x/capacity": 40}):
    data = monitor.linux_battery_snapshot()
    assert data["battery"]["voltage_v"] is None and "unknown" in monitor.format_text(data)
with stand_in({"class/power_supply/x/type": "Battery"}):
    assert not any(map(hw.read_battery, hw.battery_folders()))
    try:
        monitor.linux_battery_snapshot()
    except monitor.MonitorError:
        pass
    else:
        raise AssertionError("A battery with no charge level was reported")
print("PASS batteries that report little, or no charge level at all")

# Choosing the driver.
original = monitor.read_snapshot


def no_rp15(*_args, **_kwargs):
    raise monitor.MonitorError("no board")


monitor.read_snapshot = no_rp15
with stand_in(LAPTOP):
    assert monitor.choose_driver({}) == "linux-battery"
    os.environ["BOTHY_POWER"] = "none"
    assert monitor.choose_driver({}) == "none"
    os.environ["BOTHY_POWER"] = "mcuzone-rp15"
    assert monitor.choose_driver({}) == "mcuzone-rp15", "an explicit choice isn't second-guessed"
    os.environ["BOTHY_POWER"] = "typo"
    assert monitor.choose_driver({}) == "linux-battery", "an unknown value counts as auto"
    os.environ.pop("BOTHY_POWER")
with stand_in({}):
    assert monitor.choose_driver({}) == "none"
    try:
        monitor.snapshot("none", {})
    except monitor.MonitorError as exc:
        assert "No battery" in str(exc)
    else:
        raise AssertionError("none must report no battery")
monitor.read_snapshot = lambda *_args, **_kwargs: {"ok": True}
with stand_in({**LAPTOP, "device-tree/model": "Raspberry Pi 5\x00"}):
    assert monitor.choose_driver({}) == "mcuzone-rp15", "the RP15 goes first when it answers"
    assert monitor.snapshot("mcuzone-rp15", {})["driver"] == "mcuzone-rp15"
asked = []
monitor.read_snapshot = lambda *_args, **_kwargs: asked.append(1) or {"ok": True}
with stand_in(LAPTOP):  # a PC: no device tree, so its I2C buses (graphics, memory) are never read
    assert monitor.choose_driver({}) == "linux-battery" and not asked, asked
with stand_in({}):
    assert monitor.choose_driver({}) == "none" and not asked, asked
monitor.read_snapshot = original
print("PASS driver choice: auto, explicit, unknown value, nothing found, and a PC never asked for the RP15")

# Other devices.
with stand_in({"serial/by-id/usb-radio": "", "ttyACM0": "", "i2c-1": "",
               "bus/input/devices": 'I: Bus=0003\nN: Name="Pad"\nH: Handlers=mouse0 event3\n\n'
                                    'N: Name="Keys"\nH: Handlers=sysrq kbd event0\n\nN: Name="Stick"\nH: Handlers=event5 js0\n',
               "meminfo": "MemTotal:        2097152 kB\n", "device-tree/model": "Raspberry Pi 5\x00"}):
    assert [Path(p).name for p in hw.serial_radios()] == ["usb-radio"]
    assert hw.input_devices() == ["Pad", "Stick"]
    assert hw.board() == ("Raspberry Pi 5", 2048)
    assert [Path(p).name for p in hw.i2c_buses()] == ["i2c-1"]
with stand_in({"ttyUSB0": "", "ttyACM0": ""}):
    assert [Path(p).name for p in hw.serial_radios()] == ["ttyACM0", "ttyUSB0"]
# A PC names itself in its firmware's DMI fields; Lenovo keeps the model people know in product_version.
with stand_in({"class/dmi/id/sys_vendor": "LENOVO", "class/dmi/id/product_name": "20L5CTO1WW",
               "class/dmi/id/product_version": "ThinkPad T480", "meminfo": "MemTotal:        8388608 kB\n"}):
    assert not hw.has_device_tree()
    assert hw.board() == ("LENOVO ThinkPad T480", 8192), hw.board()
with stand_in({"class/dmi/id/sys_vendor": "To Be Filled By O.E.M.", "class/dmi/id/product_name": "B550M Pro4"}):
    assert hw.board()[0] == "B550M Pro4", hw.board()
with stand_in({"class/dmi/id/sys_vendor": "Default string", "class/dmi/id/product_name": "Default string"}):
    assert hw.board()[0] == "unknown board", hw.board()
with stand_in({"device-tree/compatible": "brcm,bcm2712"}):  # a board whose tree has no model: never a PC's name
    assert hw.has_device_tree() and hw.board()[0] == "unknown board"
print("PASS radios, input devices and board (a Pi, PCs from DMI)")

# ---- Mesh radio -----------------------------------------------------------------------------
import threading  # noqa: E402
import time  # noqa: E402
import types  # noqa: E402

cases = {
    "auto": ("auto", "", "", 0), "": ("auto", "", "", 0), "demo": ("demo", "", "", 0), "none": ("none", "", "", 0),
    "serial": ("serial", "", "", 0), "serial:/dev/ttyACM0": ("serial", "/dev/ttyACM0", "", 0),
    "tcp:192.168.1.50": ("tcp", "", "192.168.1.50", 4403), "tcp:radio.local:4404": ("tcp", "", "radio.local", 4404),
    "TCP:meshtastic.local": ("tcp", "", "meshtastic.local", 4403), "tcp:[fe80::1]:4403": ("tcp", "", "fe80::1", 4403),
    "ble": ("ble", "", "", 0), "ble:aa:bb:cc:dd:ee:0f": ("ble", "", "", 0), "BLE:Meshtastic_1a2b": ("ble", "", "", 0),
}
for value, (kind, path, host, port) in cases.items():
    got = hw.mesh_setting(value)
    assert (got["kind"], got["path"], got["host"], got["port"]) == (kind, path, host, port) and not got["problem"], (value, got)
for bad in ("tcp:", "tcp:a b", "tcp:host:99999", "tcp:fe80::1", "serial:ttyACM0", "serial:/dev/../etc/passwd", "bluetooth", "tcp:-x"):
    got = hw.mesh_setting(bad)
    assert got["kind"] == "auto" and got["problem"], (bad, got)
assert hw.mesh_setting("ble:aa:bb:cc:dd:ee:0f")["address"] == "AA:BB:CC:DD:EE:0F"
assert hw.mesh_setting("ble:Meshtastic_1a2b")["address"] == "Meshtastic_1a2b" and hw.mesh_setting("ble")["address"] == ""
for bad in ("ble:a;b", "ble:" + "x" * 41, "ble:-radio", "ble:aa:bb:cc:dd:ee"):
    got = hw.mesh_setting(bad)
    assert got["kind"] == "auto" and got["problem"], (bad, got)
with tempfile.TemporaryDirectory() as fake_sys:
    os.environ["BOTHY_SYS_ROOT"] = fake_sys
    assert hw.bluetooth_adapters() == []
    os.makedirs(os.path.join(fake_sys, "class/bluetooth/hci0"))
    assert hw.bluetooth_adapters() == ["hci0"]
    os.environ.pop("BOTHY_SYS_ROOT")
print("PASS BOTHY_MESH values (USB, network, Bluetooth), and typos fall back to auto with a reason")


class StandInRadio:
    """Records how the bridge opens the radio, like meshtastic.tcp_interface.TCPInterface."""
    opened = []

    sent = []

    def __init__(self, address=None, **kwargs):
        StandInRadio.opened.append(kwargs if address is None else {"ble": address})
        self.nodes = {"!a1b2c3d4": {"user": {"longName": "Hill hut", "shortName": "HUT"}}}
        self.client = object()  # BLEInterface sets this to None when the connection drops

    def sendText(self, text, **kwargs):
        StandInRadio.sent.append(text)

    def close(self):
        pass


def bridge(mesh):
    os.environ["BOTHY_MESH"] = mesh
    os.environ["MESH_MODE"] = "serial"
    os.environ["BOTHY_MESH_MESSAGES_FILE"] = os.path.join(tempfile.mkdtemp(), "messages.db")
    sys.modules["pubsub"] = types.SimpleNamespace(pub=types.SimpleNamespace(subscribe=lambda *a, **k: None))
    package = types.ModuleType("meshtastic")
    package.tcp_interface = types.SimpleNamespace(TCPInterface=StandInRadio)
    package.ble_interface = types.SimpleNamespace(BLEInterface=StandInRadio)
    sys.modules["meshtastic"] = package
    sys.modules["meshtastic.tcp_interface"] = package.tcp_interface
    sys.modules["meshtastic.ble_interface"] = package.ble_interface
    spec = importlib.util.spec_from_file_location("bridge_" + str(len(StandInRadio.opened)) + mesh.replace(":", "_").replace(".", "_"),
                                                  REPO / "services/mesh/meshtastic_demo_server.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


tcp = bridge("tcp:192.168.1.50:4404")
tcp.start()
for _ in range(250):  # the bridge's thread marks it connected, then adds its message: wait for both
    if tcp.STATE["connected"] and any("Network connection" in m["text"] for m in tcp.MESSAGES):
        break
    time.sleep(0.02)
assert StandInRadio.opened == [{"hostname": "192.168.1.50", "portNumber": 4404}], StandInRadio.opened
status = tcp.status()
assert status["connected"] and status["mode"] == "tcp" and status["serial"] == "192.168.1.50:4404", status
assert tcp.serial_health()["network"] and any("Network connection" in m["text"] for m in tcp.MESSAGES)
assert tcp.queue_text("hello")["ok"] and tcp.MESSAGES[-1]["from"] == "you"
for _ in range(250):  # a network radio really sends (it once only pretended to, like the demo)
    if StandInRadio.sent and tcp.MESSAGES[-1]["delivery"] == "sent":
        break
    time.sleep(0.02)
assert StandInRadio.sent == ["hello"] and tcp.MESSAGES[-1]["delivery"] == "sent", (StandInRadio.sent, tcp.MESSAGES[-1])
tcp.STOP_EVENT.set()
print("PASS the bridge opens a network radio at the right host and port, reports it connected and sends through it")

# BOTHY_MESH_MAP_V1: radios that share their position, on the map; where they are only through the gateway.
now = time.time()
hill = {"user": {"longName": "Hill hut", "shortName": "HUT"}, "lastHeard": now - 120, "snr": 6.25, "hopsAway": 0,
        "deviceMetrics": {"batteryLevel": 101},
        "position": {"latitude": 46.5012345, "longitude": 7.7134567, "altitude": 1820, "time": now - 600, "precisionBits": 13}}
spot = tcp.node_position("!a1b2c3d4", hill, me="!0000beef")
assert spot["lat"] == 46.5012345 and spot["lon"] == 7.7134567 and spot["alt"] == 1820 and not spot["self"], spot
assert 2900 < spot["accuracy"] < 2930 and 110 < spot["heard"] < 130 and 590 < spot["positionAge"] < 610, spot
assert spot["battery"] == 101 and spot["hops"] == 0 and spot["snr"] == 6.25 and spot["shortName"] == "HUT", spot
assert tcp.node_position("!x", {"position": {"latitudeI": 465000000, "longitudeI": 77000000}})["lat"] == 46.5
for nowhere in ({}, {"position": {}}, {"position": {"latitude": 0, "longitude": 0}},
                {"position": {"latitude": 91, "longitude": 7}}, {"position": {"latitude": "x", "longitude": 7}}, None):
    assert tcp.node_position("!x", nowhere) is None, nowhere
assert tcp.node_position("!x", {"position": {"latitude": 1, "longitude": 2, "precisionBits": 32}})["accuracy"] is None


class MapRadio:
    myInfo = types.SimpleNamespace(my_node_num=0xbeef)
    nodes = {"!a1b2c3d4": hill, "!0000beef": {"user": {"shortName": "ME"}, "position": {"latitude": 46.49, "longitude": 7.71}},
             "!c9d0e1f2": {"user": {"longName": "No GPS", "shortName": "NOGP"}}}


tcp.INTERFACE = MapRadio()
tcp.update_nodes()
tcp.INTERFACE = None
assert set(tcp.POSITIONS) == {"!a1b2c3d4", "!0000beef"} and tcp.POSITIONS["!0000beef"]["self"], tcp.POSITIONS
assert tcp.NODES["!a1b2c3d4"]["hasPosition"] and not tcp.NODES["!c9d0e1f2"]["hasPosition"]
assert not any(key in card for card in tcp.NODES.values() for key in ("lat", "lon", "position")), tcp.NODES
import http.client, http.server, re, threading  # noqa: E402,E401
tcp.GATEWAY_MARKER = "gateway-test-token"
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), tcp.Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()


def ask(path, headers=None):
    connection = http.client.HTTPConnection("127.0.0.1", server.server_address[1], timeout=5)
    connection.request("GET", path, headers=headers or {})
    answer = connection.getresponse()
    return answer.status, json.loads(answer.read())


assert ask("/api/positions")[0] == 403  # nginx passes GET /api/mesh/ on, but never with the gateway's token
assert ask("/api/positions", {"X-Bothy-Gateway": "wrong"})[0] == 403
status_code, body = ask("/api/positions", {"X-Bothy-Gateway": "gateway-test-token"})
assert status_code == 200 and body["enabled"] and {n["id"] for n in body["nodes"]} == {"!a1b2c3d4", "!0000beef"}, body
public = json.dumps(ask("/api/nodes")[1])
assert "46.50" not in public and "7.713" not in public and '"hasPosition": true' in public, public
server.shutdown()
gateway_text = (REPO / "services/api-gateway/bothy-api-gateway.py").read_text(encoding="utf-8")
assert '"/api/mesh/positions": Route("GET", "http://127.0.0.1:8093/api/positions", empty_body, "mesh_bridge"' in gateway_text
viewer = (REPO / "web/maps/viewer.html").read_text(encoding="utf-8")
assert re.search(r'maps-position-v1\.js[^>]*></script>\s*<script src="/maps/assets/maps-mesh-v1\.js', viewer)
assert "window.BothyMapMesh.attach(map)" in (REPO / "web/maps/assets/maps-viewer-v2.js").read_text(encoding="utf-8")
assert "web/maps/assets/maps-mesh-v1.js\t" in (REPO / "install/files.tsv").read_text(encoding="utf-8")
print("PASS Mesh map: radios' positions are read (precision, age, own radio), only the gateway gets them, the public "
      "node list only says a radio has one, and the map loads the layer")

# BOTHY_MESH_BADGE_V1: the times of the text messages from other radios, for the new message count in the top bar.
with tcp.LOCK:
    tcp.MESSAGES.clear()
tcp.add_message("in", "Hello from the hut", "!a1b2c3d4")
tcp.add_message("system", "TELEMETRY_APP", "!a1b2c3d4", app="TELEMETRY_APP", system=True)
tcp.add_message("out", "On my way", "you", to="!a1b2c3d4")
tcp.add_message("in", "Weather turns at four", "!b5c6d7e8")
texts = tcp.inbox()["texts"]
assert len(texts) == 2 and texts == [m["ts"] for m in tcp.MESSAGES if m["direction"] == "in"], tcp.MESSAGES
demo = bridge("demo")
demo.start()
assert demo.MESSAGES and not demo.inbox()["texts"], "the demo's messages must never count as new"
demo.STOP_EVENT.set()
status_api = (REPO / "services/status-api/bothy-status-api.py").read_text(encoding="utf-8")
assert '"mesh": mesh_status(force=force),' in status_api and "127.0.0.1:8093/api/inbox" in status_api
assert "round(" not in status_api.split("def _mesh_uncached", 1)[1].split("def mesh_status", 1)[0],     "the times must pass through exactly, or the newest message never counts as read"
runtime = (REPO / "web/assets/bothy-core/classic-runtime-v2.js").read_text(encoding="utf-8")
mesh_page = (REPO / "web/mesh/assets/mesh-reliability-v5a.js").read_text(encoding="utf-8")
assert "const MESH_SEEN='bothy.mesh.seen.v1'" in runtime and "meshBadge();" in runtime
assert "localStorage.setItem('bothy.mesh.seen.v1'" in mesh_page and "renderMessages();markSeen();" in mesh_page
assert ".cf-mesh-badge" in (REPO / "web/assets/cabin/cabin.css").read_text(encoding="utf-8")
# BOTHY_MESH_SEND_V1: "Send over Mesh" in Tools and Maps hands the text to the Mesh page's send box (never sends).
tools_sec = (REPO / "web/tools/assets/field-tools-security-v1.js").read_text(encoding="utf-8")
tools_suite = (REPO / "web/tools/assets/field-tools-suite-v3.js").read_text(encoding="utf-8")
maps_field = (REPO / "web/maps/assets/maps-field-v1.js").read_text(encoding="utf-8")
assert "window.BothyMeshSend={limit:220," in runtime and "sessionStorage.setItem('bothy.mesh.draft.v1'" in runtime
assert "takeDraft();refreshAll()" in mesh_page and "sessionStorage.removeItem('bothy.mesh.draft.v1')" in mesh_page
assert "sendMessage" not in mesh_page.split("function takeDraft", 1)[1].split("\n  // BOTHY_MESH_BADGE_V1", 1)[0]
assert "fts-tx-mesh" in tools_sec and "send.open(line)" in tools_sec and "bothy.tools.decrypt.v1" in tools_sec
assert "bothy.tools.decrypt.v1" in mesh_page and "ft3-coord-mesh" in tools_suite and "sendWaypoint(item)" in maps_field
print("PASS Mesh send: Tools and Maps hand their text to the Mesh send box, which only fills it in; encrypted "
      "messages open in Tools")
print("PASS Mesh badge: only text messages from other radios count (not the demo's, system packets or your own), "
      "the status passes their times on, the top bar counts them and the Mesh page marks them read")

# BOTHY_MESH_SHARE_V1: the Bothy's own position over Mesh. Off by default; only ever a fresh fix, rounded as chosen.
import socket  # noqa: E402
share = sys.modules["bothy_mesh_share"]
assert tcp.SHARING.conf["enabled"] is False and share.DEFAULTS["enabled"] is False
choice = {"enabled": True, "channel": 1, "precision": 16, "minutes": 15}
assert share.clean(choice) == choice
for wrong in ({}, [], {**choice, "enabled": "yes"}, {**choice, "channel": 8}, {**choice, "channel": True},
              {**choice, "precision": 0}, {**choice, "minutes": 1}):
    try:
        share.clean(wrong)
    except ValueError:
        continue
    raise AssertionError(wrong)
for degrees in (46.5012345, -33.8567891, 7.7134567, -122.4194155):
    assert share.rounded(degrees, 32) == round(degrees * 1e7)
    for bits, half in ((16, 1 << 15), (14, 1 << 17)):  # within half a square, and rounding again changes nothing
        near = share.rounded(degrees, bits)
        assert abs(near - degrees * 1e7) <= half and share.rounded(near / 1e7, bits) == near, (degrees, bits)
tpv = {"class": "TPV", "mode": 3, "lat": 46.5012345, "lon": 7.7134567, "altMSL": 1820.4, "time": "2026-12-11T10:00:00.000Z"}
assert share.read_fix(tpv) == {"lat": 46.5012345, "lon": 7.7134567, "alt": 1820.4, "time": 1796983200}, share.read_fix(tpv)
for no_fix in ({**tpv, "mode": 1}, {**tpv, "lat": None}, {**tpv, "lat": 91}, {**tpv, "lat": 0, "lon": 0}, {"class": "SKY"}, [], None):
    assert share.read_fix(no_fix) is None, no_fix
gpsd = socket.create_server(("127.0.0.1", 0))


def stand_in_gpsd(*reports):
    def answer():
        with gpsd.accept()[0] as peer:
            peer.recv(200)
            for report in reports:
                peer.sendall(json.dumps(report).encode() + b"\n")
            time.sleep(0.6)
    threading.Thread(target=answer, daemon=True).start()


real_gpsd, share.GPSD = share.GPSD, gpsd.getsockname()
stand_in_gpsd({"class": "VERSION"}, {"class": "TPV", "mode": 1}, tpv)
assert share.gps_fix(3)["lat"] == 46.5012345
stand_in_gpsd({"class": "TPV", "mode": 1})
assert share.gps_fix(0.4) is None
share.GPSD = real_gpsd


def radio_channel(index, role, name, key, precision=None):
    settings = types.SimpleNamespace(name=name, psk=key, module_settings=types.SimpleNamespace(position_precision=precision),
                                     HasField=lambda field: precision is not None)
    return types.SimpleNamespace(index=index, role=role, settings=settings)


class SharingRadio:
    sent = []
    localNode = types.SimpleNamespace(channels=[radio_channel(0, 1, "", b"\x01", 13), radio_channel(1, 2, "Family", b"k" * 32, 32),
                                                radio_channel(2, 2, "Quiet", b"k" * 32, 0), radio_channel(3, 0, "", b"")])

    def sendData(self, packet, destination, **options):
        self.sent.append((packet, destination, options))


listed = share.channels(SharingRadio())
assert [(c["index"], c["public"], c["precision"]) for c in listed] == [(0, True, 13), (1, False, 32), (2, False, 0)], listed
assert "kkk" not in repr(listed), "a channel's key must never leave the service"
assert [c["precision"] for c in share.channels(types.SimpleNamespace(localNode=types.SimpleNamespace(
    channels=[radio_channel(0, 1, "", b"\x01"), radio_channel(1, 2, "x", b"k" * 32)])))] == [32, 0]
protobuf = types.ModuleType("meshtastic.protobuf")
protobuf.mesh_pb2 = types.SimpleNamespace(Position=types.SimpleNamespace)
protobuf.portnums_pb2 = types.SimpleNamespace(PortNum=types.SimpleNamespace(POSITION_APP=3))
sys.modules["meshtastic.protobuf"] = protobuf
gps_mode, gps_answer = ["on"], [share.read_fix(tpv)]
real_setting, real_fix = share.bothy_gps.setting, share.gps_fix
share.bothy_gps = types.SimpleNamespace(setting=lambda: {"mode": gps_mode[0]})  # (this module's name only)
share.gps_fix = lambda: gps_answer[0]
with tempfile.TemporaryDirectory() as folder:
    file = os.path.join(folder, "mesh", "position-sharing.json")
    mine, online = SharingRadio(), [True]
    own = share.Sharing(lambda: (mine, online[0]), True, file)
    own.tick()
    assert not mine.sent and own.status()["state"] == "off"  # off until it's switched on
    own.set(choice)
    own.tick()
    packet, destination, options = mine.sent[0]
    assert destination == "^all" and options["portNum"] == 3 and options["channelIndex"] == 1 and not options["wantAck"], options
    assert packet.latitude_i == share.rounded(46.5012345, 16) != 465012345 and packet.precision_bits == 16 and packet.time == 1796983200
    assert not hasattr(packet, "altitude"), "a rounded position must not carry the exact height"
    assert own.status()["state"] == "sharing" and own.status()["lastSent"], own.status()
    saved = Path(file).read_text()
    assert oct(os.stat(file).st_mode)[-3:] == "600" and set(json.loads(saved)) == {*choice, "lastSent"}, saved  # never a position
    own.tick()
    assert len(mine.sent) == 1, "sent again before it was due"
    again = share.Sharing(lambda: (mine, True), True, file)  # the service restarts: still on, and not due yet
    again.tick()
    assert again.conf == choice and len(mine.sent) == 1 and again.status()["state"] == "sharing"
    own.sent_at -= 901
    own.set({**choice, "precision": 32})
    own.tick()
    assert mine.sent[1][0].latitude_i == 465012345 and mine.sent[1][0].altitude == 1820 and len(mine.sent) == 2
    for value, expected in (({"fix": None}, "no-fix"), ({"gps": "off"}, "gps-off"), ({"channel": 2}, "channel-closed"),
                            ({"channel": 3}, "no-channel"), ({"online": False}, "disconnected")):
        own.set({**choice, "precision": 32, "channel": value.get("channel", 1)})
        own.sent_at -= 4000
        own.next_try, gps_answer[0] = 0.0, None if "fix" in value else share.read_fix(tpv)
        gps_mode[0], online[0] = value.get("gps", "on"), value.get("online", True)
        own.tick()
        assert own.status()["state"] == expected and len(mine.sent) == 2, (value, own.status())
    gps_answer[0], gps_mode[0], online[0] = share.read_fix(tpv), "on", True
    own.set({**choice, "precision": 32})
    own.sent_at -= 4000
    own.next_try = 0.0

    def switched_off_meanwhile():
        own.set({**choice, "enabled": False})
        return share.read_fix(tpv)

    share.gps_fix = switched_off_meanwhile
    own.tick()
    assert len(mine.sent) == 2 and own.status()["state"] == "off", "sent although it was switched off in the meantime"
    share.gps_fix = lambda: gps_answer[0]
    own.set(choice)
    own.path = os.path.join(file, "not-a-folder", "x.json")
    try:
        own.set({**choice, "enabled": False})
    except OSError:
        pass
    assert not own.conf["enabled"], "switching off must work even when it can't be saved"
share.gps_fix = real_fix
import bothy_gps as _gps  # noqa: E402
share.bothy_gps = _gps
assert _gps.setting is real_setting
del sys.modules["meshtastic.protobuf"]
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), tcp.Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
assert ask("/api/position-sharing")[0] == 403
status_code, body = ask("/api/position-sharing", {"X-Bothy-Gateway": "gateway-test-token"})
assert status_code == 200 and body["enabled"] is False and "lat" not in body, body
connection = http.client.HTTPConnection("127.0.0.1", server.server_address[1], timeout=5)
connection.request("POST", "/api/position-sharing", json.dumps(choice))
assert connection.getresponse().status == 403 and not tcp.SHARING.conf["enabled"], "only the gateway may switch it on"
server.shutdown()
assert '"/api/mesh/position-sharing": Route("GET", "http://127.0.0.1:8093/api/position-sharing", empty_body, "mesh_bridge"' in gateway_text
assert 'Route("POST", "http://127.0.0.1:8093/api/position-sharing", mesh_share, "mesh_bridge"' in gateway_text
assert "StateDirectory=bothy-mesh\n" in (REPO / "services/mesh/systemd/bothy-meshtastic-demo.service").read_text(encoding="utf-8")
settings_page = (REPO / "web/settings/index.html").read_text(encoding="utf-8")
assert 'id="meshShareCard"' in settings_page and "settings-mesh-position-v1.js?v=" in settings_page
installed = (REPO / "install/files.tsv").read_text(encoding="utf-8")
assert "services/mesh/bothy_mesh_share.py\t" in installed and "web/settings/assets/settings-mesh-position-v1.js\t" in installed
print("PASS Mesh position: off by default, only the gateway switches it on; sends a fresh fix, rounded as chosen, when "
      "it's due, and nothing once it's off, without a fix or on a channel that takes no positions")

# BOTHY_MESH_LOOK_V1: the Mesh page in the chosen design, with the signal and battery of every radio.
radio = {"user": {"longName": "Hut", "shortName": "HUT"}, "snr": 0.0, "hopsAway": 0, "deviceMetrics": {"batteryLevel": 76}}
card = tcp.node_card("!a1", radio, "!b2")
assert (card["snr"], card["hops"], card["battery"], card["self"]) == (0.0, 0, 76, False), card  # 0 dB and 0 hops are values
assert tcp.node_card("!a1", radio, "!a1")["self"] and not tcp.node_card("", radio, "")["self"]
assert tcp.node_card("!a1", {"deviceMetrics": {"batteryLevel": 101}})["battery"] == 101  # on external power
for nothing in ({}, None, {"deviceMetrics": {"batteryLevel": 0}, "hopsAway": True, "snr": None}, {"deviceMetrics": []}):
    card = tcp.node_card("!a1", nothing)
    assert (card["snr"], card["hops"], card["battery"], card["self"]) == ("--", None, None, False), (nothing, card)
look_css = (REPO / "web/mesh/assets/mesh-look-v1.css").read_text(encoding="utf-8")
for design in ("signal", "ranger", "rugged", "hearth"):
    assert f'[data-cab-theme][data-bothy-design="{design}"] {{' in look_css, design
assert look_css.count("{") == look_css.count("}")
classic = look_css.split("/* Classic: signal bars and a battery", 1)[1]  # its own block, after the ones above
assert '[data-bothy-design="classic"]' in classic and '[data-kind="signal"]' in classic and '[data-kind="battery"]' in classic
mesh_page = (REPO / "web/mesh/index.html").read_text(encoding="utf-8")
assert mesh_page.index("design-styles-v1.js?v=") < mesh_page.index("mesh-look-v1.css?v="), "the designs' palettes come first"
assert "web/mesh/assets/mesh-look-v1.css\t" in installed
mesh_script = (REPO / "web/mesh/assets/mesh-reliability-v5a.js").read_text(encoding="utf-8")
for part in ("mesh-node-code", "mesh-meters", "mesh-from-code", "mesh-bubble-signal", "mesh-sub-figures"):
    assert part in mesh_script and "." + part in look_css, part
icons = (REPO / "web/assets/case-ui/bothy-icons.js").read_text(encoding="utf-8")
assert "/^(connected|verbunden)/i.test(txt('#statusConnection'))" in icons, "the status chip must know German, too"
# What radios send by themselves (no text) is a system packet, whatever its kind: hidden, and never counted as new.
for kind in ("NODEINFO_APP", "TELEMETRY_APP", "POSITION_APP", "TRACEROUTE_APP"):
    assert tcp.packet_payload({"decoded": {"portnum": kind}}) == (kind, kind, True), kind
assert tcp.packet_payload({"decoded": {"portnum": "TEXT_MESSAGE_APP", "text": "NODEINFO_APP?"}}) == ("NODEINFO_APP?", "TEXT_MESSAGE_APP", False)
# BOTHY_MESH_HELP_V1: the guide link opens a section that Knowledge has; with Knowledge switched off it goes too.
structure = (REPO / "web/knowledge/assets/knowledge-structure-v1.js").read_text(encoding="utf-8")
structure = json.JSONDecoder().raw_decode(structure[structure.index("{"):])[0]
category, section = re.search(r'data-page="knowledge" id="meshHelpLink" href="/knowledge/#/section/([a-z-]+)/([a-z-]+)"', mesh_page).groups()
assert section in [s["id"] for c in structure["categories"] if c["id"] == category for s in c["sections"]], (category, section)
print("PASS Mesh look: every radio's signal, hops and battery reach the page, and four designs draw them")

ble = bridge("ble:AA:BB:CC:DD:EE:0F")
ble.start()
for _ in range(250):
    if ble.STATE["connected"] and any("Bluetooth connection" in m["text"] for m in ble.MESSAGES):
        break
    time.sleep(0.02)
assert StandInRadio.opened[-1] == {"ble": "AA:BB:CC:DD:EE:0F"}, StandInRadio.opened
status = ble.status()
assert status["connected"] and status["mode"] == "ble" and status["serial"] == "Bluetooth AA:BB:CC:DD:EE:0F", status
assert ble.serial_health()["bluetooth"] and any("Bluetooth connection" in m["text"] for m in ble.MESSAGES)
assert ble.queue_text("over bluetooth")["ok"]
for _ in range(250):
    if "over bluetooth" in StandInRadio.sent:
        break
    time.sleep(0.02)
assert "over bluetooth" in StandInRadio.sent
ble.STOP_EVENT.set()
print("PASS the bridge opens a Bluetooth radio by its address, reports it connected and sends through it")

none = bridge("none")
none.start()
assert not none.STATE["connected"] and "BOTHY_MESH=none" in none.STATE["error"] and len(StandInRadio.opened) == 2
assert none.MESSAGES == [] or all(m["from"] != "Field Pack" for m in none.MESSAGES), "none must not start the demo"
none.STOP_EVENT.set()
typo = bridge("bluetooth")
assert typo.MODE == "serial" and typo.MESH["problem"]
typo.STOP_EVENT.set()
print("PASS none starts no radio and no demo; a typo keeps the USB behaviour")

os.environ["BOTHY_MESH"] = "tcp:radio.local"
spec = importlib.util.spec_from_file_location("mesh_settings", REPO / "services/mesh/mesh-settings-api.py")
settings = importlib.util.module_from_spec(spec)
spec.loader.exec_module(settings)
assert settings.meshtastic_base_args() == ["--host", "radio.local:4403"], settings.meshtastic_base_args()
os.environ["BOTHY_MESH"] = "serial:/dev/ttyUSB3"
assert settings.meshtastic_base_args() == ["--port", "/dev/ttyUSB3"]
os.environ["BOTHY_MESH"] = "ble:AA:BB:CC:DD:EE:0F"
assert settings.meshtastic_base_args() == ["--ble", "AA:BB:CC:DD:EE:0F"], settings.meshtastic_base_args()
os.environ["BOTHY_MESH"] = "ble"
assert settings.meshtastic_base_args() == ["--ble", "any"]
os.environ.pop("BOTHY_MESH")
print("PASS radio settings reach a network radio with --host, a Bluetooth one with --ble and a chosen port with --port")

# Apps that can be switched off (bothy apps, BOTHY_APPS_OFF).
import tempfile  # noqa: E402
sys.path.insert(0, str(REPO / "services/common"))
import bothy_apps  # noqa: E402
assert bothy_apps.parse("translate, ask  gaming") == (["ask", "translate", "gaming"], [])
assert bothy_apps.parse("ask chess") == (["ask"], ["chess"])
assert bothy_apps.parse("") == ([], [])
with tempfile.TemporaryDirectory() as tmp:
    conf = os.path.join(tmp, "bothy.conf")
    with open(conf, "w") as fh:
        fh.write("BOTHY_CONTENT=/data\nBOTHY_MESH=auto")  # an older file without the setting or a final newline
    bothy_apps.save(["translate", "ask"], conf)
    text = open(conf).read()
    assert text.startswith("BOTHY_CONTENT=/data\nBOTHY_MESH=auto\n") and text.endswith("BOTHY_APPS_OFF=ask translate\n"), text
    bothy_apps.save([], conf)
    assert open(conf).read().count("BOTHY_APPS_OFF=") == 1 and "BOTHY_APPS_OFF=\n" in open(conf).read()
    assert bothy_apps.off(conf) == []
    data = os.path.join(tmp, "apps.js")
    bothy_apps.write_page_data(["gaming"], data)
    assert 'window.BOTHY_APPS_OFF = ["gaming"];' in open(data).read()
    # unboot removes only the start-at-boot links, never the (linked) unit file itself.
    units = os.path.join(tmp, "etc/systemd/system")
    os.makedirs(os.path.join(units, "multi-user.target.wants"))
    target = os.path.join(tmp, "bothy-gaming.service")
    open(target, "w").close()
    os.symlink(target, os.path.join(units, "bothy-gaming.service"))
    os.symlink(os.path.join(units, "bothy-gaming.service"), os.path.join(units, "multi-user.target.wants/bothy-gaming.service"))
    assert bothy_apps.unboot("bothy-gaming.service", tmp) == 1
    assert os.path.islink(os.path.join(units, "bothy-gaming.service"))
    assert not os.path.lexists(os.path.join(units, "multi-user.target.wants/bothy-gaming.service"))
print("PASS apps: the setting is read and saved in place, pages get the list, unboot keeps unit files")
import re as _re  # noqa: E402
page_ids = _re.findall(r"^    (\w+): \['", (REPO / "web/assets/bothy-core/apps-off-v1.js").read_text(), flags=_re.M)
assert page_ids == list(bothy_apps.APPS), ("apps-off-v1.js and bothy_apps.APPS list different apps", page_ids)
print("PASS apps: the pages and bothy apps know the same apps")

# Device profiles (profiles/, bothy profile, install.sh --profile).
import bothy_profiles  # noqa: E402
import bothy_gps  # noqa: E402
names = [n for n, _ in bothy_profiles.available(str(REPO))]
assert {"bothy-deck", "pi-hdmi"} <= set(names), names
for n in names:
    p = bothy_profiles.read(str(REPO), n)
    assert p["about"], f"{n}.conf needs a first comment line saying what it is for"
for bad in ("../etc", "Deck", ""):
    try:
        bothy_profiles.read(str(REPO), bad)
    except bothy_profiles.ProfileError:
        pass
    else:
        raise AssertionError(f"profile name {bad!r} should be refused")
with tempfile.TemporaryDirectory() as tmp:
    os.makedirs(os.path.join(tmp, "etc/bothy"))
    os.makedirs(os.path.join(tmp, "boot/firmware/overlays"))
    with open(os.path.join(tmp, "etc/bothy/bothy.conf"), "w") as fh:
        fh.write("BOTHY_CONTENT=/data\nBOTHY_POWER=auto\nBOTHY_APPS_OFF=ask translate\n")
    with open(os.path.join(tmp, "boot/firmware/config.txt"), "w") as fh:
        fh.write("[all]\ndtparam=audio=on\n")
    os.makedirs(os.path.join(tmp, "proc/device-tree"))
    with open(os.path.join(tmp, "proc/device-tree/model"), "w") as fh:
        fh.write("Raspberry Pi 5 Model B Rev 1.1\0")
    # A release without the bundled overlay file: the overlay line is skipped, not written.
    bare = os.path.join(tmp, "bare-release")
    shutil.copytree(os.path.join(REPO, "profiles"), os.path.join(bare, "profiles"))
    report = bothy_profiles.apply(bare, "bothy-deck", tmp)
    conf = open(os.path.join(tmp, "etc/bothy/bothy.conf")).read()
    assert "BOTHY_POWER=mcuzone-rp15\n" in conf and "BOTHY_DISPLAY_SCALE=auto\n" in conf and "BOTHY_APPS_OFF=\n" in conf, conf
    assert conf.startswith("BOTHY_CONTENT=/data\n") and conf.count("BOTHY_POWER=") == 1
    assert "BOTHY_GPS=on\n" in conf, conf  # the deck's GPS receiver is on after a fresh install
    boot = open(os.path.join(tmp, "boot/firmware/config.txt")).read()
    assert "dtparam=i2c_arm=on" in boot and "dtoverlay=iqs550" not in boot, boot  # no overlay file: not added
    assert bothy_gps.block(boot) == ["dtoverlay=uart0-pi5"] and "dtoverlay=uart0-pi5" in report["boot_added"], boot
    assert 'DEVICES="/dev/ttyAMA0"' in open(os.path.join(tmp, "etc/default/gpsd")).read()
    assert report["reboot"] and report["boot_skipped"] and len(report["backups"]) == 3 and not report["overlays_added"]
    # The real release brings iqs550.dtbo: it's copied in, then the overlay line is added.
    again = bothy_profiles.apply(str(REPO), "bothy-deck", tmp)
    dtbo = os.path.join(tmp, "boot/firmware/overlays/iqs550.dtbo")
    assert again["overlays_added"] == [dtbo] and open(dtbo, "rb").read() == open(
        os.path.join(REPO, "install/hardware/iqs550.dtbo"), "rb").read()
    boot = open(os.path.join(tmp, "boot/firmware/config.txt")).read()
    assert again["boot_added"][0] == "dtoverlay=iqs550,reset=17" and boot.count("dtparam=i2c_arm=on") == 1, boot
    assert boot.count("dtoverlay=uart0-pi5") == 1 and bothy_gps.block(boot) == ["dtoverlay=uart0-pi5"], boot
    # The system's own overlay file is never replaced.
    open(dtbo, "wb").write(b"system")
    third = bothy_profiles.apply(str(REPO), "bothy-deck", tmp)
    assert not third["boot_added"] and not third["reboot"] and not third["backups"], third
    assert not third["overlays_added"] and open(dtbo, "rb").read() == b"system"
    # Off a Raspberry Pi the GPS receiver can't be set up: the profile says so and writes the rest.
    os.remove(os.path.join(tmp, "proc/device-tree/model"))
    bothy_gps.save("off", os.path.join(tmp, "etc/bothy/bothy.conf"))
    elsewhere = bothy_profiles.apply(str(REPO), "bothy-deck", tmp)
    assert [line for line, _ in elsewhere["boot_skipped"]] == ["BOTHY_GPS=on"], elsewhere
    # The trackpad-only profile writes the same overlay line.
    assert any(l.startswith("dtoverlay=iqs550") for l in bothy_profiles.read(str(REPO), "iqs550-trackpad")["boot"])
print("PASS profiles: read, apply writes settings and boot lines once, brings a missing overlay file but never replaces "
      "one, skips an overlay nobody brings, sets up the deck's GPS receiver, refuses bad names")

# GPIO buttons (BOTHY_BUTTONS, bothy buttons apply, profiles).
import bothy_buttons  # noqa: E402
good, problems = bothy_buttons.parse("up:17 down:27, LEFT:22 right:23 select:24 back:25")
assert not problems and good == {"up": 17, "down": 27, "left": 22, "right": 23, "select": 24, "back": 25}, (good, problems)
assert bothy_buttons.parse("") == ({}, [])
for bad in ("up", "jump:5", "up:28", "up:x", "up:5 up:6", "up:5 down:5", "up:-1", "up:007"):
    assert bothy_buttons.parse(bad)[1], f"{bad!r} should be refused"
assert bothy_buttons.boot_lines({"select": 24, "up": 17}) == [
    "dtoverlay=gpio-key,gpio=17,keycode=103,label=bothy-up",
    "dtoverlay=gpio-key,gpio=24,keycode=28,label=bothy-select"]
deck_boot = "dtparam=i2c_arm=on\ndtoverlay=iqs550,reset=17\n# dtoverlay=foo,gpio=5\ndtoverlay=gpio-key,gpio=26,keycode=116,label=power\n"
clash = bothy_buttons.conflicts({"up": 17, "down": 3, "left": 14, "right": 5, "select": 26}, deck_boot)
assert [(a, p) for a, p, _ in clash] == [("up", 17), ("down", 3), ("left", 14), ("select", 26)], clash
assert "iqs550" in clash[0][2]
# Replacing keeps the user's own lines (a power button with its own label) and is stable when applied again.
first = bothy_buttons.config_with(deck_boot, {"up": 5, "select": 6})
assert first.startswith(deck_boot) and first.count("label=bothy-") == 2, first
assert "\n[all]\n" in first[len(deck_boot):], first  # counts on every board, even after a [pi4] section
in_section = bothy_buttons.config_with("[pi4]\ndtoverlay=vc4-fkms-v3d\n", {"up": 5})
assert in_section.endswith("[all]\ndtoverlay=gpio-key,gpio=5,keycode=103,label=bothy-up\n"), in_section
assert bothy_buttons.config_with(in_section, {}) == "[pi4]\ndtoverlay=vc4-fkms-v3d\n"
assert bothy_buttons.config_with(first, {"up": 5, "select": 6}) == first
assert bothy_buttons.bothy_lines(first) == bothy_buttons.boot_lines({"up": 5, "select": 6})
assert bothy_buttons.config_with(first, {}) == deck_boot, bothy_buttons.config_with(first, {})
with tempfile.TemporaryDirectory() as tmp:
    for d in ("etc/bothy", "boot/firmware/overlays"):
        os.makedirs(os.path.join(tmp, d))
    conf_path, boot_path = os.path.join(tmp, "etc/bothy/bothy.conf"), os.path.join(tmp, "boot/firmware/config.txt")
    open(boot_path, "w").write(deck_boot)
    open(conf_path, "w").write("BOTHY_BUTTONS=up:5 down:6 select:13 back:19\n")
    report = bothy_buttons.apply(tmp)
    assert report["changed"] and report["reboot"] and os.path.exists(report["backup"]), report
    page = json.load(open(os.path.join(tmp, "var/lib/bothy/input.json")))
    assert page == {"buttons": ["up", "down", "select", "back"]}, page
    assert not bothy_buttons.apply(tmp)["changed"]
    open(conf_path, "w").write("BOTHY_BUTTONS=up:17\n")  # the trackpad's reset pin: refused, nothing written
    try:
        bothy_buttons.apply(tmp)
    except bothy_buttons.ButtonsError as exc:
        assert "iqs550" in str(exc), exc
    else:
        raise AssertionError("a button on the trackpad's reset pin should be refused")
    assert bothy_buttons.bothy_lines(open(boot_path).read()) == bothy_buttons.boot_lines({"up": 5, "down": 6, "select": 13, "back": 19})
    open(conf_path, "w").write("BOTHY_BUTTONS=\n")  # buttons removed: lines go, pages are told
    assert bothy_buttons.apply(tmp)["changed"] and open(boot_path).read() == deck_boot
    assert json.load(open(os.path.join(tmp, "var/lib/bothy/input.json"))) == {"buttons": []}
    # A profile with buttons writes them along with its other boot lines.
    profile_dir = os.path.join(tmp, "release/profiles")
    os.makedirs(profile_dir)
    open(os.path.join(profile_dir, "pad.conf"), "w").write("# A test device with four buttons.\nBOTHY_BUTTONS=up:5 down:6 select:13 back:19\n")
    open(os.path.join(profile_dir, "typo.conf"), "w").write("# Wrong.\nBOTHY_BUTTONS=up:99\n")
    try:
        bothy_profiles.read(os.path.join(tmp, "release"), "typo")
    except bothy_profiles.ProfileError:
        pass
    else:
        raise AssertionError("a profile with a bad BOTHY_BUTTONS should be refused")
    report = bothy_profiles.apply(os.path.join(tmp, "release"), "pad", tmp)
    assert report["reboot"] and len(report["boot_added"]) == 4, report
    assert len(bothy_buttons.bothy_lines(open(boot_path).read())) == 4
print("PASS buttons: the setting is checked, lines replace only Bothy's own, clashing pins are refused, profiles write them")

# GPS receiver (BOTHY_GPS, bothy gps apply, bothy-gps.service).
import bothy_gps  # noqa: E402
assert bothy_gps.parse("on")[:2] == ("gpio", "") and bothy_gps.parse("")[:2] == ("off", "")
assert bothy_gps.parse("/dev/ttyUSB0")[:2] == ("usb", "/dev/ttyUSB0")
for bad in ("maybe", "/dev/../etc/passwd", "ttyUSB0"):
    assert bothy_gps.parse(bad)[2], f"{bad!r} should be refused"
assert bothy_gps.cmdline_without_console("console=serial0,115200 console=tty1 root=x quiet\n") == "console=tty1 root=x quiet\n"
with_gps = bothy_gps.config_with(deck_boot, ["dtoverlay=uart0-pi5"])
assert with_gps.startswith(deck_boot) and "\n[all]\ndtoverlay=uart0-pi5\n" in with_gps, with_gps
assert bothy_gps.config_with(with_gps, ["dtoverlay=uart0-pi5"]) == with_gps
assert bothy_gps.block(with_gps) == ["dtoverlay=uart0-pi5"] and bothy_gps.config_with(with_gps, []) == deck_boot
assert bothy_gps.pin_conflicts("dtoverlay=foo,gpio=15\n") == [(15, "the foo overlay")]
with tempfile.TemporaryDirectory() as tmp:
    for d in ("etc/bothy", "boot/firmware", "proc/device-tree", "etc/chrony/conf.d"):
        os.makedirs(os.path.join(tmp, d))
    conf_path, boot_path = os.path.join(tmp, "etc/bothy/bothy.conf"), os.path.join(tmp, "boot/firmware/config.txt")
    cmdline_path, model_path = os.path.join(tmp, "boot/firmware/cmdline.txt"), os.path.join(tmp, "proc/device-tree/model")
    open(model_path, "w").write("Raspberry Pi 4 Model B Rev 1.5\0")
    open(boot_path, "w").write(deck_boot)
    open(cmdline_path, "w").write("console=serial0,115200 console=tty1 root=x\n")
    open(conf_path, "w").write("BOTHY_BUTTONS=\n")
    assert bothy_gps.services(tmp)["device"] == "" and 'DEVICES=""' in open(os.path.join(tmp, "etc/default/gpsd")).read()
    bothy_gps.save("on", conf_path)
    report = bothy_gps.apply(tmp)
    assert report["reboot"] and report["console"] and report["device"] == "/dev/serial0", report
    assert bothy_gps.block(open(boot_path).read()) == ["enable_uart=1"]
    assert open(cmdline_path).read() == "console=tty1 root=x\n"
    gpsd = open(os.path.join(tmp, "etc/default/gpsd")).read()
    assert 'DEVICES="/dev/serial0"' in gpsd and 'USBAUTO="false"' in gpsd and '"-n"' in gpsd, gpsd
    assert "refid GPS" in open(os.path.join(tmp, "etc/chrony/conf.d/bothy-gps.conf")).read()
    assert not bothy_gps.apply(tmp)["changed"]
    open(boot_path, "a").write("dtoverlay=foo,gpio=14\n")  # a pin clash: refused, nothing written
    try:
        bothy_gps.apply(tmp)
    except bothy_gps.GpsError as exc:
        assert "GPIO 14" in str(exc), exc
    else:
        raise AssertionError("GPS on a pin another overlay uses should be refused")
    open(boot_path, "w").write(deck_boot)
    open(model_path, "w").write("Raspberry Pi 5 Model B Rev 1.1\0")
    assert bothy_gps.apply(tmp)["device"] == "/dev/ttyAMA0" and bothy_gps.block(open(boot_path).read()) == ["dtoverlay=uart0-pi5"]
    bothy_gps.save("off", conf_path)
    report = bothy_gps.apply(tmp)
    assert report["reboot"] and open(boot_path).read() == deck_boot, report
    assert not os.path.exists(os.path.join(tmp, "etc/chrony/conf.d/bothy-gps.conf"))
    assert open(conf_path).read().count("BOTHY_GPS=") == 1 and "BOTHY_GPS=off" in open(conf_path).read()
from importlib.machinery import SourceFileLoader  # noqa: E402
gps_api = importlib.util.module_from_spec(importlib.util.spec_from_loader(
    "gps_api", SourceFileLoader("gps_api", str(REPO / "services/gps/bothy-gps-api.py"))))
gps_api.__spec__.loader.exec_module(gps_api)
gps_api.bothy_gps.setting = lambda path=None: {"value": "on", "mode": "gpio", "device": "", "problems": []}
gps_api.clock = lambda: {"source": "gps", "synced": True}
gps_api.STATE.gpsd = True
assert gps_api.summary()["state"] == "no-receiver"
gps_api.STATE.report({"class": "SKY", "nSat": 4, "satellites": [{"PRN": 13, "ss": 0}, {"PRN": 14, "ss": 0}]})
assert gps_api.summary()["satellites"] == {"used": 0, "seen": 0}  # searched for, not heard
gps_api.STATE.report({"class": "SKY", "satellites": [{"used": True, "ss": 31}, {"used": False, "ss": 18}, {"used": True, "ss": 27}, {"ss": 0}]})
gps_api.STATE.report({"class": "SKY", "hdop": 1.2})  # a report without the list keeps the counts
gps_api.STATE.report({"class": "TPV", "mode": 1})
assert gps_api.summary()["state"] == "searching" and gps_api.position()["fix"] is None
gps_api.STATE.report({"class": "TPV", "mode": 3, "lat": 47.37691234567, "lon": 8.5417, "altMSL": 408.26, "epx": 3, "epy": 5})
summary = gps_api.summary()
assert summary["state"] == "fix" and summary["fix"] == "3d" and summary["satellites"] == {"used": 2, "seen": 3}, summary
assert "lat" not in json.dumps(summary)  # the public summary never carries the position
where = gps_api.position()
assert where["lat"] == 47.3769123 and where["accuracy"] == 5 and where["alt"] == 408.3 and not where["stale"], where
print("PASS gps: the setting is checked, config.txt/cmdline/gpsd/chrony follow it per board, pin clashes are refused, "
      "the service's summary has no position")

# The trackpad driver: the IQS550's touches go on as a touchpad's, with the finger count the chip doesn't send.
from importlib.machinery import SourceFileLoader  # noqa: E402
driver = importlib.util.module_from_spec(importlib.util.spec_from_loader(
    "trackpad_driver", SourceFileLoader("trackpad_driver", str(REPO / "services/trackpad/bin/bothy-trackpad-driver"))))
driver.__spec__.loader.exec_module(driver)
sent = []
real_write = os.write
driver.os.write = lambda _fd, data: sent.append([driver.EVENT.unpack_from(data, o)[2:] for o in range(0, len(data), driver.EVENT.size)])
pad = driver.Touchpad(ui=-1, slots=5)
EV_KEY, EV_ABS, EV_SYN = driver.EV_KEY, driver.EV_ABS, driver.EV_SYN
FINGER, DOUBLE, TOUCH = driver.TOOLS[0], driver.TOOLS[1], driver.BTN_TOUCH
ABS_MT_PRESSURE = 0x3A


def frame(*events):
    sent.clear()
    for event in events + ((EV_SYN, driver.SYN_REPORT, 0),):
        pad.event(*event)
    return sent[0] if sent else []


one = frame((EV_ABS, driver.ABS_MT_SLOT, 0), (EV_ABS, driver.ABS_MT_TRACKING_ID, 7),
            (EV_ABS, driver.ABS_MT_POSITION_X, 100), (EV_ABS, ABS_MT_PRESSURE, 900), (EV_KEY, TOUCH, 1))
assert (EV_KEY, FINGER, 1) in one and (EV_KEY, TOUCH, 1) in one, one
assert (EV_ABS, driver.ABS_MT_POSITION_X, 100) in one and not any(c == ABS_MT_PRESSURE for _, c, _ in one), one
assert one[-1] == (EV_SYN, driver.SYN_REPORT, 0), one
two = frame((EV_ABS, driver.ABS_MT_SLOT, 1), (EV_ABS, driver.ABS_MT_TRACKING_ID, 8))
assert (EV_KEY, FINGER, 0) in two and (EV_KEY, DOUBLE, 1) in two and not any(c == TOUCH for _, c, _ in two), two
assert frame() == [], "a frame with nothing new sends nothing"
frame((EV_SYN, driver.SYN_DROPPED, 0), (EV_ABS, driver.ABS_MT_POSITION_X, 5))  # lost events: start clean
lifted = sent[0]
assert (EV_KEY, DOUBLE, 0) in lifted and (EV_KEY, TOUCH, 0) in lifted and pad.down == set(), lifted
assert sum(1 for e in lifted if e == (EV_ABS, driver.ABS_MT_TRACKING_ID, -1)) == 2, lifted
assert driver.struct.calcsize("4H80sI") == 92 and driver.struct.calcsize("HH6i") == 28  # uinput_setup, uinput_abs_setup
os.write = real_write
print("PASS trackpad driver: positions pass through, the finger count is added, pressure left out, lost events start clean")
