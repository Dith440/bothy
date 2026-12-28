#!/usr/bin/env python3
"""BOTHY_PORTABLE_V1: Bothy in the browser of a computer that is running Windows or Linux, straight from the stick.

    "Start Bothy on Windows.cmd" and "start-bothy-on-linux.sh" on the BOTHY drive run this. Nothing is installed and
    nothing is written outside the drive: closing the window (or Ctrl+C) ends it.

The apps are Bothy's own pages and services: guides, medical, maps, library, media, notes, tools, Vault and Translate,
with the content in the drive's Content folder, which is the same one the stick uses when a PC starts from it. What
needs Bothy's own system (games, radio, mesh, terminal...) is switched off and its page says so.

This program does what nginx, systemd and the Settings service do on a Bothy: it serves the pages, starts the services
in this one process on free ports, and passes requests on. It answers only this computer (127.0.0.1), only under its own
name, and a request that changes something goes through Bothy's own gateway with its session and same-origin checks.
"""
import argparse
import base64
import contextlib
import dataclasses
import hashlib
import hmac
import http.client
import importlib.machinery
import importlib.util
import json
import mimetypes
import os
import posixpath
import secrets
import select
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
WINDOWS = os.name == "nt"
sys.path.insert(1, str(HERE / "services"))
import bothy_cli  # noqa: E402
if WINDOWS:  # the services' safe ways to open a file; without O_BINARY, Windows would change the bytes it reads
    os.O_NOFOLLOW, os.O_NONBLOCK = os.O_BINARY, 0
PORT = 8420                 # kept from start to start: a browser remembers the look and language per address
PREFIX = "/kiwix-native"
# Apps that need Bothy's own system, or hardware only it can reach. Their pages say so (apps-off-v1.js).
OFF = ("ask", "mesh", "transfer", "webbrowser", "gaming", "radio", "terminal")
TYPES = {".js": "application/javascript", ".mjs": "application/javascript", ".css": "text/css", ".html": "text/html",
         ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png",
         ".woff2": "font/woff2", ".ttf": "font/ttf", ".pbf": "application/x-protobuf", ".pdf": "application/pdf",
         ".webmanifest": "application/manifest+json", ".wasm": "application/wasm", ".pmtiles": "application/octet-stream",
         ".md": "text/markdown", ".txt": "text/plain", ".jpg": "image/jpeg", ".mp4": "video/mp4", ".mp3": "audio/mpeg"}
HOP = {"connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade"}


def b64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def load(name, path, **environment):
    """One of Bothy's services as a module. They read their settings from the environment while they load."""
    os.environ.update({key: str(value) for key, value in environment.items()})
    loader = importlib.machinery.SourceFileLoader(name, str(path))
    module = importlib.util.module_from_spec(importlib.util.spec_from_loader(name, loader))
    sys.modules[name] = module
    loader.exec_module(module)
    return module


def serve(server, name):
    server.daemon_threads = True
    server.RequestHandlerClass.log_message = lambda *_: None  # the window is for people, not for request lines
    threading.Thread(target=server.serve_forever, name=name, daemon=True).start()
    return server.server_address[1]


def free_port():
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


class Kiwix:
    """kiwix-serve, which reads the ZIM files; it runs while there are any."""

    def __init__(self, zims, web_assets, work):
        self.zims, self.assets, self.work = zims, web_assets, work
        self.port, self.process, self.lock = free_port(), None, threading.Lock()
        self.index = load("bothy_kiwix_index", HERE / "services/bothy-refresh-kiwix-index", ZIM_ROOT=zims,
                          WEB_ASSETS=web_assets, KIWIX_BASE=f"http://127.0.0.1:{self.port}{PREFIX}")

    def program(self):
        name = "windows/kiwix-serve.exe" if WINDOWS else "linux/kiwix-serve"
        own = HERE / "kiwix" / name
        return str(own) if own.is_file() else shutil.which("kiwix-serve")

    def start(self):
        books = sorted(str(p) for p in self.zims.rglob("*") if p.suffix.lower() == ".zim" and p.is_file())
        program = self.program()
        if not books or not program:
            return
        # attachToProcess: it also ends when Bothy is killed, or its window closed. Otherwise the stick stays in use.
        options = ["--address=127.0.0.1", f"--port={self.port}", f"--urlRootLocation={PREFIX}",
                   f"--attachToProcess={os.getpid()}", *books]
        quiet = {"stdin": subprocess.DEVNULL, "stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL}
        if WINDOWS:
            quiet["creationflags"] = subprocess.CREATE_NO_WINDOW
        try:
            self.process = subprocess.Popen([program, *options], **quiet)
        except PermissionError:  # some Linux systems start no programs from a stick: use a copy
            copy = Path(shutil.copy2(program, self.work))
            copy.chmod(0o700)
            self.process = subprocess.Popen([str(copy), *options], **quiet)
        deadline = time.monotonic() + 60
        while time.monotonic() < deadline and self.running():
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{self.port}{PREFIX}/", timeout=3).close()
                return
            except OSError:
                time.sleep(0.3)

    def running(self):
        return self.process is not None and self.process.poll() is None

    def stop(self):
        if self.running():
            self.process.terminate()
            try:
                self.process.wait(10)
            except subprocess.TimeoutExpired:
                self.process.kill()
        self.process = None

    def refresh(self):
        """Read the books that are there now and write the Library page's catalogue (bothy-refresh-kiwix-index)."""
        with self.lock:
            self.stop()
            self.start()
            entries, total, source = [], None, "filesystem"
            if self.running():
                entries, total, source = self.index.load_catalog(self.index.DEFAULT_BASE, None)
            payload = self.index.build_payload(self.index.scan_zims(self.zims), entries, total, source, self.running())
            for name, value in self.index.output_documents(payload).items():
                self.index.atomic_write_json(self.assets / name, value)
            return payload["count"]


class Bothy:
    def __init__(self, content, state, work):
        self.content, self.state, self.work = content, state, work
        self.web, self.made = HERE / "web", state / "web"
        self.version = (HERE / "VERSION").read_text(encoding="utf-8").strip()
        self.mode = (HERE / "portable-mode.js").read_text(encoding="utf-8")
        self.session_secret = secrets.token_bytes(32)   # new on every start, never written down
        self.tokens = {}
        self.ports = {}
        self.problems = []
        self.off = list(OFF)
        self.vault = self.translator = None

    def token(self, name):
        return self.tokens.setdefault(name, secrets.token_urlsafe(32))

    def part(self, title, action):
        """One service that can't start leaves the others running."""
        try:
            action()
        except Exception as exc:  # noqa: BLE001 - whatever it is, the rest of Bothy still works
            self.problems.append(f"{title}: {type(exc).__name__}: {exc}")

    def start(self, show=lambda title: contextlib.nullcontext()):
        """show(title) is around the start of each group of services, for the window."""
        for folder in ("kiwix", "maps/pmtiles", "library", "media/movies", "media/series", "media/music", "media/photos",
                       "media/recordings", "knowledge/packs", "knowledge/pdfs", "knowledge/images", "knowledge/media"):
            (self.content / folder).mkdir(parents=True, exist_ok=True)
        self.made.mkdir(parents=True, exist_ok=True)
        sys.path[:0] = [str(HERE / "services")]
        os.environ.update(BOTHY_CONTENT=str(self.content), BOTHY_CONF=str(self.state / "bothy.conf"), BOTHY_USER="user",
                          BOTHY_HOME=str(self.state), PYTHONDONTWRITEBYTECODE="1")
        sys.dont_write_bytecode = True
        with show("Guides and medical"):
            self.part("Knowledge", self.start_knowledge)
        with show("Notes, maps and media"):
            self.part("Notes", self.start_notes)
            self.part("Maps", self.start_maps)
            self.part("Media", self.start_media)
        with show("Vault and Translate"):
            self.part("Vault", self.start_vault)
            self.part("Translate", self.start_translate)
        with show("Library"):
            self.part("Library", self.start_library)
            self.part("Gateway", self.start_gateway)

    def start_knowledge(self):
        packs = self.content / "knowledge/packs"
        out = self.state / "knowledge"
        os.environ["BOTHY_TRANSFER_INBOX"] = str(self.state / "inbox")
        import bothy_packs
        newest = max((p.stat().st_mtime_ns for p in packs.rglob("*")), default=0)
        stamp = f"{self.version} {newest} {sum(1 for _ in packs.iterdir())}"
        mark = out / "built-from"
        if not mark.is_file() or mark.read_text() != stamp or not (out / "knowledge.js").is_file():
            bothy_packs.build(str(packs), str(out))
            mark.write_text(stamp)
        media = load("bothy_knowledge_media", HERE / "services/knowledge-media.py", KNOWLEDGE_MEDIA_BIND="127.0.0.1",
                     KNOWLEDGE_MEDIA_ROOT=self.content / "knowledge/media", BOTHY_GATEWAY_TOKEN=self.token("knowledge_media"),
                     KNOWLEDGE_MEDIA_YOUTUBE_COOKIES=self.state / "youtube/cookies.txt")
        media.ensure_layout()
        self.ports["knowledge-media"] = serve(media.KnowledgeMediaServer(("127.0.0.1", 0), media.KnowledgeMediaHandler), "knowledge-media")
        editor = load("bothy_knowledge_editor", HERE / "services/knowledge-editor.py", KNOWLEDGE_PACKS=packs,
                      KNOWLEDGE_BUILD_OUT=out, BOTHY_GATEWAY_TOKEN=self.token("knowledge_editor"),
                      KNOWLEDGE_STRUCTURE=self.web / "knowledge/assets/knowledge-structure-v1.js",
                      KNOWLEDGE_MEDIA_STATUS=f"http://127.0.0.1:{self.ports['knowledge-media']}/api/status")
        os.makedirs(editor.HISTORY, exist_ok=True)
        self.ports["editor"] = serve(editor.ThreadingHTTPServer(("127.0.0.1", 0), editor.Handler), "knowledge-editor")

    def start_notes(self):
        folder = self.content / "notes"        # with the content: the same notes when a PC starts from the stick
        folder.mkdir(exist_ok=True)
        notes = load("bothy_notes", HERE / "services/bothy_notes.py", STATE_DIRECTORY=folder, BOTHY_GATEWAY_TOKEN=self.token("notes"))
        self.ports["notes"] = serve(notes.Server(("127.0.0.1", 0), notes.Handler), "notes")

    def start_maps(self):
        maps = load("bothy_maps", HERE / "services/bothy_maps.py", CACHE_DIRECTORY=self.state / "maps", BOTHY_GATEWAY_TOKEN=self.token("maps"))
        maps.CACHE.mkdir(parents=True, exist_ok=True)
        maps.clear_partials()
        self.ports["maps"] = serve(maps.ThreadingHTTPServer(("127.0.0.1", 0), maps.Handler), "maps")

    def start_media(self):
        media = load("bothy_media", HERE / "services/media_api_v2.py", BOTHY_GATEWAY_TOKEN=self.token("media"), BOTHY_MEDIA_BIND="127.0.0.1")
        config = self.state / "media/config.json"
        config.parent.mkdir(parents=True, exist_ok=True)
        config.write_text(json.dumps({"media_root": str(self.content / "media"), "database": str(config.parent / "media.db"),
                                      "artwork_dir": str(config.parent / "artwork"), "port": 8097}), encoding="utf-8")
        settings = media.Config.load(str(config))
        vault = media.MediaVault(settings)
        vault.scan_async("startup")
        threading.Thread(target=media.trash_keeper, args=(vault,), daemon=True).start()
        self.ports["media"] = serve(media.MediaHTTPServer(("127.0.0.1", 0), media.MediaRequestHandler, vault), "media")

    def start_vault(self):
        # With the content, like the notes; what is in it stays encrypted there.
        try:
            vault = load("bothy_vault", HERE / "services/vault.py")
        except ImportError:  # started with this computer's own Python, which lacks the encryption library
            self.off.append("vault")
            return
        self.vault = vault.VaultApp(self.content / "vault")

        def lock_in_time():  # the service's own monitor() would also end it after a while without visits
            while not self.vault.stop_event.wait(20):
                self.vault.clean_sessions()
                self.vault.clean_recoveries()
        threading.Thread(target=lock_in_time, daemon=True).start()
        self.ports["vault"] = serve(vault.VaultHTTPServer(("127.0.0.1", 0), vault.Handler, self.vault), "vault")

    def start_translate(self):
        code, folder, state = HERE / "services/translator", self.content / "translate", self.state / "translate"
        state.mkdir(exist_ok=True)
        config = json.loads((code / "config.json").read_text(encoding="utf-8"))
        config.update(packages_dir=str(folder / "packages"), cache_db=str(state / "cache.sqlite3"),
                      phrasebook_path=str(code / "phrasebook.json"), intra_threads=max(2, min(4, (os.cpu_count() or 2) // 2)))
        (state / "config.json").write_text(json.dumps(config), encoding="utf-8")
        sys.path.insert(1, str(code))  # it imports model_manager from its own folder
        translator = load("bothy_translator", code / "server.py", BOTHY_TRANSLATOR_CONFIG=state / "config.json",
                          BOTHY_TRANSLATOR_INDEX_CACHE=folder / "package-index.json", BOTHY_GATEWAY_TOKEN=self.token("translator"))
        translator.log = translator.model_manager.print = lambda *_, **__: None
        translator.CONFIG = translator.load_config()
        translator.PHRASEBOOK = translator.load_phrasebook()
        translator.scan_packages()
        self.translator = translator.WORKER = translator.WorkerManager()  # its worker also ends when Bothy is killed
        self.ports["translator"] = serve(translator.ReusableThreadingHTTPServer(("127.0.0.1", 0), translator.Handler), "translator")

    def start_library(self):
        self.kiwix = Kiwix(self.content / "kiwix", self.made / "kiwix/assets", self.work)
        library = load("bothy_library", HERE / "services/bothy_library.py", STATE_DIRECTORY=self.state / "library",
                       BOTHY_GATEWAY_TOKEN=self.token("library"))
        library.load_state()

        def refresh_index():
            try:
                self.kiwix.refresh()
            except Exception as exc:  # noqa: BLE001
                raise library.Problem("Library could not refresh. Please try again.") from exc
        library.refresh_index = refresh_index
        if WINDOWS:
            def publish(part, dest, *_):
                os.rename(part, dest)  # on Windows this never replaces a file that is already there
            library.publish = publish

            def delete_archive(book):
                path = library.ROOT / book["file"]
                self.kiwix.stop()  # Windows doesn't delete a file that is open; refresh_index starts it again
                info = os.lstat(path)
                if path.is_symlink() or not path.resolve().is_relative_to(library.ROOT.resolve()) \
                        or library.archive_id(book["file"], info) != book["id"]:
                    raise library.Problem("This file changed. Close this dialog and select the book again.", 409)
                os.unlink(path)
            library.delete_archive = delete_archive
        self.ports["library"] = serve(library.ThreadingHTTPServer(("127.0.0.1", 0), library.Handler), "library")
        self.kiwix.refresh()
        self.ports["kiwix"] = self.kiwix.port

    def start_gateway(self):
        gateway = load("bothy_gateway", HERE / "services/bothy-api-gateway.py",
                       BOTHY_KNOWLEDGE_EDITOR_UPSTREAM=f"http://127.0.0.1:{self.ports.get('editor', 9)}",
                       BOTHY_KNOWLEDGE_MEDIA_UPSTREAM=f"http://127.0.0.1:{self.ports.get('knowledge-media', 9)}")
        security = gateway.SecurityConfig(session_secret=self.session_secret)
        gateway.SECURITY.load = lambda: security
        for name in ("mesh_bridge", "mesh_settings", "media", "translator", "gaming", "gps", "library", "maps", "notes",
                     "knowledge_editor", "knowledge_media"):
            self.token(name)
        gateway.UPSTREAM_SECRETS.load = lambda: self.tokens
        # The services are on free ports here, not on the ones they have on a Bothy; the others don't run (port 9).
        known = {8097: "media", 8098: "translator", 8101: "editor", 8103: "maps", 8108: "library", 8111: "notes", 8099: "knowledge-media"}

        def moved(address):
            if not address:
                return address
            parts = urllib.parse.urlsplit(address)
            if parts.port in self.ports.values():
                return address
            return parts._replace(netloc=f"127.0.0.1:{self.ports.get(known.get(parts.port), 9)}").geturl()
        for path, route in list(gateway.ROUTES.items()):
            gateway.ROUTES[path] = dataclasses.replace(route, upstream=moved(route.upstream))
        for path, (address, *rest) in list(gateway.UPLOADS.items()):
            gateway.UPLOADS[path] = (moved(address), *rest)
        # The services check the gateway's token; the gateway checks the session and where a request comes from.
        self.ports["gateway"] = serve(gateway.GatewayServer(("127.0.0.1", 0), gateway.Handler), "gateway")

    def session(self):
        """(cookie, answer) for this browser: like the Bothy's own screen, it needs no PIN (settings-api.py)."""
        now = int(time.time())
        payload = {"ip": "127.0.0.1", "local": True, "iat": now, "exp": now + 12 * 3600,
                   "csrf": b64url(secrets.token_bytes(24)), "nonce": b64url(secrets.token_bytes(16))}
        encoded = b64url(json.dumps(payload, separators=(",", ":")).encode())
        signature = b64url(hmac.new(self.session_secret, encoded.encode("ascii"), hashlib.sha256).digest())
        return f"{encoded}.{signature}", payload

    def status(self):
        """What Home shows on its tiles, in the words of the status service (bothy-status-api.py)."""
        disk = shutil.disk_usage(self.content)
        gib = 1024 ** 3
        maps = [p for p in sorted((self.content / "maps").rglob("*.pmtiles")) if p.is_file()]
        map_data = {"exists": bool(maps), "valid": False, "status": "missing"}
        if maps:
            with open(maps[0], "rb") as fh:
                valid = fh.read(8) == b"PMTiles\x03"
            map_data.update(valid=valid, status="ready" if valid else "invalid",
                            size_gb=round(sum(p.stat().st_size for p in maps) / gib, 2))
        books = sum(1 for p in (self.content / "kiwix").rglob("*") if p.suffix.lower() == ".zim" and p.is_file())
        running = {"bothy-kiwix": "library" in self.ports, "bothy-media-api": "media" in self.ports, "bothy-settings-api": True,
                   "bothy-translator-api": "translator" in self.ports, "bothy-vault.socket": "vault" in self.ports}
        return {"ok": True, "portable": True, "version": self.version, "hostname": socket.gethostname(),
                "time": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "map_data": map_data,
                "kiwix_inventory": {"available": True, "count": books},
                "services": {name: "active" if on else "failed" for name, on in running.items()},
                "health": {"level": "ok", "issues": [], "summary": "Ready"},
                "disk": {"total_gb": round(disk.total / gib, 1), "used_gb": round(disk.used / gib, 1),
                         "free_gb": round(disk.free / gib, 1), "percent": round(disk.used * 100 / max(1, disk.total))}}

    def stop(self):
        if getattr(self, "kiwix", None):
            self.kiwix.stop()
        if self.translator:
            self.translator.close()
        if self.vault:
            self.vault.stop_event.set()
            self.vault.wipe_all()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "Bothy"
    sys_version = ""
    bothy: Bothy = None

    def log_message(self, *_):
        return

    def handle_one_request(self):
        try:
            super().handle_one_request()
        except (ConnectionError, TimeoutError):  # the browser left the page
            self.close_connection = True

    # Answers --------------------------------------------------------------------------------------------

    def answer(self, code, body=b"", kind="text/plain; charset=utf-8", headers=()):
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        names = {name.lower() for name, _ in headers}
        if "cache-control" not in names:
            self.send_header("Cache-Control", "no-store")
        for name, value in headers:
            self.send_header(name, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def answer_json(self, value, code=200, headers=()):
        self.answer(code, json.dumps(value, separators=(",", ":")).encode(), "application/json; charset=utf-8", headers)

    def send_path(self, root, relative, versioned=False):
        """A file below root, with ranges (maps and films are read in pieces)."""
        parts = [p for p in relative.split("/") if p]
        if any(p in (".", "..") or "\\" in p or ":" in p or "\0" in p for p in parts):
            return self.answer(404, b"not found")
        path = root.joinpath(*parts)
        try:
            if path.is_dir():
                if not self.where.path.endswith("/"):
                    query = f"?{self.where.query}" if self.where.query else ""
                    return self.answer(301, headers=[("Location", urllib.parse.quote(self.path_text) + "/" + query)])
                path = path / "index.html"
            real = path.resolve(strict=True)
            if not real.is_relative_to(root.resolve()) or not real.is_file():
                raise OSError
            size = real.stat().st_size
            stream = open(real, "rb")
        except (OSError, ValueError):
            return None
        with stream:
            start, end, code = 0, size - 1, 200
            wanted = self.headers.get("Range", "")
            if wanted.startswith("bytes=") and "," not in wanted and size:
                first, _, last = wanted[6:].partition("-")
                try:
                    if first:
                        start, end = int(first), min(int(last or size - 1), size - 1)
                    else:
                        start = max(0, size - int(last))
                    code = 206
                except ValueError:
                    start, end = 0, size - 1
                if start > end:
                    self.answer(416, headers=[("Content-Range", f"bytes */{size}")])
                    return True
            suffix = real.suffix.lower()
            kind = TYPES.get(suffix) or mimetypes.guess_type(real.name)[0] or "application/octet-stream"
            if kind.startswith("text/") or kind in ("application/javascript", "application/json"):
                kind += "; charset=utf-8"
            self.send_response(code)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(max(0, end - start + 1)))
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Cache-Control", "public, max-age=86400" if versioned and "v=" in self.where.query else "no-store")
            if code == 206:
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            self.end_headers()
            if self.command == "HEAD":
                return True
            stream.seek(start)
            left = end - start + 1
            while left > 0:
                piece = stream.read(min(left, 256 * 1024))
                if not piece:
                    break
                self.wfile.write(piece)
                left -= len(piece)
        return True

    def pass_on(self, service, target, **extra):
        """nginx's proxy_pass: the request as it came, to one of the services."""
        port = self.bothy.ports.get(service)
        if not port:
            return self.answer_json({"ok": False, "error": "This part of Bothy isn't running."}, 503)
        own = {name.lower() for name in extra}
        headers = {k: v for k, v in self.headers.items() if k.lower() not in HOP and k.lower() != "host" and k.lower() not in own
                   and not k.lower().startswith("x-bothy-") or k.lower() == "x-bothy-csrf"}
        headers.update(extra)
        headers.setdefault("Host", f"127.0.0.1:{port}")
        length = int(self.headers.get("Content-Length") or 0)
        link, answered = http.client.HTTPConnection("127.0.0.1", port, timeout=3600), threading.Event()
        try:
            query = f"?{self.where.query}" if self.where.query else ""
            link.putrequest(self.command, target + query, skip_host=True, skip_accept_encoding=True)
            for name, value in headers.items():
                link.putheader(name, value)
            link.putheader("Connection", "close")
            link.endheaders()
            while length > 0:
                piece = self.rfile.read(min(length, 256 * 1024))
                if not piece:
                    break
                link.send(piece)
                length -= len(piece)
            if service == "translator":
                threading.Thread(target=self.stop_when_gone, args=(link.sock, answered), daemon=True).start()
            reply = link.getresponse()
            self.send_response(reply.status)
            size = reply.getheader("Content-Length")
            for name, value in reply.getheaders():
                if name.lower() not in HOP and name.lower() not in ("server", "date"):
                    self.send_header(name, value)
            if size is None:
                self.send_header("Connection", "close")
                self.close_connection = True
            self.end_headers()
            if self.command != "HEAD":
                while piece := reply.read1(256 * 1024):
                    self.wfile.write(piece)
        except (ConnectionRefusedError, http.client.HTTPException):
            self.close_connection = True
            self.answer_json({"ok": False, "error": "This part of Bothy didn't answer."}, 502)
        finally:
            answered.set()
            link.close()

    def stop_when_gone(self, service, answered):
        """When the browser leaves the page, the service hears of it at once, as from nginx, and stops working on it."""
        while not answered.wait(0.5):
            try:
                if select.select([self.connection], [], [], 0)[0] and not self.connection.recv(1, socket.MSG_PEEK):
                    service.shutdown(socket.SHUT_RDWR)
                    return
            except (OSError, ValueError):
                return

    # Requests --------------------------------------------------------------------------------------------

    def skip_body(self):
        """Take what came with a request before saying no: Windows may otherwise cut the connection before the answer."""
        self.rfile.read(min(int(self.headers.get("Content-Length") or 0), 65536))

    def own_request(self):
        """Only this computer, under this address: a website can't reach Bothy by leading its own name to 127.0.0.1."""
        port = self.server.server_address[1]
        own = {f"127.0.0.1:{port}", f"localhost:{port}"}
        if self.headers.get("Host", "").lower() not in own:
            return False
        origin = self.headers.get("Origin")
        return self.command in ("GET", "HEAD") or origin in {f"http://{name}" for name in own}

    def route(self):
        bothy = self.bothy
        if not self.own_request():
            self.skip_body()
            self.close_connection = True
            return self.answer(403, b"This Bothy only answers its own page.")
        self.where = urllib.parse.urlsplit(self.path)
        path = self.path_text = urllib.parse.unquote(self.where.path)
        reading = self.command in ("GET", "HEAD")
        if path.startswith("/api/settings/gateway/"):
            return self.pass_on("gateway", "/api/" + self.where.path[len("/api/settings/gateway/"):],
                                **{"Host": self.headers["Host"], "X-Bothy-Client-IP": "127.0.0.1",
                                   "X-Bothy-Proxy": "bothy-gateway-v1", "X-Forwarded-Proto": "http"})
        if path in ("/api/settings/auth/status", "/api/settings/auth/login"):
            self.skip_body()
            cookie, session = bothy.session()
            return self.answer_json({"ok": True, "authenticated": True, "local_client": True, "csrf_token": session["csrf"],
                                     "expires_at": session["exp"], "api_version": "portable"},
                                    headers=[("Set-Cookie", f"bothy_settings_session={cookie}; Path=/api/settings/; HttpOnly; SameSite=Strict")])
        if path.startswith("/api/vault/") and "vault" in bothy.ports:
            # The Vault doesn't know this address; own_request() has checked where the request comes from.
            return self.pass_on("vault", "/api/" + self.where.path[len("/api/vault/"):], Origin="")
        if path in ("/api/translate/status", "/api/translate/phrases", "/api/translate/translate", "/api/translate/translate-stream",
                    "/api/translate/cancel"):
            return self.pass_on("translator", "/api/" + path[len("/api/translate/"):])
        if not reading:
            self.skip_body()
            self.close_connection = True
            return self.answer_json({"ok": False, "error": "This needs Bothy's own system: start the PC from the stick."}, 503)
        if path == "/bothy/apps.js":
            return self.answer(200, (f"window.BOTHY_PORTABLE = true;\nwindow.BOTHY_APPS_OFF = {json.dumps(bothy.off)};\n" + bothy.mode).encode(),
                               "application/javascript; charset=utf-8")
        if path in ("/bothy/look.js", "/bothy/input.json"):
            return self.answer(204)
        if path == "/bothy/portable.json":
            return self.answer_json({"bothy": bothy.version, "pid": os.getpid()})
        if path == "/api/ups/status.json":  # as on a Bothy without a battery
            return self.answer_json({"ok": True, "status": {"detected": False}})
        if path == "/api/status":
            return self.answer_json(bothy.status())
        for start, service, target in (("/api/library/catalogue", "library", "/api/catalogue"), ("/api/library/downloads", "library", "/api/downloads"),
                                       ("/api/maps/library", "maps", "/api/library")):
            if path == start:
                return self.pass_on(service, target)
        if path.startswith("/api/media/"):
            return self.pass_on("media", "/api/" + self.where.path[len("/api/media/"):])
        if path.startswith("/api/knowledge-media/"):
            return self.pass_on("knowledge-media", self.where.path[len("/api/knowledge-media"):], Host=self.headers["Host"])
        if path == PREFIX:
            return self.answer(308, headers=[("Location", PREFIX + "/")])
        if path.startswith(PREFIX + "/"):
            return self.pass_on("kiwix", self.where.path, Host=self.headers["Host"])
        if path.startswith("/api/"):
            return self.answer_json({"ok": False, "error": "This needs Bothy's own system: start the PC from the stick."}, 503)
        if path in ("/knowledge/data/content.js", "/medical/data/content.js"):
            name = "knowledge.js" if path.startswith("/knowledge") else "medical.js"
            return self.send_path(bothy.state / "knowledge", name) or self.answer(404)
        for start, folder in (("/maps/files/", "maps"), ("/library/", "library"), ("/knowledge/packs/", "knowledge/packs"),
                              ("/knowledge/pdfs/", "knowledge/pdfs"), ("/knowledge/source-images/", "knowledge/images")):
            if path.startswith(start):
                return self.send_path(bothy.content / folder, path[len(start):]) or self.answer(404, b"not found")
        return self.send_path(bothy.made, path, True) or self.send_path(bothy.web, path, True) or self.answer(404, b"not found")

    do_GET = do_HEAD = do_POST = do_PUT = do_DELETE = route


class Server(ThreadingHTTPServer):
    daemon_threads = True
    # On Windows, reuse would let two programs share the port.
    allow_reuse_address = not WINDOWS


def already_running(port):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/bothy/portable.json", timeout=2) as reply:
            return "bothy" in json.load(reply)
    except (OSError, ValueError):
        return False


def main():
    parser = argparse.ArgumentParser(description="Open Bothy in this computer's browser, from the stick.")
    parser.add_argument("--port", type=int, default=PORT)
    parser.add_argument("--content", type=Path, default=HERE.parent / "Content")
    parser.add_argument("--state", type=Path, default=HERE / "state")
    parser.add_argument("--no-browser", action="store_true", help="don't open the browser")
    args = parser.parse_args()
    pretty = bothy_cli.fancy()
    if WINDOWS:  # in the older console window, a click selects text and stops the program until a key is pressed
        bothy_cli.windows_console(-10, on=0x80, off=0x40)
    if already_running(args.port):
        bothy_cli.ok("Bothy is already open. Showing it in the browser.", pretty)
        if not args.no_browser:
            webbrowser.open(f"http://127.0.0.1:{args.port}/")
        return 0
    with tempfile.TemporaryDirectory(prefix="bothy-", ignore_cleanup_errors=True) as work:
        bothy = Bothy(args.content.resolve(), args.state.resolve(), Path(work))
        began = time.monotonic()
        bothy_cli.banner("USB stick", f"{bothy.version}  /  in the browser")
        print(flush=True)

        @contextlib.contextmanager
        def show(title):
            before = len(bothy.problems)
            with bothy_cli.Working(title, pretty):
                yield
            for text in bothy.problems[before:]:
                bothy_cli.problem(text, pretty)
            if pretty and len(bothy.problems) == before:
                bothy_cli.ok(title, pretty)

        for name in ("SIGTERM", "SIGHUP"):  # the window is closed (Linux), or the computer shuts down: as Ctrl+C
            if hasattr(signal, name):
                signal.signal(getattr(signal, name), signal.default_int_handler)
        try:
            bothy.start(show)
        except KeyboardInterrupt:
            bothy.stop()
            return 1
        except OSError as exc:
            bothy_cli.problem(f"Bothy can't write to the stick: {exc}\n     Is it write-protected, or full?", pretty)
            return 1
        Handler.bothy = bothy
        try:
            server = Server(("127.0.0.1", args.port), Handler)
        except OSError:  # another program has the port
            server = Server(("127.0.0.1", 0), Handler)
        address = f"http://127.0.0.1:{server.server_address[1]}/"
        bothy_cli.finished("Bothy is open in your browser.", bothy_cli.clock(time.monotonic() - began), pretty)
        print()
        bothy_cli.rows((("Open", bothy_cli.style(address, "1", pretty)),
                        ("Content", bothy.content),
                        ("Stop", "close this window or press Ctrl+C, and only then unplug the stick")), pretty)
        print(flush=True)
        if not args.no_browser:
            threading.Timer(0.3, webbrowser.open, (address,)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            server.server_close()
            bothy.stop()
        try:
            print()
            bothy_cli.ok('Bothy is closed. You can unplug the stick (use "Safely remove" first).', pretty)
        except OSError:  # the window is gone already
            pass
    if Path(sys.prefix).name.startswith("bothy-python."):  # the copy start-bothy-on-linux.sh made of Bothy's Python
        shutil.rmtree(sys.prefix, ignore_errors=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
