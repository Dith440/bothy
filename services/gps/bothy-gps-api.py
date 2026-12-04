#!/usr/bin/env python3
"""Bothy GPS: passes on what gpsd hears from the receiver (BOTHY_GPS, services/common/bothy_gps.py).

    GET /api/status     the summary for the status line and Settings: whether GPS is on, the fix, the satellites
                        and where the clock takes its time from. No coordinates: /api/status of the status
                        service, which anyone on the network can read, includes it.
    GET /api/position   the position, for the map and Tools. Only with the Settings gateway's token, so only the
                        device's own screen and browsers unlocked with the Settings PIN get it.

Listens on 127.0.0.1 only. gpsd runs whether or not this does; this keeps one watch open and the newest report.
"""
import hmac
import json
import os
import socket
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

sys.path.insert(0, "/usr/local/lib/bothy")
sys.path.insert(1, os.path.join(os.path.dirname(os.path.realpath(__file__)), "../common"))
import bothy_gps  # noqa: E402

HOST = "127.0.0.1"
PORT = int(os.environ.get("BOTHY_GPS_PORT", "8110"))
GPSD = (os.environ.get("BOTHY_GPSD_HOST", "127.0.0.1"), int(os.environ.get("BOTHY_GPSD_PORT", "2947")))
TOKEN = os.environ.get("BOTHY_GATEWAY_TOKEN", "")
FRESH = 10.0     # seconds a report counts as the receiver's current state
KEEP = 600.0     # seconds the last fix is still given (marked stale) once the receiver loses it
CLOCK_EVERY = 30.0


class State:
    def __init__(self):
        self.lock = threading.Lock()
        self.gpsd = False        # connected to gpsd
        self.devices = []        # the ports gpsd reads
        self.heard = 0.0         # monotonic time of the last report from the receiver
        self.tpv = None          # the newest TPV report (with mode >= 2) and when it came
        self.tpv_at = 0.0
        self.mode = 0            # the newest mode: 0/1 no fix, 2 2D, 3 3D
        self.used = None
        self.seen = None
        self.clock = {"source": "unknown", "synced": False}
        self.clock_at = -CLOCK_EVERY

    def report(self, data):
        kind = data.get("class")
        now = time.monotonic()
        with self.lock:
            if kind == "TPV":
                self.heard = now
                mode = int(data.get("mode") or 0)
                self.mode = mode
                if mode >= 2 and isinstance(data.get("lat"), (int, float)) and isinstance(data.get("lon"), (int, float)):
                    self.tpv, self.tpv_at = data, now
            elif kind == "SKY":
                self.heard = now
                sats = data.get("satellites")
                # Count only satellites with a signal: while it searches, a receiver lists the ones it is looking
                # for, with a signal strength of 0, and gpsd's nSat counts those too. (A SKY report without the
                # list, which gpsd also sends, leaves the counts as they were.)
                if isinstance(sats, list):
                    sats = [s for s in sats if isinstance(s, dict)]
                    self.used = sum(1 for s in sats if s.get("used"))
                    self.seen = sum(1 for s in sats if (s.get("ss") or 0) > 0 or s.get("used"))
            elif kind == "DEVICES":
                self.devices = [d.get("path") for d in data.get("devices") or [] if isinstance(d, dict) and d.get("path")]
            elif kind == "DEVICE" and data.get("path"):
                if data.get("activated") == 0 or data.get("activated") == "":
                    self.devices = [d for d in self.devices if d != data["path"]]
                elif data["path"] not in self.devices:
                    self.devices.append(data["path"])


STATE = State()


def watch():
    """Keep a watch open on gpsd; on any trouble wait a little and open it again."""
    while True:
        try:
            with socket.create_connection(GPSD, timeout=5) as sock:
                sock.sendall(b'?WATCH={"enable":true,"json":true};\n')
                sock.settimeout(30)
                with STATE.lock:
                    STATE.gpsd = True
                buffer = b""
                while True:
                    chunk = sock.recv(8192)
                    if not chunk:
                        break
                    buffer += chunk
                    while b"\n" in buffer:
                        line, buffer = buffer.split(b"\n", 1)
                        try:
                            data = json.loads(line)
                        except ValueError:
                            continue
                        if isinstance(data, dict):
                            STATE.report(data)
                    if len(buffer) > 65536:
                        buffer = b""
        except OSError:
            pass
        with STATE.lock:
            STATE.gpsd = False
            STATE.devices = []
        time.sleep(3)


def clock():
    """Where the clock takes its time from now: gps, network, or none (chrony not synchronised); cached."""
    now = time.monotonic()
    with STATE.lock:
        if now - STATE.clock_at < CLOCK_EVERY:
            return dict(STATE.clock)
    result = {"source": "unknown", "synced": False}
    try:
        out = subprocess.run(["chronyc", "-c", "-n", "tracking"], capture_output=True, text=True, timeout=3)
        fields = out.stdout.strip().split(",")
        if out.returncode == 0 and len(fields) > 12:
            name, leap = fields[1], fields[-1].strip()
            synced = leap != "Not synchronised" and name not in ("", "0.0.0.0", "127.127.1.1")
            result = {"source": ("gps" if name == "GPS" else "network") if synced else "none", "synced": synced}
    except (OSError, subprocess.SubprocessError):
        pass
    with STATE.lock:
        STATE.clock, STATE.clock_at = result, now
    return dict(result)


def summary():
    current = bothy_gps.setting()
    with STATE.lock:
        now = time.monotonic()
        heard = STATE.heard and now - STATE.heard < FRESH
        fix = STATE.mode if heard and STATE.tpv is not None and now - STATE.tpv_at < FRESH else 0
        gpsd, used, seen = STATE.gpsd, STATE.used, STATE.seen
    if current["problems"]:
        state = "problem"
    elif current["mode"] == "off":
        state = "off"
    elif not gpsd:
        state = "no-gpsd"
    elif not heard:
        state = "no-receiver"
    elif fix >= 2:
        state = "fix"
    else:
        state = "searching"
    result = {"ok": True, "enabled": current["mode"] != "off", "state": state,
              "fix": {2: "2d", 3: "3d"}.get(fix), "satellites": {"used": used if heard else None,
                                                                 "seen": seen if heard else None}}
    if state != "off":
        result["clock"] = clock()
    return result


def number(value, digits=None):
    if isinstance(value, (int, float)) and value == value:  # not NaN
        return round(value, digits) if digits is not None else value
    return None


def position():
    current = bothy_gps.setting()
    with STATE.lock:
        now = time.monotonic()
        tpv, age = STATE.tpv, now - STATE.tpv_at
        live = STATE.heard and now - STATE.heard < FRESH and STATE.mode >= 2
    if current["mode"] == "off" or tpv is None or age > KEEP:
        return {"ok": True, "enabled": current["mode"] != "off", "fix": None}
    accuracy = number(tpv.get("eph"))
    if accuracy is None and number(tpv.get("epx")) is not None and number(tpv.get("epy")) is not None:
        accuracy = max(tpv["epx"], tpv["epy"])
    return {
        "ok": True, "enabled": True,
        "fix": {2: "2d", 3: "3d"}.get(int(tpv.get("mode") or 0)),
        "stale": not (live and age < FRESH),
        "age": round(age, 1),
        "lat": round(tpv["lat"], 7), "lon": round(tpv["lon"], 7),
        "alt": number(tpv.get("altMSL", tpv.get("alt")), 1),
        "accuracy": number(accuracy, 1),
        "speed": number(tpv.get("speed"), 2),
        "track": number(tpv.get("track"), 1),
        "time": tpv.get("time") if isinstance(tpv.get("time"), str) else None,
    }


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        return

    def end_json(self, value, code=200):
        body = json.dumps(value, separators=(",", ":")).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path.rstrip("/")
        if path in ("/api/health", "/api/status"):
            self.end_json(summary())
        elif path == "/api/position":
            if not TOKEN or not hmac.compare_digest(self.headers.get("X-Bothy-Gateway", ""), TOKEN):
                self.end_json({"ok": False, "error": "gateway token required"}, 403)
            else:
                self.end_json(position())
        else:
            self.end_json({"ok": False, "error": "not found"}, 404)

    do_HEAD = do_GET


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    threading.Thread(target=watch, name="gpsd", daemon=True).start()
    server = Server((HOST, PORT), Handler)
    print(f"Bothy GPS listening on {HOST}:{PORT}", flush=True)
    server.serve_forever()
