"""BOTHY_MESH_SHARE_V1: sends this Bothy's own GPS position over Mesh now and then, so that the others in the group
see it on their maps. Off until somebody switches it on in Settings > Power + radios.

The Mesh service (meshtastic_demo_server.py) owns one Sharing. Every few seconds it checks whether a position is
due, takes a fresh fix from gpsd (never an old one) and sends it as an ordinary Meshtastic position packet. None of
the radio's settings change, and the channel's own position precision in the radio still applies on top.

The radio takes a position it's given as its own and goes on repeating it by itself until it restarts, so
switching this off stops new positions but can't call the last one back; Settings says so.

The choice is kept in /var/lib/bothy-mesh/position-sharing.json, which only this service reads. It never holds a
position.
"""
from __future__ import annotations

import json
import os
import socket
import threading
import time
from datetime import datetime
from typing import Any, Callable, Dict, List

import bothy_gps

GPSD = (os.environ.get("BOTHY_GPSD_HOST", "127.0.0.1"), int(os.environ.get("BOTHY_GPSD_PORT", "2947")))
STATE_DIR = os.environ.get("STATE_DIRECTORY", "").split(":")[0] or "/var/lib/bothy-mesh"
FILE = os.environ.get("BOTHY_MESH_SHARE_FILE") or os.path.join(STATE_DIR, "position-sharing.json")
PRECISIONS = (32, 16, 14)  # Meshtastic's precision bits: exact, to about 350 m, to about 1.5 km
MINUTES = (5, 15, 30, 60)
DEFAULTS: Dict[str, Any] = {"enabled": False, "channel": 0, "precision": 16, "minutes": 15}
GAP = 60.0     # seconds between two positions at the very least, however often the switch is used
RETRY = 30.0   # seconds until the next try without a fix or after an error


def clean(value: Any) -> Dict[str, Any]:
    """The choice, checked; raises ValueError when it isn't one."""
    if not isinstance(value, dict):
        raise ValueError("JSON body must be an object")
    enabled, channel = value.get("enabled"), value.get("channel")
    precision, minutes = value.get("precision"), value.get("minutes")
    if not isinstance(enabled, bool):
        raise ValueError("enabled must be true or false")
    if type(channel) is not int or not 0 <= channel <= 7:
        raise ValueError("channel must be between 0 and 7")
    if type(precision) is not int or precision not in PRECISIONS:
        raise ValueError("unknown precision")
    if type(minutes) is not int or minutes not in MINUTES:
        raise ValueError("unknown interval")
    return {"enabled": enabled, "channel": channel, "precision": precision, "minutes": minutes}


def rounded(degrees: float, bits: int) -> int:
    """A coordinate as Meshtastic sends it (1e-7 degrees), rounded the way the radio does: to the middle of a
    square whose size the precision bits give."""
    value = round(degrees * 1e7)
    if bits >= 32:
        return value
    shift = 32 - bits
    return ((value >> shift) << shift) + (1 << (shift - 1))


def gps_fix(timeout: float = 6.0) -> Dict[str, Any] | None:
    """Where the receiver says it is right now, or None without a fix. Straight from gpsd, on this device."""
    deadline = time.monotonic() + timeout
    buffer = b""
    try:
        with socket.create_connection(GPSD, timeout=3) as sock:
            sock.sendall(b'?WATCH={"enable":true,"json":true};\n')
            while time.monotonic() < deadline:
                sock.settimeout(max(0.1, deadline - time.monotonic()))
                chunk = sock.recv(8192)
                if not chunk:
                    return None
                buffer = (buffer + chunk)[-65536:]
                while b"\n" in buffer:
                    line, buffer = buffer.split(b"\n", 1)
                    try:
                        report = json.loads(line)
                    except ValueError:
                        continue
                    fix = read_fix(report)
                    if fix:
                        return fix
    except OSError:
        pass
    return None


def read_fix(report: Any) -> Dict[str, Any] | None:
    """lat, lon, alt and time from one of gpsd's TPV reports; None when it has no position."""
    if not isinstance(report, dict) or report.get("class") != "TPV" or report.get("mode") not in (2, 3):
        return None
    lat, lon = report.get("lat"), report.get("lon")
    if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
        return None
    if not (-90 <= lat <= 90 and -180 <= lon <= 180) or (lat == 0 and lon == 0):
        return None
    alt = report.get("altMSL", report.get("alt")) if report["mode"] == 3 else None
    try:
        when = int(datetime.fromisoformat(str(report.get("time")).replace("Z", "+00:00")).timestamp())
    except ValueError:
        when = 0
    return {"lat": float(lat), "lon": float(lon), "time": when,
            "alt": float(alt) if isinstance(alt, (int, float)) and alt == alt else None}


def channels(interface: Any) -> List[Dict[str, Any]]:
    """The radio's channels: number, name, whether anyone can read it (no key, or the one every radio comes with)
    and how exact a position it lets through (precision bits; 0 is none). Never the key."""
    result = []
    for item in list(getattr(getattr(interface, "localNode", None), "channels", None) or []):
        role = int(getattr(item, "role", 0) or 0)
        if role not in (1, 2):  # 0 is a channel that isn't set up
            continue
        settings = item.settings
        # The radio's own rule for a channel that says nothing about positions: the primary sends them, others don't.
        precision = int(settings.module_settings.position_precision) if settings.HasField("module_settings") \
            else 32 if role == 1 else 0
        result.append({"index": int(item.index), "name": str(settings.name or ""), "primary": role == 1,
                       "public": len(settings.psk or b"") <= 1, "precision": precision})
    return result


def send_position(interface: Any, fix: Dict[str, Any], channel: int, bits: int) -> None:
    from meshtastic.protobuf import mesh_pb2, portnums_pb2  # type: ignore
    packet = mesh_pb2.Position()
    packet.latitude_i, packet.longitude_i = rounded(fix["lat"], bits), rounded(fix["lon"], bits)
    packet.precision_bits = bits
    if bits >= 32 and fix["alt"] is not None:  # a rounded position with the exact height would give more away
        packet.altitude = round(fix["alt"])
    if fix["time"] > 0:
        packet.time = fix["time"]
    interface.sendData(packet, "^all", portNum=portnums_pb2.PortNum.POSITION_APP, wantAck=False, wantResponse=False,
                       channelIndex=channel)


class Sharing:
    """`link` gives (the radio's interface or None, whether it's connected); `radio` is False for the demo."""

    def __init__(self, link: Callable[[], tuple[Any, bool]], radio: bool, path: str = "") -> None:
        self.link, self.radio, self.path = link, radio, path or FILE
        self.lock = threading.RLock()
        self.conf = dict(DEFAULTS)
        self.state, self.error = "off", ""
        self.last_sent = 0.0                    # wall clock, for people
        self.sent_at: float | None = None       # monotonic, for the interval
        self.soon = False                       # send as soon as possible (just switched on or changed)
        self.next_try = 0.0
        self.load()

    def load(self) -> None:
        try:
            with open(self.path, encoding="utf-8") as fh:
                saved = json.load(fh)
            self.conf = clean(saved)
            self.last_sent = float(saved.get("lastSent") or 0)
        except (OSError, ValueError, TypeError):
            return
        ago = time.time() - self.last_sent
        if 0 <= ago < 3600:  # a restarted service doesn't send again before it's due
            self.sent_at = time.monotonic() - ago

    def save(self) -> None:
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        temporary = f"{self.path}.tmp"
        with open(os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as fh:
            json.dump({**self.conf, "lastSent": self.last_sent}, fh)
        os.replace(temporary, self.path)

    def set(self, value: Any) -> None:
        """Take over a new choice. Switching off always takes effect, even if it can't be saved."""
        wanted = clean(value)
        with self.lock:
            changed = wanted != self.conf
            before, self.conf = self.conf, wanted
            if wanted["enabled"]:
                self.soon = self.soon or changed
                self.next_try = 0.0
            else:
                self.state, self.error, self.soon = "off", "", False
            try:
                self.save()
            except OSError:
                if wanted["enabled"]:
                    self.conf = before
                raise

    def due(self, now: float) -> bool:
        if now < self.next_try:
            return False
        if self.sent_at is None:
            return True
        return now - self.sent_at >= (GAP if self.soon else self.conf["minutes"] * 60)

    def tick(self) -> None:
        with self.lock:
            conf = dict(self.conf)
            if not conf["enabled"]:
                self.state = "off"
                return
            if not self.radio:
                self.state = "no-radio"
                return
            interface, connected = self.link()
            if interface is None or not connected:
                self.state = "disconnected"
                return
            channel = next((c for c in channels(interface) if c["index"] == conf["channel"]), None)
            if channel is None:
                self.state = "no-channel"
                return
            if channel["precision"] == 0:
                self.state = "channel-closed"
                return
            if not self.due(time.monotonic()):
                if self.state not in ("no-fix", "gps-off", "error"):
                    self.state = "sharing" if self.sent_at is not None else "waiting"
                return
        if bothy_gps.setting()["mode"] == "off":
            fix, missing = None, "gps-off"
        else:
            fix, missing = gps_fix(), "no-fix"  # takes a few seconds: not while holding the lock
        with self.lock:
            if self.conf != conf:  # switched off or changed while the receiver was asked
                return
            if fix is None:
                self.state, self.next_try = missing, time.monotonic() + RETRY
                return
            try:
                send_position(interface, fix, conf["channel"], conf["precision"])
            except Exception as exc:  # noqa: BLE001 - whatever the radio library says, for Settings to show
                self.state, self.error, self.next_try = "error", str(exc)[:200], time.monotonic() + RETRY
                return
            self.state, self.error, self.soon = "sharing", "", False
            self.sent_at, self.last_sent = time.monotonic(), time.time()
            try:
                self.save()
            except OSError:
                pass

    def run(self, stop: threading.Event) -> None:
        while not stop.wait(5):
            try:
                self.tick()
            except Exception as exc:  # noqa: BLE001 - one bad answer must not end the thread
                with self.lock:
                    self.state, self.error, self.next_try = "error", str(exc)[:200], time.monotonic() + RETRY

    def status(self) -> Dict[str, Any]:
        with self.lock:
            interface, connected = self.link()
            try:
                found = channels(interface) if self.radio and connected else []
            except Exception:  # noqa: BLE001 - the radio is just going away
                found = []
            state = "waiting" if self.conf["enabled"] and self.state == "off" else self.state
            return {"ok": True, **self.conf, "state": state, "error": self.error, "radio": self.radio,
                    "connected": bool(connected), "gps": bothy_gps.setting()["mode"] != "off",
                    "lastSent": self.last_sent or None, "channels": found}
