#!/usr/bin/env python3
"""Bothy Radio: receives with an RTL-SDR stick (BOTHY_SDR_V1). Only receives, never transmits.

A stick can do one thing at a time, so this service owns it and runs one tool:

    radio      spectrum, waterfall and sound of one frequency (rtl_tcp delivers samples, sdr_dsp.py does the rest)
    find       goes through the FM band and lists the stations (they send a 19 kHz tone)
    aircraft   ADS-B messages on 1090 MHz (rtl_adsb, read by sdr_adsb.py)
    sensors    wireless thermometers, weather stations and the like (rtl_433 reads the samples)
    aprs       positions and messages of radio amateurs (multimon-ng reads the sound)
    scan       measures a range and lists what stands out; can be compared with an earlier measurement

The stick draws about 1.5 W, so a tool stops soon after the last page that shows it is gone.

nginx passes /api/sdr/ on to this service:

    GET  /api/status                 the stick, the running tool and its settings
    GET  /api/stream                 radio: blocks of "type (1 byte), length (4 bytes), data"; see Radio.frame
    GET  /api/results?tool=aircraft  what a tool has found
    POST /api/run                    {"tool": "radio", "freq": 99500000, "mode": "wfm", ...}; "off" stops
    POST /api/channels               {"channels": [...]}  saved channels, the same on every device

A change needs the header X-Bothy-SDR, which another website can't send.
"""
from __future__ import annotations

import collections
import json
import math
import os
import queue
import re
import signal
import socket
import struct
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sdr_adsb  # noqa: E402
import sdr_dsp as dsp  # noqa: E402

VERSION = "1.0.0"
HOST = "127.0.0.1"
PORT = int(os.environ.get("BOTHY_SDR_PORT", "8112"))
TCP_PORT = int(os.environ.get("BOTHY_SDR_TCP_PORT", "18793"))
STATE_DIR = Path(os.environ.get("STATE_DIRECTORY", "").split(os.pathsep)[0] or "/var/lib/bothy-sdr")
# Where the stick's programs are: the driver from bothy-sdr-setup, one built by hand, then Debian's.
BIN_DIRS = [d for d in os.environ.get("BOTHY_SDR_BIN", "").split(os.pathsep) if d] or [
    "/opt/bothy-sdr/bin", "/usr/local/bin", "/usr/bin"]
USB = Path(os.environ.get("BOTHY_SDR_USB", "/sys/bus/usb/devices"))
STICKS = {("0bda", "2832"), ("0bda", "2838")}

LOWEST, HIGHEST = 500_000, 1_766_000_000
TOOLS = ("radio", "find", "aircraft", "sensors", "aprs", "scan")
SPANS = (2_048_000, 1_024_000, 512_000, 256_000, 128_000, 64_000, 32_000)
SENSOR_BANDS = {"433.92": 433_920_000, "868.3": 868_300_000, "315": 315_000_000, "915": 915_000_000}
APRS_BANDS = {"144.8": 144_800_000, "144.39": 144_390_000, "145.175": 145_175_000, "144.64": 144_640_000}
IDLE_STOP = 20            # seconds without a page before the stick is switched off
MAX_BODY = 64 * 1024
MAX_CHANNELS = 100
MAX_LISTENERS = 8


class Problem(Exception):
    """Something the page can explain; the text is a short code."""


def number(value: Any, low: float, high: float, name: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not low <= value <= high:
        raise ValueError(f"{name} must be a number from {low} to {high}")
    return value


def program(name: str) -> list[str] | None:
    """The command for one of the stick's programs (a .py file in BOTHY_SDR_BIN is a stand-in for tests)."""
    for folder in BIN_DIRS:
        path = Path(folder) / name
        if path.with_suffix(".py").is_file() and "BOTHY_SDR_BIN" in os.environ:
            return [sys.executable, str(path.with_suffix(".py"))]
        if path.is_file() and os.access(path, os.X_OK):
            return [str(path)]
    return None


def program_env(command: list[str]) -> dict[str, str]:
    """A driver built by hand is in /usr/local/lib; without this, Debian's older one could be loaded instead."""
    env = dict(os.environ)
    if command[0].startswith("/usr/local/"):
        env["LD_LIBRARY_PATH"] = "/usr/local/lib"
    return env


def find_stick() -> dict[str, Any] | None:
    """The first RTL-SDR stick on USB, and whether Linux's TV driver holds it."""
    if os.environ.get("BOTHY_SDR_STICK"):
        return {"name": os.environ["BOTHY_SDR_STICK"], "tv": False}
    try:
        folders = sorted(USB.iterdir())
    except OSError:
        return None

    def read(path: Path) -> str:
        try:
            return path.read_text(encoding="utf-8", errors="replace").strip()
        except OSError:
            return ""
    for d in folders:
        if (read(d / "idVendor").lower(), read(d / "idProduct").lower()) in STICKS:
            name = " ".join(w for w in (read(d / "manufacturer"), read(d / "product")) if w) or "RTL-SDR"
            tv = any("dvb_usb" in os.path.basename(os.path.realpath(i / "driver")) for i in d.glob("*:*") if (i / "driver").exists())
            return {"name": re.sub(r"^RTLSDRBlog Blog", "RTL-SDR Blog", name)[:60], "tv": tv}
    return None


def start(command: list[str], **kwargs: Any) -> subprocess.Popen:
    return subprocess.Popen(command, env=program_env(command), start_new_session=os.name == "posix", **kwargs)


def stop(process: subprocess.Popen | None) -> None:
    """Ends a program and waits: the next one can only open the stick once this one has let go of it."""
    if process is None:
        return
    if process.poll() is None:
        process.send_signal(signal.SIGINT if os.name == "posix" else signal.SIGTERM)
        try:
            process.wait(3)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(3)
    for pipe in (process.stdin, process.stdout, process.stderr):
        try:
            if pipe:
                pipe.close()
        except OSError:
            pass


class Tuner:
    """Samples from rtl_tcp, which also takes commands while it runs, so tuning causes no gap."""

    def __init__(self, freq: int) -> None:
        command = program("rtl_tcp")
        if not command:
            raise Problem("no-driver")
        self.process = start(command + ["-a", "127.0.0.1", "-p", str(TCP_PORT), "-f", str(freq), "-s", str(dsp.RATE), "-g", "20"],
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.sock: socket.socket | None = None
        self.freq = freq
        try:
            end = time.monotonic() + 8
            while True:
                if self.process.poll() is not None:
                    raise Problem("busy")
                try:
                    self.sock = socket.create_connection(("127.0.0.1", TCP_PORT), 1)
                    break
                except OSError:
                    if time.monotonic() > end:
                        raise Problem("busy") from None
                    time.sleep(0.1)
            self.sock.settimeout(4)
            head = self._read(12)
            if head[:4] != b"RTL0":
                raise Problem("busy")
        except BaseException:
            self.close()
            raise
        self.buffer = bytearray(dsp.HOP * 2)

    def _read(self, size: int) -> bytes:
        data = b""
        while len(data) < size:
            part = self.sock.recv(size - len(data))
            if not part:
                raise Problem("lost")
            data += part
        return data

    def samples(self) -> np.ndarray:
        """The next block; complains when the stick was pulled out."""
        view = memoryview(self.buffer)
        got = 0
        while got < len(view):
            try:
                n = self.sock.recv_into(view[got:])
            except (OSError, ValueError):
                raise Problem("lost") from None
            if not n:
                raise Problem("lost")
            got += n
        return dsp.to_complex(self.buffer)

    def catch_up(self) -> None:
        """Drops what was received before now: rtl_tcp and the stick keep some samples in the pipeline."""
        for _ in range(200):
            began = time.monotonic()
            self.samples()
            if time.monotonic() - began > dsp.HOP / dsp.RATE * 0.5:
                break                         # had to wait for this one, so the queue is empty
        for _ in range(8):
            self.samples()

    def command(self, code: int, value: int) -> None:
        try:
            self.sock.sendall(struct.pack(">BI", code, value & 0xFFFFFFFF))
        except OSError:
            raise Problem("lost") from None

    def tune(self, freq: int) -> None:
        self.command(1, freq)
        self.freq = freq

    def gain(self, db: float) -> None:
        self.command(3, 1)
        self.command(4, round(db * 10))

    def close(self) -> None:
        if self.sock:
            self.sock.close()
        stop(self.process)


class Tool(threading.Thread):
    """One running tool. work() does it until self.ending is set."""

    name_ = ""

    def __init__(self, settings: dict[str, Any]) -> None:
        super().__init__(daemon=True)
        self.settings = settings
        self.ending = threading.Event()
        self.error = ""
        self.seen = time.monotonic()
        self.started = time.time()
        self.lock = threading.Lock()
        self.child: subprocess.Popen | None = None

    def run(self) -> None:
        try:
            self.work()
        except Problem as problem:
            self.error = str(problem)
        except Exception as exc:  # shown on the page; the service itself goes on
            self.error = "failed"
            print(f"{self.name_}: {type(exc).__name__}: {exc}", file=sys.stderr, flush=True)
        finally:
            stop(self.child)
            self.finish()

    def work(self) -> None:
        raise NotImplementedError

    def finish(self) -> None:
        pass

    def end(self) -> None:
        self.ending.set()
        if self.child and self.child.poll() is None:
            stop(self.child)
        self.join(8)

    def results(self) -> dict[str, Any]:
        return {}

    def lines(self, command: list[str], **kwargs: Any):
        """Runs a program and yields what it prints, line by line. Says why when it gives up at once."""
        self.child = start(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, errors="replace", bufsize=1, **kwargs)
        said: collections.deque[str] = collections.deque(maxlen=8)
        threading.Thread(target=lambda err=self.child.stderr: [said.append(x) for x in _safe(err)], daemon=True).start()
        for line in _safe(self.child.stdout):
            if self.ending.is_set():
                return
            yield line
        code = self.child.wait()
        if not self.ending.is_set() and code:
            text = " ".join(said).lower()
            raise Problem("busy" if "usb_claim" in text or "usb_open" in text or "failed to open" in text else
                          "no-stick" if "no supported devices" in text else "lost")


def _safe(pipe):
    try:
        yield from pipe
    except (ValueError, OSError):
        return


class Listener:
    """A page that follows the radio. A slow connection loses pieces instead of falling behind."""

    def __init__(self) -> None:
        self.queue: queue.Queue[bytes | None] = queue.Queue(40)

    def put(self, data: bytes | None) -> None:
        try:
            self.queue.put_nowait(data)
        except queue.Full:
            try:
                while self.queue.qsize() > 8:
                    self.queue.get_nowait()
                self.queue.put_nowait(data)
            except (queue.Empty, queue.Full):
                pass


class AutoGain:
    """Keeps the stick's input well used without overloading it.

    The stick's own automatic overloads easily. This goes by the samples: down when more than a few are cut off, up when
    the signal uses only a small part of the range. Short pulses, such as those of a charger, may be cut off: turning
    the gain down for them would lose the station."""

    STEPS = (0, 3.7, 8.7, 14.4, 19.7, 25.4, 29.7, 33.8, 38.6, 43.4, 49.6)

    def __init__(self) -> None:
        self.at = 6
        self.wait = 0
        self.ceiling = len(self.STEPS) - 1

    def __call__(self, x: np.ndarray) -> float | None:
        """The new gain, or None to leave it."""
        if self.wait:
            self.wait -= 1
            return None
        size = np.maximum(np.abs(x.real), np.abs(x.imag))
        cut, used = float(np.mean(size > 0.985)), float(np.percentile(size[::8], 90))
        if cut > 0.03 and self.at > 0:
            self.ceiling = self.at - 1
            self.at -= 2 if cut > 0.15 and self.at > 1 else 1
        elif used < 0.2 and self.at < self.ceiling:
            self.at += 1
        else:
            self.wait = 10
            return None
        self.wait = 12                        # the old gain is still in the pipeline for a moment
        return self.STEPS[self.at]

    def again(self) -> None:
        self.ceiling, self.wait = len(self.STEPS) - 1, 8


class Radio(Tool):
    name_ = "radio"

    DEFAULTS = {"freq": 99_500_000, "mode": "wfm", "width": 0, "gain": "auto", "squelch": 0, "span": dsp.RATE}

    def __init__(self, settings: dict[str, Any]) -> None:
        super().__init__({**self.DEFAULTS, **settings})
        self.listeners: set[Listener] = set()
        self.center = 0
        self.gain_now = 20.0
        self.channel: dsp.Channel | None = None
        self.changed = True
        self.sound_out = None                 # APRS takes the sound from here

    @staticmethod
    def clean(value: dict[str, Any], now: dict[str, Any]) -> dict[str, Any]:
        new = dict(now)
        if "freq" in value:
            new["freq"] = round(number(value["freq"], LOWEST, HIGHEST, "freq"))
        if "mode" in value:
            if value["mode"] not in dsp.MODES:
                raise ValueError("unknown mode")
            if value["mode"] != new["mode"]:
                new["width"] = 0
            new["mode"] = value["mode"]
        if "width" in value:
            new["width"] = round(number(value["width"], 0, 250_000, "width"))
        if "gain" in value:
            new["gain"] = "auto" if value["gain"] == "auto" else number(value["gain"], 0, 50, "gain")
        if "squelch" in value:
            new["squelch"] = number(value["squelch"], 0, 60, "squelch")
        if "span" in value:
            if value["span"] not in SPANS:
                raise ValueError("unknown span")
            new["span"] = value["span"]
        return new

    def change(self, value: dict[str, Any]) -> None:
        with self.lock:
            self.settings = self.clean(value, self.settings)
            self.changed = True

    def follow(self) -> Listener:
        one = Listener()
        with self.lock:
            if len(self.listeners) >= MAX_LISTENERS:
                raise Problem("full")
            self.listeners.add(one)
            self.changed = True               # sends the settings to the new page
        return one

    def leave(self, one: Listener) -> None:
        with self.lock:
            self.listeners.discard(one)
        self.seen = time.monotonic()

    @staticmethod
    def frame(kind: int, data: bytes) -> bytes:
        """1: spectrum (centre and span as doubles, then POINTS bytes: half dB steps above -130 dB)
        2: sound (16 bit, 32 kHz, mono)   3: settings and signal strength as JSON"""
        return struct.pack("<BI", kind, len(data)) + data

    def send(self, data: bytes) -> None:
        for one in list(self.listeners):
            one.put(data)

    def _retune(self, tuner: Tuner, s: dict[str, Any]) -> None:
        """Moves the stick only when the wanted frequency is outside of what it already delivers."""
        edge = dsp.RATE * 0.44 - max(s["width"], dsp.MODES[s["mode"]][0]) / 2
        # Zoomed out, the picture stays where it is while the station moves in it.
        if abs(s["freq"] - self.center) > edge:
            # Beside the middle, where the stick adds a signal of its own.
            self.center = max(LOWEST, min(HIGHEST, s["freq"] + (200_000 if s["mode"] == "wfm" else 60_000)))
            tuner.tune(self.center)

    def view(self, s: dict[str, Any]) -> tuple[int, int]:
        """First bin and number of bins that are shown: all, or the part around the tuned frequency."""
        count = round(s["span"] / dsp.BIN_HZ)
        if count >= dsp.N:
            return -dsp.N // 2, dsp.N
        first = round((s["freq"] - self.center) / dsp.BIN_HZ) - count // 2
        return max(-dsp.N // 2, min(dsp.N // 2 - count, first)), count

    def work(self) -> None:
        tuner = Tuner(self.settings["freq"])
        blocks, auto = dsp.Blocks(), AutoGain()
        power, shown, parts, told = None, None, 0, 0.0
        sound: list[bytes] = []
        try:
            while not self.ending.is_set():
                if self.changed:
                    with self.lock:
                        self.changed, s = False, dict(self.settings)
                    before = self.center
                    self._retune(tuner, s)
                    if before != self.center:
                        auto.again()
                    kind = (s["mode"], s["width"])
                    if self.channel is None or kind != (self.channel.mode, self.channel.asked):
                        self.channel = dsp.Channel(s["mode"], s["width"])
                    want = auto.STEPS[auto.at] if s["gain"] == "auto" else s["gain"]
                    if want != self.gain_now or before != self.center:
                        self.gain_now = want
                        tuner.gain(want)
                    told = 0.0
                x = tuner.samples()
                if s["gain"] == "auto":
                    new = auto(x)
                    if new is not None:
                        self.gain_now = new
                        tuner.gain(new)
                spec = blocks.transform(x)
                offset = s["freq"] - self.center
                view = self.view(s)
                if view != shown:
                    power, shown, parts = None, view, 0
                p = dsp.spectrum_power(spec, *view)
                power = p if power is None else power + p
                parts += 1
                if parts == 4:                # about 10 lines a second
                    line = 10 * np.log10(dsp.to_points(power / parts) + 1e-16)
                    data = np.clip((line + 130) * 2, 0, 255).astype(np.uint8).tobytes()
                    span = view[1] * dsp.BIN_HZ
                    self.send(self.frame(1, struct.pack("<dd", self.center + view[0] * dsp.BIN_HZ + span / 2, span) + data))
                    power, parts = None, 0
                ch = self.channel
                ch.measure(spec, offset)
                audio = ch.sound(ch.baseband(spec, offset, blocks.count))
                if self.sound_out:
                    self.sound_out(audio)
                if s["squelch"] and ch.snr < s["squelch"]:
                    audio = np.zeros_like(audio)
                sound.append(dsp.pcm(audio))
                if len(sound) == 2:
                    self.send(self.frame(2, b"".join(sound)))
                    sound.clear()
                if time.monotonic() - told > 0.25:
                    told = time.monotonic()
                    self.send(self.frame(3, json.dumps({**s, "width": round(ch.width), "center": self.center, "gainNow": self.gain_now,
                                                       "level": round(ch.level, 1), "snr": round(max(0, ch.snr), 1)}).encode()))
        finally:
            tuner.close()

    def finish(self) -> None:
        self.send(self.frame(3, json.dumps({"stopped": True, "error": self.error}).encode()))
        for one in list(self.listeners):
            one.put(None)

    def watched(self) -> bool:
        return bool(self.listeners)


class Find(Tool):
    """Goes through the FM band in steps and keeps every channel with the 19 kHz tone of a station."""

    name_ = "find"
    STEP = 1_700_000
    BLOCKS = 64                               # 1.5 s at each step
    PILOT = 8                                 # dB; noise alone stays below 6

    def __init__(self, settings: dict[str, Any]) -> None:
        super().__init__(settings)
        self.found: list[dict[str, Any]] = []
        self.done = 0.0

    def work(self) -> None:
        centers = [c for c in range(88_300_000, 108_000_000, self.STEP)]
        tuner = Tuner(centers[0])
        auto = AutoGain()
        tuner.gain(auto.STEPS[auto.at])
        strengths: dict[int, tuple[float, float]] = {}
        channel = dsp.Channel("wfm", 150_000)
        try:
            for step, center in enumerate(centers):
                tuner.tune(center)
                tuner.catch_up()
                auto.again()
                auto.wait = 0
                for _ in range(80):                       # until the gain fits
                    new = auto(tuner.samples())
                    if new is not None:
                        tuner.gain(new)
                    elif auto.wait == 10:
                        break
                    if self.ending.is_set():
                        return
                first = math.ceil((center - self.STEP / 2) / 100_000) * 100_000
                freqs = [f for f in range(first, round(center + self.STEP / 2) + 1, 100_000) if 87_500_000 <= f <= 108_000_000]
                turns: dict[int, list[np.ndarray]] = {f: [] for f in freqs}
                levels = dict.fromkeys(freqs, 0.0)
                specs = []
                blocks = dsp.Blocks()
                for _ in range(self.BLOCKS):              # worked out afterwards so that no samples get lost
                    specs.append(blocks.transform(tuner.samples()))
                for count, spec in enumerate(specs[1:], 2):
                    for f in freqs:
                        y = channel.baseband(spec, f - center, count)
                        levels[f] += float(np.mean(np.abs(y) ** 2))
                        turns[f].append(channel.turns(y))
                for f in freqs:
                    pilot = dsp.pilot_strength(np.concatenate(turns[f]), channel.rate)
                    if pilot > strengths.get(f, (0, 0))[0]:
                        strengths[f] = (pilot, 10 * math.log10(levels[f] / self.BLOCKS + 1e-12))
                with self.lock:
                    self.found = self.choose(strengths)
                    self.done = (step + 1) / len(centers)
                if self.ending.is_set():
                    return
        finally:
            tuner.close()

    @classmethod
    def choose(cls, strengths: dict[int, tuple[float, float]]) -> list[dict[str, Any]]:
        """A strong station is also heard one channel beside it: keep the loudest of neighbours."""
        good = {f: v for f, v in strengths.items() if v[0] >= cls.PILOT}
        out = []
        for f, (pilot, level) in sorted(good.items()):
            if all(level >= good[n][1] for n in (f - 100_000, f + 100_000) if n in good):
                out.append({"freq": f, "pilot": round(pilot, 1), "level": round(level, 1)})
        return out

    def results(self) -> dict[str, Any]:
        with self.lock:
            return {"stations": self.found, "done": round(self.done, 3), "finished": self.done >= 1}


class Planes(Tool):
    name_ = "aircraft"

    def __init__(self, settings: dict[str, Any]) -> None:
        super().__init__(settings)
        self.data = sdr_adsb.Aircraft()

    def work(self) -> None:
        command = program("rtl_adsb")
        if not command:
            raise Problem("no-driver")
        gain = self.settings.get("gain", 44.5)
        for line in self.lines(command + ["-g", str(gain)]):
            with self.lock:
                self.data.add(line)

    def results(self) -> dict[str, Any]:
        with self.lock:
            return {"aircraft": self.data.listing(), "messages": self.data.messages}


class Sensors(Tool):
    """rtl_433 knows about 200 kinds of wireless sensors. It gets the samples from rtl_sdr, so it doesn't matter
    which driver Debian built it with."""

    name_ = "sensors"
    NOT_SHOWN = {"time", "model", "id", "channel", "mic", "mod", "freq", "freq1", "freq2", "rssi", "snr", "noise", "subtype"}

    def __init__(self, settings: dict[str, Any]) -> None:
        super().__init__(settings)
        self.found: dict[str, dict[str, Any]] = {}
        self.source: subprocess.Popen | None = None

    def work(self) -> None:
        reader, sdr = program("rtl_433"), program("rtl_sdr")
        if not sdr:
            raise Problem("no-driver")
        if not reader:
            raise Problem("no-rtl433")
        band = SENSOR_BANDS[self.settings["band"]]
        rate = 1_024_000 if band > 800_000_000 else 250_000
        self.source = start(sdr + ["-f", str(band), "-s", str(rate), "-g", str(self.settings.get("gain", 33.8)), "-"],
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        for line in self.lines(reader + ["-r", "cu8:-", "-s", str(rate), "-f", str(band), "-F", "json", "-M", "level"],
                               stdin=self.source.stdout):
            try:
                data = json.loads(line)
            except ValueError:
                continue
            if isinstance(data, dict) and data.get("model"):
                self.add(data)
        if not self.ending.is_set():
            raise Problem("lost")

    def add(self, data: dict[str, Any]) -> None:
        key = "/".join(str(data.get(k, "")) for k in ("model", "subtype", "id", "channel"))
        values = {str(k)[:40]: v if not isinstance(v, str) else v[:80] for k, v in data.items()
                  if k not in self.NOT_SHOWN and isinstance(v, (str, int, float))}
        with self.lock:
            one = self.found.setdefault(key, {"first": time.time(), "count": 0, "history": []})
            one.update(model=str(data["model"])[:60], id=str(data.get("id", ""))[:24], channel=str(data.get("channel", ""))[:12],
                       values=values, seen=time.time(), snr=data.get("snr"), count=one["count"] + 1)
            temp = data.get("temperature_C")
            if isinstance(temp, (int, float)):
                one["history"] = (one["history"] + [temp])[-60:]
            if len(self.found) > 200:
                del self.found[min(self.found, key=lambda k: self.found[k]["seen"])]

    def finish(self) -> None:
        stop(self.source)

    def end(self) -> None:
        self.ending.set()
        stop(self.source)
        super().end()

    def results(self) -> dict[str, Any]:
        now = time.time()
        with self.lock:
            return {"band": self.settings["band"], "sensors": [
                {**{k: v for k, v in one.items() if k not in ("first", "seen")}, "key": key, "age": round(now - one["seen"], 1)}
                for key, one in sorted(self.found.items(), key=lambda kv: -kv[1]["seen"])]}


class Aprs(Radio):
    """The radio on the APRS frequency, with multimon-ng listening to its sound."""

    name_ = "aprs"
    LINE = re.compile(r"^(?:APRS|AFSK1200): ?(.+)$")
    PLACE = re.compile(r"[!=/@](?:\d{6}[zh/])?(\d{2})(\d{2}\.\d{2})([NS])(.)(\d{3})(\d{2}\.\d{2})([EW])(.)(.*)", re.S)
    PACKED = re.compile(r"[!=/@](?:\d{6}[zh/])?([/\\A-Za-j])([!-{]{4})([!-{]{4})(.)(.{2})(.)(.*)", re.S)

    def __init__(self, settings: dict[str, Any]) -> None:
        super().__init__({"freq": APRS_BANDS[settings["band"]], "mode": "nfm", "gain": settings.get("gain", "auto")})
        self.band = settings["band"]
        self.heard: collections.deque[dict[str, Any]] = collections.deque(maxlen=200)
        self.total = 0

    def work(self) -> None:
        command = program("multimon-ng")
        if not command:
            raise Problem("no-multimon")
        self.child = start(command + ["-t", "raw", "-a", "AFSK1200", "-A", "-"],
                           stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        threading.Thread(target=self._read_lines, args=(self.child.stdout,), daemon=True).start()
        thin, pipe = dsp.Resampler(22050), self.child.stdin

        def out(audio: np.ndarray) -> None:
            try:
                pipe.write(dsp.pcm(thin(audio)))
                pipe.flush()
            except (OSError, ValueError):
                if not self.ending.is_set():
                    raise Problem("failed") from None
        self.sound_out = out
        super().work()

    def _read_lines(self, pipe: Any) -> None:
        for raw in _safe(pipe):
            match = self.LINE.match(raw.decode("utf-8", "replace").strip())
            if match:
                self.packet(match.group(1))

    def packet(self, text: str) -> None:
        one = self.read(text)
        if one:
            with self.lock:
                self.total += 1
                self.heard.appendleft({**one, "at": time.time()})

    @classmethod
    def read(cls, text: str) -> dict[str, Any] | None:
        """A packet such as  DL1ABC-9>APRS,WIDE1-1:!5230.00N/01324.00E>on the way"""
        head, _, body = text.partition(":")
        call, _, path = head.partition(">")
        if not re.fullmatch(r"[A-Z0-9]{1,9}(-[0-9A-Z]{1,2})?", call) or not body:
            return None
        one: dict[str, Any] = {"call": call, "path": path[:120], "kind": "other", "text": body[:200]}
        if body[0] == ":" and body[10:11] == ":":
            one.update(kind="message", to=body[1:10].strip(), text=body[11:].split("{")[0][:200])
        elif body[0] == ">":
            one.update(kind="status", text=re.sub(r"^\d{6}z", "", body[1:])[:200])
        elif body[0] in "!=/@":
            m = cls.PLACE.match(body)
            if m:
                lat = int(m[1]) + float(m[2]) / 60
                lon = int(m[5]) + float(m[6]) / 60
                symbol, rest = m[4] + m[8], m[9]
            else:
                m = cls.PACKED.match(body)
                if not m:
                    return one
                lat = 90 - cls.base91(m[2]) / 380926
                lon = 180 - cls.base91(m[3]) / 190463
                lon, symbol, rest = -lon, m[1] + m[4], m[7]
            if m.re is cls.PLACE:
                lat, lon = lat * (-1 if m[3] == "S" else 1), lon * (-1 if m[7] == "W" else 1)
            if abs(lat) <= 90 and abs(lon) <= 180:
                one.update(kind="weather" if symbol[1] == "_" else "position", lat=round(lat, 5), lon=round(lon, 5),
                           symbol=symbol, text=rest.strip()[:200])
        return one

    @staticmethod
    def base91(text: str) -> int:
        value = 0
        for char in text:
            value = value * 91 + ord(char) - 33
        return value

    def results(self) -> dict[str, Any]:
        now = time.time()
        with self.lock:
            return {"band": self.band, "total": self.total,
                    "snr": round(max(0, self.channel.snr), 1) if self.channel else 0,
                    "heard": [{**{k: v for k, v in h.items() if k != "at"}, "age": round(now - h["at"], 1)} for h in self.heard]}


class Scan(Tool):
    """Measures a range once with a fixed gain, so that two measurements can be compared."""

    name_ = "scan"
    POINTS = 1200

    def __init__(self, settings: dict[str, Any]) -> None:
        super().__init__(settings)
        self.done = 0.0
        self.result: dict[str, Any] | None = None

    @staticmethod
    def clean(value: dict[str, Any]) -> dict[str, Any]:
        low = round(number(value.get("from"), LOWEST, HIGHEST, "from"))
        high = round(number(value.get("to"), LOWEST, HIGHEST, "to"))
        if high - low < 200_000:
            raise ValueError("the range must be at least 200 kHz wide")
        return {"from": low, "to": high, "gain": number(value.get("gain", 19.7), 0, 50, "gain")}

    def work(self) -> None:
        command = program("rtl_power")
        if not command:
            raise Problem("no-driver")
        low, high = self.settings["from"], self.settings["to"]
        width = high - low
        step = max(1000, min(100_000, width // self.POINTS))
        seconds = 4 if width < 30_000_000 else 1     # a whole round is always finished
        rows: list[tuple[float, float, np.ndarray]] = []
        for line in self.lines(command + ["-f", f"{low}:{high}:{step}", "-i", str(seconds), "-g", str(self.settings["gain"]), "-c", "25%", "-1", "-"]):
            cells = line.split(",")
            try:
                start_hz, bin_hz = float(cells[2]), float(cells[4])
                values = np.array([float(c) for c in cells[6:]])
            except (ValueError, IndexError):
                continue
            # rtl_power repeats the last value at the end of a row
            rows.append((start_hz, bin_hz, values[:-1] if len(values) > 1 else values))
            self.done = min(0.99, (start_hz + bin_hz * len(values) - low) / width)
        if self.ending.is_set():
            return
        if not rows:
            raise Problem("lost")
        freqs = np.concatenate([s + b * (np.arange(len(v)) + 0.5) for s, b, v in rows])
        power = np.concatenate([v for _, _, v in rows])
        good = np.isfinite(power) & (freqs >= low) & (freqs <= high)
        self.result = self.summary(freqs[good], power[good], self.settings)
        self.done = 1.0

    @classmethod
    def summary(cls, freqs: np.ndarray, power: np.ndarray, settings: dict[str, Any]) -> dict[str, Any]:
        low, high = settings["from"], settings["to"]
        points = min(cls.POINTS, max(1, len(freqs)))
        place = np.clip(((freqs - low) / (high - low) * points).astype(int), 0, points - 1)
        most = np.full(points, -np.inf)
        np.maximum.at(most, place, power)
        for i in np.flatnonzero(~np.isfinite(most)):  # a point between two measured ones
            near = np.abs(freqs - (low + (i + 0.5) * (high - low) / points)).argmin()
            most[i] = power[near]
        # What stands out: higher than its neighbourhood, and the highest within it
        order = np.argsort(freqs)
        f, p = freqs[order], power[order]
        half = max(3, min(150, len(p) // 12))
        padded = np.pad(p, half, mode="edge")
        around = np.lib.stride_tricks.sliding_window_view(padded, 2 * half + 1)
        floor = np.median(around, 1)
        near = np.lib.stride_tricks.sliding_window_view(np.pad(p, 3, mode="edge"), 7).max(1)
        peaks = [i for i in np.flatnonzero((p - floor > 8) & (p >= near))]
        peaks.sort(key=lambda i: floor[i] - p[i])
        apart, best = max(10_000, (high - low) / 300), []
        for i in peaks:
            if all(abs(f[i] - f[j]) >= apart for j in best):
                best.append(i)
            if len(best) == 25:
                break
        return {**settings, "at": time.time(), "values": [round(float(v), 1) for v in most],
                "median": round(float(np.median(p)), 2), "mean": round(float(10 * np.log10(np.mean(10 ** (p / 10)))), 2),
                "peaks": [{"freq": round(float(f[i])), "over": round(float(p[i] - floor[i]), 1)} for i in sorted(best)]}

    def results(self) -> dict[str, Any]:
        return {"done": round(self.done, 3), "finished": self.result is not None, "scan": self.result}


class Manager:
    """Switches between the tools and keeps the saved channels."""

    def __init__(self) -> None:
        self.lock = threading.RLock()
        self.tool: Tool | None = None
        self.last: dict[str, dict[str, Any]] = {}     # results of finished tools, until the service restarts
        self.radio: dict[str, Any] = {}
        self.channels: list[dict[str, Any]] = []
        self.reference: dict[str, Any] | None = None
        try:
            saved = json.loads((STATE_DIR / "radio.json").read_text(encoding="utf-8"))
            self.channels = self.clean_channels(saved.get("channels"))
            self.radio = Radio.clean(saved.get("radio", {}), Radio.DEFAULTS)
            self.reference = saved.get("reference")
        except (OSError, ValueError, AttributeError, TypeError):
            pass
        threading.Thread(target=self._watch, daemon=True).start()

    @staticmethod
    def clean_channels(value: Any) -> list[dict[str, Any]]:
        if not isinstance(value, list) or len(value) > MAX_CHANNELS:
            raise ValueError(f"channels must be a list of at most {MAX_CHANNELS}")
        out = []
        for one in value:
            if not isinstance(one, dict) or one.get("mode") not in dsp.MODES:
                raise ValueError("a channel needs a name, freq and mode")
            name = " ".join(str(one.get("name", "")).split())[:40]
            out.append({"name": name, "freq": round(number(one.get("freq"), LOWEST, HIGHEST, "freq")), "mode": one["mode"]})
        return out

    def save(self) -> None:
        try:
            STATE_DIR.mkdir(parents=True, exist_ok=True)
            tmp = STATE_DIR / "radio.json.tmp"
            tmp.write_text(json.dumps({"channels": self.channels, "radio": self.radio, "reference": self.reference}), encoding="utf-8")
            os.replace(tmp, STATE_DIR / "radio.json")
        except OSError as exc:
            print(f"could not save: {exc}", file=sys.stderr, flush=True)

    def _watch(self) -> None:
        """Switches the stick off when no page needs it any more."""
        while True:
            time.sleep(2)
            with self.lock:
                t = self.tool
                if t is None:
                    continue
                if isinstance(t, Radio) and t.watched():
                    t.seen = time.monotonic()
                if t.is_alive() and time.monotonic() - t.seen > IDLE_STOP:
                    self.off()

    def off(self) -> None:
        with self.lock:
            t, self.tool = self.tool, None
            if not t:
                return
            t.end()
            self.last[t.name_] = t.results()
            if t.name_ == "radio":
                self.radio = dict(t.settings)
                self.save()

    def run(self, value: dict[str, Any]) -> None:
        name = value.get("tool")
        if name == "off":
            self.off()
            return
        if name not in TOOLS:
            raise ValueError("unknown tool")
        # Everything is checked before the running tool is stopped.
        if name == "radio":
            settings = Radio.clean(value, {**Radio.DEFAULTS, **self.radio})
        elif name == "scan":
            settings = Scan.clean(value)
        else:
            settings = {}
            if name in ("sensors", "aprs"):
                bands = SENSOR_BANDS if name == "sensors" else APRS_BANDS
                settings["band"] = str(value.get("band", next(iter(bands))))
                if settings["band"] not in bands:
                    raise ValueError("unknown band")
            if value.get("gain") not in (None, "auto"):
                settings["gain"] = number(value["gain"], 0, 50, "gain")
        with self.lock:
            t = self.tool
            if name == "radio" and t and t.name_ == "radio" and t.is_alive():
                t.seen = time.monotonic()
                t.change(value)
                return
            stick = find_stick()
            if not stick:
                raise Problem("no-stick")
            if stick["tv"]:
                raise Problem("tv-driver")
            self.off()
            made = {"radio": Radio, "find": Find, "aircraft": Planes, "sensors": Sensors, "aprs": Aprs, "scan": Scan}[name](settings)
            self.tool = made
            made.start()

    def keep_reference(self, on: bool) -> None:
        with self.lock:
            scan = self.results("scan").get("scan")
            if on and not scan:
                raise Problem("no-scan")
            self.reference = scan if on else None
            self.save()

    def status(self) -> dict[str, Any]:
        with self.lock:
            t, stick = self.tool, find_stick()
            return {"ok": True, "version": VERSION, "stick": stick, "channels": self.channels,
                    "programs": {"driver": program("rtl_tcp") is not None, "sensors": program("rtl_433") is not None,
                                 "aprs": program("multimon-ng") is not None},
                    "tool": t.name_ if t and t.is_alive() else None, "error": t.error if t else "",
                    "failed": t.name_ if t and t.error else None,
                    "settings": t.settings if t else {}, "radio": {**Radio.DEFAULTS, **self.radio},
                    "bands": {"sensors": list(SENSOR_BANDS), "aprs": list(APRS_BANDS)}}

    def results(self, name: str) -> dict[str, Any]:
        with self.lock:
            t = self.tool
            if t and t.name_ == name:
                t.seen = time.monotonic()
                out = {"running": t.is_alive(), "error": t.error, **t.results()}
            else:
                out = {"running": False, "error": "", **self.last.get(name, {})}
            if name == "scan":
                out["reference"] = self.reference
            return out

    def follow(self) -> tuple[Radio, Listener]:
        with self.lock:
            if not isinstance(self.tool, Radio) or not self.tool.is_alive():
                raise Problem("not-running")
            return self.tool, self.tool.follow()


class Handler(BaseHTTPRequestHandler):
    server_version = "BothySDR/" + VERSION
    protocol_version = "HTTP/1.1"
    timeout = 30

    def log_message(self, fmt: str, *args: Any) -> None:
        pass

    def end_json(self, value: Any, code: int = 200) -> None:
        data = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        url = urlsplit(self.path)
        manager = self.server.manager
        if url.path == "/api/status":
            self.end_json(manager.status())
        elif url.path == "/api/results":
            name = parse_qs(url.query).get("tool", [""])[0]
            if name not in TOOLS:
                self.end_json({"ok": False, "error": "unknown tool"}, 400)
                return
            self.end_json({"ok": True, **manager.results(name)})
        elif url.path == "/api/stream":
            self.stream()
        else:
            self.end_json({"ok": False, "error": "not found"}, 404)

    def stream(self) -> None:
        try:
            radio, listener = self.server.manager.follow()
        except Problem as problem:
            self.end_json({"ok": False, "error": str(problem)}, 409)
            return
        self.close_connection = True
        try:
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Accel-Buffering", "no")
            self.send_header("Connection", "close")
            self.end_headers()
            while True:
                data = listener.queue.get(timeout=15)
                if data is None:
                    return
                self.wfile.write(data)
        except (OSError, queue.Empty):
            pass
        finally:
            radio.leave(listener)

    def do_POST(self) -> None:
        manager = self.server.manager
        try:
            size = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            size = -1
        if not 0 <= size <= MAX_BODY:
            self.close_connection = True
            self.end_json({"ok": False, "error": "too large"}, 413)
            return
        body = self.rfile.read(size)
        if self.headers.get("X-Bothy-SDR") != "1":
            self.end_json({"ok": False, "error": "missing header"}, 403)
            return
        try:
            value = json.loads(body or b"{}")
            if not isinstance(value, dict):
                raise ValueError("the body must be an object")
            if self.path == "/api/run":
                manager.run(value)
            elif self.path == "/api/channels":
                channels = manager.clean_channels(value.get("channels"))
                with manager.lock:
                    manager.channels = channels
                    manager.save()
            elif self.path == "/api/reference":
                manager.keep_reference(value.get("keep") is True)
            else:
                self.end_json({"ok": False, "error": "not found"}, 404)
                return
        except Problem as problem:
            self.end_json({"ok": False, "error": str(problem)}, 409)
        except ValueError as exc:
            self.end_json({"ok": False, "error": "invalid", "detail": str(exc)[:200]}, 400)
        else:
            self.end_json(manager.status())


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address: tuple[str, int]) -> None:
        super().__init__(address, Handler)
        self.manager = Manager()

    def handle_error(self, request: Any, client_address: Any) -> None:
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)):
            super().handle_error(request, client_address)


def main() -> None:
    server = Server((HOST, PORT))

    def leave(*_: Any) -> None:
        threading.Thread(target=server.shutdown, daemon=True).start()
    signal.signal(signal.SIGTERM, leave)
    signal.signal(signal.SIGINT, leave)
    print(f"Bothy Radio {VERSION} on {HOST}:{PORT}", flush=True)
    server.serve_forever()
    server.manager.off()


if __name__ == "__main__":
    main()
