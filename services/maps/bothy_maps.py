"""Offline map library with one background download per device."""
import hmac
import json
import os
import re
import shutil
import stat
import subprocess
import tempfile
import threading
import time
import urllib.error
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import bothy_conf
import bothy_content as content

ZOOMS = (9, 12, 13, 15)
# Download extents are rectangles, rounded out from Natural Earth 1:50m country outlines
# (v5.1.2), with selected mainland and small-state extents. Cap wide extracts on small devices.
COUNTRIES = {
    "albania": ("AL", (19.2, 39.6, 21.1, 42.7), 15),
    "andorra": ("AD", (1.4, 42.4, 1.9, 42.7), 15),
    "australia": ("AU", (112.8, -43.8, 153.8, -10.5), 13),
    "bosnia-and-herzegovina": ("BA", (15.7, 42.5, 19.7, 45.3), 15),
    "brazil": ("BR", (-74.1, -33.8, -34.7, 5.3), 13),
    "bulgaria": ("BG", (22.3, 41.2, 28.7, 44.3), 15),
    "canada": ("CA", (-141.1, 41.6, -52.6, 83.2), 13),
    "croatia": ("HR", (13.4, 42.4, 19.5, 46.6), 15),
    "cyprus": ("CY", (32.2, 34.5, 34.1, 35.3), 15),
    "estonia": ("EE", (21.8, 57.5, 28.2, 59.7), 15),
    "finland": ("FI", (20.6, 59.7, 31.6, 70.1), 15),
    "georgia": ("GE", (39.9, 41.0, 46.7, 43.6), 15),
    "greece": ("GR", (19.6, 34.9, 28.3, 41.8), 15),
    "hungary": ("HU", (16.0, 45.7, 22.9, 48.6), 15),
    "iceland": ("IS", (-24.5, 63.3, -13.5, 66.6), 15),
    "india": ("IN", (68.1, 6.7, 97.4, 35.6), 13),
    "japan": ("JP", (123.6, 24.2, 145.9, 45.6), 15),
    "kosovo": ("XK", (20.0, 41.8, 21.8, 43.3), 15),
    "latvia": ("LV", (20.9, 55.6, 28.3, 58.1), 15),
    "liechtenstein": ("LI", (9.4, 47.0, 9.7, 47.3), 15),
    "lithuania": ("LT", (20.8, 53.8, 26.8, 56.5), 15),
    "luxembourg": ("LU", (5.7, 49.4, 6.6, 50.2), 15),
    "malta": ("MT", (14.1, 35.8, 14.6, 36.1), 15),
    "mexico": ("MX", (-118.5, 14.5, -86.6, 32.8), 15),
    "moldova": ("MD", (26.5, 45.4, 30.2, 48.5), 15),
    "monaco": ("MC", (7.3, 43.6, 7.6, 43.9), 15),
    "montenegro": ("ME", (18.4, 41.8, 20.4, 43.6), 15),
    "morocco": ("MA", (-13.3, 27.5, -0.9, 36.1), 15),
    "new-zealand-main-islands": ("NZ", (166.4, -47.3, 178.6, -34.4), 15),
    "north-macedonia": ("MK", (20.4, 40.8, 23.1, 42.4), 15),
    "norway-mainland": ("NO", (4.7, 58.0, 31.0, 71.2), 13),
    "portugal": ("PT", (-31.4, 32.6, -6.1, 42.2), 15),
    "romania": ("RO", (20.2, 43.6, 29.8, 48.3), 15),
    "san-marino": ("SM", (12.3, 43.8, 12.6, 44.1), 15),
    "serbia": ("RS", (18.8, 42.2, 23.0, 46.2), 15),
    "slovakia": ("SK", (16.8, 47.7, 22.6, 49.7), 15),
    "slovenia": ("SI", (13.3, 45.4, 16.6, 46.9), 15),
    "south-africa": ("ZA", (16.4, -34.9, 33.0, -22.1), 15),
    "south-korea": ("KR", (125.9, 33.1, 131.0, 38.7), 15),
    "sweden": ("SE", (11.1, 55.3, 24.2, 69.1), 15),
    "taiwan": ("TW", (118.2, 21.9, 122.0, 25.3), 15),
    "turkey": ("TR", (25.6, 35.8, 44.9, 42.2), 15),
    "ukraine": ("UA", (22.1, 45.2, 40.2, 52.4), 15),
    "united-states-mainland": ("US", (-124.8, 24.5, -66.9, 49.4), 13),
    "vatican-city": ("VA", (12.4, 41.8, 12.6, 42.0), 15),
}
REGION_BOXES = {**content.REGIONS, **{key: value[1] for key, value in COUNTRIES.items()},
                "europe": (-31.5, 34.3, 68.5, 81.9)}
REGION_CODES = {key: value[0] for key, value in COUNTRIES.items()}
ZOOM_LIMITS = {key: value[2] for key, value in COUNTRIES.items() if value[2] < ZOOMS[-1]}
ZOOM_LIMITS["europe"] = 12
FOLDER = Path(bothy_conf.content("maps", "pmtiles"))
STAGING = FOLDER / ".bothy-download"
CACHE = Path(os.environ.get("CACHE_DIRECTORY", "/var/cache/bothy-maps"))
TOKEN = os.environ.get("BOTHY_GATEWAY_TOKEN", "")
ACTIVE = {"preparing", "estimating", "downloading", "cancelling"}
SIZE_RE = re.compile(r"archive size of\s+(\d+(?:\.\d+)?)\s*([kMGT]?B)\b", re.IGNORECASE)
UNITS = {"b": 1, "kb": 10**3, "mb": 10**6, "gb": 10**9, "tb": 10**12}


class RequestError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


class Cancelled(Exception):
    pass


def valid_name(name):
    return (isinstance(name, str) and 0 < len(name) <= 255 and not name.startswith(".")
            and name.lower().endswith(".pmtiles") and all(c not in "/\\" and ord(c) >= 32 for c in name))


def archive_info(path):
    try:
        with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as stream:
            info = os.fstat(stream.fileno())
            if stat.S_ISREG(info.st_mode) and info.st_size >= 127 and stream.read(8) == b"PMTiles\x03":
                return info
    except OSError:
        pass
    return None


class Library:
    def __init__(self):
        self.lock = threading.Lock()
        self.job = None
        self.estimated_build = None
        self.stop = threading.Event()

    def snapshot(self):
        with self.lock:
            job = self.job.copy() if self.job else None
        maps = []
        for path in sorted(FOLDER.iterdir(), key=lambda item: item.name.casefold()):
            info = archive_info(path) if valid_name(path.name) else None
            if info:
                maps.append({"name": path.name, "bytes": info.st_size})
        return {"ok": True, "regions": sorted(REGION_BOXES), "zooms": ZOOMS,
                "regionCodes": REGION_CODES, "zoomLimits": ZOOM_LIMITS,
                "maps": maps, "free": shutil.disk_usage(FOLDER).free, "job": job}

    def estimate(self, body):
        region, zoom = body.get("region"), body.get("zoom")
        if (not isinstance(region, str) or region not in REGION_BOXES or type(zoom) is not int
                or zoom not in ZOOMS or zoom > ZOOM_LIMITS.get(region, ZOOMS[-1])):
            raise RequestError("Choose a supported region and detail level.")
        name = f"bothy-{region}-z{zoom}.pmtiles"
        with self.lock:
            if self.job and self.job["state"] in ACTIVE:
                raise RequestError("A map size check or download is already running.", 409)
            if os.path.lexists(FOLDER / name):
                raise RequestError("A map with this name is already on the device.", 409)
            self.stop.clear()
            self.estimated_build = None
            self.job = {"id": uuid.uuid4().hex, "name": name, "region": region, "zoom": zoom, "state": "preparing"}
            threading.Thread(target=self.extract, args=(name, region, zoom), daemon=True).start()
            return self.job.copy()

    def start(self, body):
        with self.lock:
            job = self.job
            if not job or job["state"] != "estimated" or body.get("id") != job["id"]:
                raise RequestError("Check the map size again before downloading.", 409)
            name, region, zoom = job["name"], job["region"], job["zoom"]
            if os.path.lexists(FOLDER / name):
                raise RequestError("A map with this name is already on the device.", 409)
            plan = (self.estimated_build, job["estimate"])
            job["state"] = "downloading"
            threading.Thread(target=self.extract, args=(name, region, zoom, plan), daemon=True).start()
            return job.copy()

    def cancel(self, job_id):
        with self.lock:
            if not self.job or self.job["state"] not in ACTIVE or job_id != self.job["id"]:
                raise RequestError("That download has already finished.", 409)
            self.stop.set()
            self.job["state"] = "cancelling"

    def remove(self, body):
        name = body.get("name")
        if not valid_name(name) or body.get("confirmed") is not True:
            raise RequestError("Choose a map and confirm removal.")
        with self.lock:
            if not archive_info(FOLDER / name):
                raise RequestError("This map is no longer installed.", 404)
            (FOLDER / name).unlink()

    def check_cancelled(self):
        if self.stop.is_set():
            raise Cancelled

    def run_extract(self, cmd, log_path, timeout, staged=None):
        self.check_cancelled()
        deadline = time.monotonic() + timeout
        with log_path.open("wb") as log, subprocess.Popen(cmd, stdout=log, stderr=log) as proc:
            try:
                while proc.poll() is None:
                    self.check_cancelled()
                    if time.monotonic() > deadline:
                        raise content.Problem("The map server took too long to respond. Try again or choose less detail.")
                    if staged is not None:
                        if shutil.disk_usage(FOLDER).free < 100_000_000:
                            raise content.Problem("The device is running out of space. Remove a map or choose less detail.")
                        try:
                            info = staged.stat()
                            allocated = info.st_blocks * 512 if hasattr(info, "st_blocks") else info.st_size
                        except FileNotFoundError:
                            allocated = 0
                        with self.lock:
                            self.job["written"] = allocated
                    self.stop.wait(1)
                if proc.returncode:
                    with log_path.open("rb") as report:
                        report.seek(max(0, log_path.stat().st_size - 1500))
                        print(report.read().decode(errors="replace"), flush=True)
                    raise content.Problem("The map server or downloader could not finish. Check your connection and try again.")
            finally:
                if proc.poll() is None:
                    proc.kill()

    def extract(self, name, region, zoom, plan=None):
        state, error = "failed", None
        try:
            content.check_space(FOLDER, plan[1] if plan else 0)
            with tempfile.TemporaryDirectory(prefix="job-", dir=STAGING) as tmp:
                staged = Path(tmp) / "map.pmtiles"
                log = Path(tmp) / "extract.log"
                cli = content.pmtiles_cli(CACHE / ("pmtiles-" + content.PMTILES[0] + (".exe" if os.name == "nt" else "")))
                self.check_cancelled()
                build = plan[0] if plan else content.latest_build()
                box = ",".join(map(str, REGION_BOXES[region]))
                cmd = [cli, "extract", content.PROTOMAPS_BASE + build, str(staged), f"--bbox={box}",
                       f"--maxzoom={zoom}", "--download-threads=2"]
                if plan is None:
                    with self.lock:
                        self.check_cancelled()
                        self.job["state"] = "estimating"
                    self.run_extract(cmd + ["--dry-run"], log, 900)
                    match = SIZE_RE.search(log.read_text(errors="replace"))
                    if not match:
                        raise content.Problem("The downloader could not estimate the map size.")
                    needed = int(float(match[1]) * UNITS[match[2].lower()])
                    if needed <= 0:
                        raise content.Problem("No map tiles were found for this selection.")
                    with self.lock:
                        self.check_cancelled()
                        self.estimated_build = build
                        self.job["estimate"] = needed
                    state = "estimated"
                    return
                self.run_extract(cmd, log, 7200, staged)
                if not archive_info(staged):
                    raise content.Problem("The downloader returned an incomplete PMTiles file.")
                with self.lock:
                    self.check_cancelled()
                    if os.path.lexists(FOLDER / name):
                        raise content.Problem("A map with this name is already on the device.")
                    staged.replace(FOLDER / name)
                    state = "ready"
        except Cancelled:
            state = "cancelled"
        except urllib.error.URLError as exc:
            print(f"Map source unavailable: {exc}", flush=True)
            error = "Could not reach the map source. Check the device’s internet connection and try again."
        except content.Problem as exc:
            error = str(exc)
        except Exception as exc:
            print(f"Map download failed: {exc}", flush=True)
            error = "Could not save the map. Check free space and map folder permissions."
        finally:
            with self.lock:
                if state != "ready" and self.stop.is_set():
                    state, error = "cancelled", None
                self.job.update(state=state, error=error)


LIBRARY = Library()


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, payload):
        raw = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            try:
                self.wfile.write(raw)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def do_GET(self):
        if self.path != "/api/library":
            self.reply(404, {"ok": False, "error": "Unknown route."})
            return
        try:
            self.reply(200, LIBRARY.snapshot())
        except OSError as exc:
            print(f"Could not read map library: {exc}", flush=True)
            self.reply(503, {"ok": False, "error": "The map folder is unavailable."})

    do_HEAD = do_GET

    def do_POST(self):
        if not TOKEN or not hmac.compare_digest(self.headers.get("X-Bothy-Gateway", ""), TOKEN):
            self.reply(403, {"ok": False, "error": "Settings gateway required."})
            return
        try:
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 4096:
                    raise ValueError
                body = json.loads(self.rfile.read(size))
                if not isinstance(body, dict):
                    raise ValueError
            except (ValueError, UnicodeError) as exc:
                raise RequestError("Invalid map request.") from exc
            if self.path == "/api/estimate":
                self.reply(202, {"ok": True, "job": LIBRARY.estimate(body)})
            elif self.path == "/api/download":
                self.reply(202, {"ok": True, "job": LIBRARY.start(body)})
            elif self.path == "/api/cancel":
                LIBRARY.cancel(body.get("id"))
                self.reply(200, {"ok": True})
            elif self.path == "/api/remove":
                LIBRARY.remove(body)
                self.reply(200, {"ok": True})
            else:
                raise RequestError("Unknown route.", 404)
        except RequestError as exc:
            self.reply(exc.status, {"ok": False, "error": str(exc)})
        except OSError as exc:
            print(f"Map action failed: {exc}", flush=True)
            self.reply(503, {"ok": False, "error": "The map folder is unavailable."})


def clear_partials():
    STAGING.mkdir(mode=0o700, exist_ok=True)
    for partial in STAGING.glob("job-*"):
        if partial.is_dir() and not partial.is_symlink():
            shutil.rmtree(partial)


if __name__ == "__main__":
    if len(TOKEN) < 32:
        raise SystemExit("The Maps gateway token is missing.")
    clear_partials()
    ThreadingHTTPServer(("127.0.0.1", 8103), Handler).serve_forever()
