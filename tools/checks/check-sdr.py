#!/usr/bin/env python3
"""Checks the Radio service (services/sdr) with stand-ins for the stick's programs (stand-in-radio/).

Known ADS-B and APRS messages are read correctly; every kind of sound comes out with the right tone; the service
switches between tools, finds the made-up FM stations, refuses nonsense and switches the stick off when nobody is there.
"""
import http.client
import json
import os
import struct
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
SERVICE = HERE.parents[1] / "services" / "sdr"
STAND_IN = HERE / "stand-in-radio"
sys.path[:0] = [str(SERVICE), str(STAND_IN)]
import adsb_encode  # noqa: E402
import sdr_adsb  # noqa: E402
import sdr_dsp as dsp  # noqa: E402
import sdr_server  # noqa: E402

failed = 0


def check(name, ok, detail=""):
    global failed
    failed += not ok
    print(f"  {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail and not ok else ""), flush=True)


def tone(x, rate=dsp.AUDIO_RATE):
    """Strongest frequency and how much of the sound it is."""
    p = np.abs(np.fft.rfft(x * np.hanning(len(x)))) ** 2
    p[:int(40 * len(x) / rate)] = 0
    i = int(p.argmax())
    return i * rate / len(x), float(p[max(0, i - 4):i + 5].sum() / p.sum())


def listen(mode, offset, make, width=0, noise=.002, seconds=1.2):
    """Sends a made-up signal through the whole chain; the sound without its first moments."""
    blocks, ch, out = dsp.Blocks(), dsp.Channel(mode, width), []
    rng = np.random.default_rng(2)
    for i in range(int(seconds * dsp.RATE / dsp.HOP)):
        t = (i * dsp.HOP + np.arange(dsp.HOP)) / dsp.RATE
        x = make(t) * np.exp(2j * np.pi * (offset * t % 1)) + noise * (rng.standard_normal(dsp.HOP) + 1j * rng.standard_normal(dsp.HOP))
        spec = blocks.transform(x.astype(np.complex64))
        ch.measure(spec, offset)
        out.append(ch.sound(ch.baseband(spec, offset, blocks.count)))
    return np.concatenate(out[8:]), ch


print("Aircraft messages")
a = sdr_adsb.Aircraft()
for line in ("*8D4840D6202CC371C32CE0576098;", "*8D40621D58C382D690C8AC2863A7;", "*8D40621D58C386435CC412692AD6;", "*8D485020994409940838175B284F;"):
    a.add(line, 1000.0)
p = {x["icao"]: x for x in a.listing(1001.0)}
check("name KLM1023", p.get("4840D6", {}).get("flight") == "KLM1023", p)
one = p.get("40621D", {})
check("height 38000 ft", one.get("alt") == 38000, one)
check("position 52.2658, 3.9389", abs(one.get("lat", 0) - 52.26578) < 1e-4 and abs(one.get("lon", 0) - 3.93891) < 2e-3, one)
one = p.get("485020", {})
check("speed 159 kn, track 183, sinking 832 ft/min", (one.get("speed"), one.get("track"), one.get("climb")) == (159, 183, -832), one)
check("a damaged message is dropped", not a.add("*8D4840D6202CC371C32CE0576099;") and a.damaged == 1)
worst = 0
for lat, lon in ((52.52, 13.4), (-33.9, 151.2), (40.6, -73.8), (0.4, -0.2), (-54.8, -68.3), (69.7, 18.9)):
    b = sdr_adsb.Aircraft()
    b.add(adsb_encode.place(0xABCDEF, lat, lon, 12000, 0), 1.0)
    b.add(adsb_encode.place(0xABCDEF, lat, lon, 12000, 1), 1.5)
    got = b.listing(2.0)[0]
    worst = max(worst, sdr_adsb.distance(lat, lon, got.get("lat", 0), got.get("lon", 0)))
check("positions around the world, within 20 m", worst < .02, f"{worst:.3f} km")
check("an aircraft leaves the list after 5 minutes", not b.listing(400.0))

print("APRS packets")
read = sdr_server.Aprs.read
one = read("DL1ABC-9>APRS,WIDE1-1:!5231.20N/01324.60W>on the way")
check("position", one and one["kind"] == "position" and abs(one["lat"] - 52.52) < 1e-4 and abs(one["lon"] + 13.41) < 1e-4 and one["text"] == "on the way", one)
one = read("N0CALL>APRS:=/5L!!<*e7>7P[ packed")
check("packed position (example from the standard)", one and abs(one.get("lat", 0) - 49.5) < 1e-3 and abs(one.get("lon", 0) + 72.75) < 1e-3, one)
one = read("DB0XYZ>APZ19:@201830z5228.90N/01330.10E_225/004g009t041")
check("weather station", one and one["kind"] == "weather", one)
one = read("DO2DEF-7>APDR16::DL1ABC-9 :All well{12")
check("message", one and (one["kind"], one["to"], one["text"]) == ("message", "DL1ABC-9", "All well"), one)
check("rubbish is ignored", read("hello") is None and read("<script>>x:y") is None)

print("Sound")
fm = lambda dev, hz: lambda t: .1 * np.exp(-1j * dev / hz * np.cos(2 * np.pi * hz * t))  # noqa: E731
for title, mode, make, want in (
        ("FM radio", "wfm", fm(45e3, 1000), 1000), ("walkie-talkie FM", "nfm", fm(2500, 1000), 1000),
        ("AM", "am", lambda t: .1 * (1 + .5 * np.sin(2 * np.pi * 700 * t)), 700),
        ("SSB, upper", "usb", lambda t: .1 * np.exp(2j * np.pi * 1200 * t), 1200),
        ("SSB, lower", "lsb", lambda t: .1 * np.exp(-2j * np.pi * 1200 * t), 1200)):
    for offset in (-612_345.0, 200_000.0):
        sound, ch = listen(mode, offset, make)
        hz, part = tone(sound)
        check(f"{title} at {offset / 1000:+.0f} kHz", abs(hz - want) < 20 and part > .9 and .02 < np.abs(sound).max() <= 1 and ch.snr > 15,
              f"{hz:.0f} Hz, {part:.0%}, loudest {np.abs(sound).max():.2f}, {ch.snr:.0f} dB")
check("only noise has no signal strength", listen("nfm", 1e5, lambda t: 0 * t)[1].snr < 4)
check("a station beside the channel isn't heard", listen("nfm", 1e5, lambda t: .1 * np.exp(2j * np.pi * 25e3 * t))[1].snr < 4)
thin, parts = dsp.Resampler(22050), []
for i in range(0, 32000, 768):
    parts.append(thin(np.sin(2 * np.pi * 1700 * np.arange(i, min(i + 768, 32000)) / 32000)))
hz, part = tone(np.concatenate(parts), 22050)
check("sound for the APRS decoder keeps its pitch", abs(hz - 1700) < 3 and part > .98, f"{hz:.0f} Hz {part:.0%}")

print("Installed")
ROOT = HERE.parents[1]
read_file = lambda name: (ROOT / name).read_text(encoding="utf-8")  # noqa: E731
files = read_file("install/files.tsv")
check("every file is installed", all(str(p.relative_to(ROOT)).replace(os.sep, "/") + "\t" in files
                                     for folder in ("services/sdr", "web/radio") for p in (ROOT / folder).rglob("*") if p.is_file() and "__pycache__" not in p.parts))
check("the service is enabled, and goes off with the app", "bothy-sdr.service\n" in read_file("install/units.txt") and '"radio": ("Radio", "Radio", ["bothy-sdr.service"])' in read_file("services/common/bothy_apps.py"))
check("nginx passes the same port on", f"127.0.0.1:{sdr_server.PORT}/api/" in read_file("services/sdr/nginx/bothy-sdr-v1.conf") and "bothy-sdr-v1.conf;" in read_file("nginx/bothy-main.conf"))
check("saved channels are in backups", '"/var/lib/bothy-sdr",' in read_file("services/backup/bin/bothy-backup") and "NOTES, RADIO)" in read_file("services/backup/bin/bothy-backup-center"))

print("The service")
folder = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
PORT = 18112
env = {**os.environ, "BOTHY_SDR_PORT": str(PORT), "BOTHY_SDR_TCP_PORT": "18794", "BOTHY_SDR_BIN": str(STAND_IN), "BOTHY_SDR_STICK": "Stand-in",
       "STATE_DIRECTORY": folder.name, "PYTHONDONTWRITEBYTECODE": "1"}


def serve(**more):
    process = subprocess.Popen([sys.executable, str(SERVICE / "sdr_server.py")], env={**env, **more})
    for _ in range(100):
        try:
            ask("GET", "/api/status")
            return process
        except OSError:
            time.sleep(.1)
    raise SystemExit("the service did not start")


def ask(method, path, value=None, header=True):
    c = http.client.HTTPConnection("127.0.0.1", PORT, timeout=20)
    c.request(method, path, None if value is None else json.dumps(value), {"X-Bothy-SDR": "1"} if header else {})
    r = c.getresponse()
    return r.status, json.loads(r.read())


def wait(tool, ok, seconds=30):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        data = ask("GET", f"/api/results?tool={tool}")[1]
        if ok(data):
            return data
        time.sleep(.3)
    return data


def stream(seconds):
    c = http.client.HTTPConnection("127.0.0.1", PORT, timeout=10)
    c.request("GET", "/api/stream")
    r = c.getresponse()
    if r.status != 200:
        return r.status, {}
    got, end = {1: [], 2: [], 3: []}, time.monotonic() + seconds
    while time.monotonic() < end:
        kind, size = struct.unpack("<BI", r.read(5))
        got[kind].append(r.read(size))
    c.close()
    return 200, got


process = serve()
try:
    check("nothing runs at first", ask("GET", "/api/status")[1]["tool"] is None)
    check("no stream without the radio", stream(1)[0] == 409)
    check("a change without the header is refused", ask("POST", "/api/run", {"tool": "radio"}, header=False)[0] == 403)
    for bad in ({"tool": "send"}, {"tool": "radio", "freq": 5}, {"tool": "radio", "mode": "x"}, {"tool": "radio", "freq": True},
                {"tool": "scan", "from": 100e6, "to": 100e6}, {"tool": "sensors", "band": "1; rm"}, {"tool": "aprs", "gain": "x"}):
        check(f"refused: {bad}", ask("POST", "/api/run", bad)[0] == 400)
    ask("POST", "/api/run", {"tool": "radio", "freq": 93_000_000, "mode": "wfm"})
    time.sleep(1)
    code, got = stream(4)
    sound = np.frombuffer(b"".join(got.get(2, [])), "<i2") / 32768
    hz, part = tone(sound[len(sound) // 2:])
    info = json.loads(got[3][-1])
    check("sound of 93.0 MHz", abs(hz - 660) < 15 and part > .8, f"{hz:.0f} Hz, {part:.0%}")
    check("the sound keeps up", len(sound) / dsp.AUDIO_RATE > 3, f"{len(sound) / dsp.AUDIO_RATE:.1f} of 4 s")
    check("signal strength", info["snr"] > 15, info)
    center, span = struct.unpack("<dd", got[1][-1][:16])
    line = np.frombuffer(got[1][-1][16:], np.uint8)
    at = center - span / 2 + (np.argmax(np.convolve(line.astype(float), np.ones(60) / 60, "same")) + .5) * span / len(line)
    check("the station is in the right place in the spectrum", len(line) == dsp.POINTS and abs(at - 93e6) < 60e3, f"{at / 1e6:.3f} MHz")
    ask("POST", "/api/run", {"tool": "radio", "freq": 446_006_250, "mode": "nfm", "span": 128_000})
    time.sleep(1.5)
    code, got = stream(2)
    hz, part = tone(np.frombuffer(b"".join(got[2]), "<i2") / 32768)
    check("tuned to a walkie-talkie on another band", abs(hz - 1000) < 15 and part > .8, f"{hz:.0f} Hz, {part:.0%}")
    check("zoomed in", abs(struct.unpack("<dd", got[1][-1][:16])[1] - 128_000) < 1)
    ask("POST", "/api/run", {"tool": "find"})
    data = wait("find", lambda d: d.get("finished") or d["error"], 90)
    check("finds exactly the four FM stations", [s["freq"] for s in data["stations"]] == [89_200_000, 93_000_000, 98_400_000, 104_700_000], data)
    ask("POST", "/api/run", {"tool": "aircraft"})
    data = wait("aircraft", lambda d: len(d.get("aircraft", [])) == 5 and all("lat" in x for x in d["aircraft"]))
    check("aircraft", len(data["aircraft"]) == 5 and {"DLH4AB", "SWR96W"} <= {x.get("flight") for x in data["aircraft"]}, data)
    ask("POST", "/api/run", {"tool": "sensors", "band": "868.3"})
    data = wait("sensors", lambda d: len(d.get("sensors", [])) == 3)
    check("sensors", len(data["sensors"]) == 3 and any(s["values"].get("temperature_C") for s in data["sensors"]), data)
    ask("POST", "/api/run", {"tool": "aprs"})
    data = wait("aprs", lambda d: d.get("total", 0) >= 5)
    check("APRS packets", {h["kind"] for h in data.get("heard", [])} >= {"position", "weather", "message", "status"}, data)
    ask("POST", "/api/run", {"tool": "scan", "from": 87.5e6, "to": 108e6})
    data = wait("scan", lambda d: d.get("finished"))
    peaks = [round(x["freq"] / 1e5) for x in (data.get("scan") or {}).get("peaks", [])]
    check("scan finds the signals", {892, 930, 984, 1047} <= set(peaks) and len(peaks) < 8, peaks)
    ask("POST", "/api/reference", {"keep": True})
    channels = [{"name": "  Home  ", "freq": 93_000_000, "mode": "wfm"}]
    check("channels are saved", ask("POST", "/api/channels", {"channels": channels})[1]["channels"][0]["name"] == "Home")
    check("a wrong channel is refused", ask("POST", "/api/channels", {"channels": [{"freq": 1, "mode": "wfm"}]})[0] == 400)
    ask("POST", "/api/run", {"tool": "radio"})
    time.sleep(1)
    began = time.monotonic()
    while ask("GET", "/api/status")[1]["tool"] and time.monotonic() - began < 40:
        time.sleep(1)
    check("the stick is switched off when nobody is there", 15 < time.monotonic() - began < 35, f"{time.monotonic() - began:.0f} s")
    process.terminate()
    process.wait(10)
    process = serve()
    state = ask("GET", "/api/status")[1]
    check("channels and frequency survive a restart", state["channels"][0]["name"] == "Home" and state["radio"]["freq"] == 446_006_250, state)
    check("the measurement to compare with survives too", ask("GET", "/api/results?tool=scan")[1]["reference"] is not None)
    process.terminate()
    process.wait(10)
    process = serve(BOTHY_SDR_STICK="", BOTHY_SDR_USB=folder.name)
    check("without a stick the page is told", ask("POST", "/api/run", {"tool": "radio"}) == (409, {"ok": False, "error": "no-stick"}))
finally:
    process.terminate()
    process.wait(10)
    folder.cleanup()
print("All good." if not failed else f"{failed} failed.")
sys.exit(bool(failed))
