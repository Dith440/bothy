#!/usr/bin/env python3
"""Bothy browser terminal backend.

Standard-library-only HTTP/WebSocket server. The browser on the Bothy's own screen
can receive a local-only automatic session, while optional remote access still
uses PAM. Each shell is spawned as the configured unprivileged Linux user.
Privileged commands continue to use normal sudo policy inside the shell.
"""
from __future__ import annotations

import argparse
import base64
import ctypes
import ctypes.util
import fcntl
import hashlib
import http.cookies
import http.server
import ipaddress
import json
import os
import pty
import pwd
import select
import signal
import socket
import struct
import subprocess
import termios
import threading
import time
import urllib.parse
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
import sys

sys.path.insert(0, "/usr/local/lib/bothy")
import bothy_conf  # noqa: E402  (deck settings: content folder, desktop user)

VERSION = "1.0.3"
DEFAULT_CONFIG = "/etc/bothy-terminal.json"
COOKIE_NAME = "cd_terminal_session"
MAX_BODY = 16 * 1024
MAX_FRAME = 128 * 1024


class ConfigError(RuntimeError):
    pass


@dataclass(frozen=True)
class Config:
    user: str = bothy_conf.USER
    host: str = "127.0.0.1"
    port: int = 8107
    allow_remote: bool = False
    auto_login_local: bool = True
    idle_timeout: int = 1800
    absolute_timeout: int = 28800
    max_shells: int = 2
    pam_service: str = "bothy-terminal"

    @classmethod
    def load(cls, path: str) -> "Config":
        p = Path(path)
        if not p.exists():
            return cls()
        try:
            raw = json.loads(p.read_text(encoding="utf-8"))
        except Exception as exc:
            raise ConfigError(f"cannot read {path}: {exc}") from exc
        if not isinstance(raw, dict):
            raise ConfigError("configuration root must be an object")
        cfg = cls(
            user=str(raw.get("user", cls.user)).strip() or cls.user,
            host=str(raw.get("host", cls.host)).strip() or cls.host,
            port=int(raw.get("port", cls.port)),
            allow_remote=bool(raw.get("allow_remote", cls.allow_remote)),
            auto_login_local=bool(raw.get("auto_login_local", cls.auto_login_local)),
            idle_timeout=int(raw.get("idle_timeout", cls.idle_timeout)),
            absolute_timeout=int(raw.get("absolute_timeout", cls.absolute_timeout)),
            max_shells=int(raw.get("max_shells", cls.max_shells)),
            pam_service=str(raw.get("pam_service", cls.pam_service)).strip() or cls.pam_service,
        )
        if not (1 <= cfg.port <= 65535):
            raise ConfigError("port must be between 1 and 65535")
        if cfg.idle_timeout < 60 or cfg.absolute_timeout < cfg.idle_timeout:
            raise ConfigError("invalid session timeouts")
        if not (1 <= cfg.max_shells <= 8):
            raise ConfigError("max_shells must be between 1 and 8")
        pwd.getpwnam(cfg.user)
        return cfg


@dataclass
class Session:
    token: str
    username: str
    created: float
    last_used: float
    client_ip: str
    pid: int | None = None
    pty_fd: int | None = None
    lock: threading.Lock = field(default_factory=threading.Lock)


class SessionStore:
    def __init__(self, config: Config):
        self.config = config
        self.lock = threading.RLock()
        self.sessions: dict[str, Session] = {}
        self.failures: dict[str, list[float]] = {}

    def _expired(self, session: Session, now: float) -> bool:
        return (
            now - session.last_used > self.config.idle_timeout
            or now - session.created > self.config.absolute_timeout
        )

    def cleanup(self) -> None:
        now = time.monotonic()
        expired: list[Session] = []
        with self.lock:
            for token, session in list(self.sessions.items()):
                if self._expired(session, now):
                    expired.append(session)
                    self.sessions.pop(token, None)
            cutoff = now - 600
            for ip, values in list(self.failures.items()):
                kept = [v for v in values if v >= cutoff]
                if kept:
                    self.failures[ip] = kept
                else:
                    self.failures.pop(ip, None)
        for session in expired:
            terminate_session_shell(session)

    def create(self, username: str, client_ip: str) -> Session:
        self.cleanup()
        now = time.monotonic()
        token = base64.urlsafe_b64encode(os.urandom(32)).rstrip(b"=").decode("ascii")
        session = Session(token, username, now, now, client_ip)
        with self.lock:
            self.sessions[token] = session
        return session

    def get(self, token: str | None, touch: bool = True) -> Session | None:
        if not token:
            return None
        now = time.monotonic()
        with self.lock:
            session = self.sessions.get(token)
            if not session:
                return None
            if self._expired(session, now):
                self.sessions.pop(token, None)
                terminate_session_shell(session)
                return None
            if touch:
                session.last_used = now
            return session

    def invalidate(self, token: str | None) -> None:
        if not token:
            return
        with self.lock:
            session = self.sessions.pop(token, None)
        if session:
            terminate_session_shell(session)

    def shell_count(self) -> int:
        with self.lock:
            return sum(1 for session in self.sessions.values() if session.pid)

    def allow_attempt(self, ip: str) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - 300
        with self.lock:
            values = [v for v in self.failures.get(ip, []) if v >= cutoff]
            self.failures[ip] = values
            remaining = max(0, 5 - len(values))
            return len(values) < 5, remaining

    def record_failure(self, ip: str) -> None:
        now = time.monotonic()
        with self.lock:
            self.failures.setdefault(ip, []).append(now)

    def clear_failures(self, ip: str) -> None:
        with self.lock:
            self.failures.pop(ip, None)


# PAM constants and ctypes structures.
PAM_SUCCESS = 0
PAM_PROMPT_ECHO_OFF = 1
PAM_PROMPT_ECHO_ON = 2
PAM_ERROR_MSG = 3
PAM_TEXT_INFO = 4


class PamMessage(ctypes.Structure):
    _fields_ = [("msg_style", ctypes.c_int), ("msg", ctypes.c_char_p)]


class PamResponse(ctypes.Structure):
    _fields_ = [("resp", ctypes.c_char_p), ("resp_retcode", ctypes.c_int)]


PamConvFunc = ctypes.CFUNCTYPE(
    ctypes.c_int,
    ctypes.c_int,
    ctypes.POINTER(ctypes.POINTER(PamMessage)),
    ctypes.POINTER(ctypes.POINTER(PamResponse)),
    ctypes.c_void_p,
)


class PamConv(ctypes.Structure):
    _fields_ = [("conv", PamConvFunc), ("appdata_ptr", ctypes.c_void_p)]


def pam_authenticate_user(service: str, username: str, password: str) -> bool:
    """Authenticate with PAM without retaining the supplied password."""
    libpam_name = ctypes.util.find_library("pam") or "libpam.so.0"
    libc_name = ctypes.util.find_library("c") or "libc.so.6"
    libpam = ctypes.CDLL(libpam_name)
    libc = ctypes.CDLL(libc_name)
    libc.calloc.argtypes = [ctypes.c_size_t, ctypes.c_size_t]
    libc.calloc.restype = ctypes.c_void_p
    libc.strdup.argtypes = [ctypes.c_char_p]
    libc.strdup.restype = ctypes.c_void_p

    user_bytes = username.encode("utf-8")
    pass_bytes = password.encode("utf-8")

    @PamConvFunc
    def conversation(num_msg, msg, resp, appdata_ptr):  # type: ignore[no-untyped-def]
        if num_msg <= 0 or num_msg > 32:
            return 19  # PAM_CONV_ERR
        raw = libc.calloc(num_msg, ctypes.sizeof(PamResponse))
        if not raw:
            return 19
        responses = ctypes.cast(raw, ctypes.POINTER(PamResponse))
        for i in range(num_msg):
            style = msg[i].contents.msg_style
            if style == PAM_PROMPT_ECHO_OFF:
                value = pass_bytes
            elif style == PAM_PROMPT_ECHO_ON:
                value = user_bytes
            elif style in (PAM_ERROR_MSG, PAM_TEXT_INFO):
                value = b""
            else:
                return 19
            dup = libc.strdup(value)
            if not dup:
                return 19
            responses[i].resp = ctypes.cast(dup, ctypes.c_char_p)
            responses[i].resp_retcode = 0
        resp[0] = responses
        return PAM_SUCCESS

    conv = PamConv(conversation, None)
    handle = ctypes.c_void_p()
    libpam.pam_start.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.POINTER(PamConv), ctypes.POINTER(ctypes.c_void_p)]
    libpam.pam_start.restype = ctypes.c_int
    libpam.pam_authenticate.argtypes = [ctypes.c_void_p, ctypes.c_int]
    libpam.pam_authenticate.restype = ctypes.c_int
    libpam.pam_acct_mgmt.argtypes = [ctypes.c_void_p, ctypes.c_int]
    libpam.pam_acct_mgmt.restype = ctypes.c_int
    libpam.pam_end.argtypes = [ctypes.c_void_p, ctypes.c_int]
    libpam.pam_end.restype = ctypes.c_int

    status = libpam.pam_start(service.encode("ascii"), user_bytes, ctypes.byref(conv), ctypes.byref(handle))
    if status != PAM_SUCCESS:
        return False
    try:
        status = libpam.pam_authenticate(handle, 0)
        if status == PAM_SUCCESS:
            status = libpam.pam_acct_mgmt(handle, 0)
        return status == PAM_SUCCESS
    finally:
        libpam.pam_end(handle, status)


def local_addresses() -> set[str]:
    addresses = {"127.0.0.1", "::1"}
    try:
        output = subprocess.check_output(["hostname", "-I"], text=True, timeout=2)
        addresses.update(part for part in output.split() if part)
    except Exception:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None):
            addresses.add(info[4][0])
    except OSError:
        pass
    return addresses


def is_local_client(ip: str) -> bool:
    cleaned = ip.strip().split(",", 1)[0].strip()
    if cleaned.startswith("::ffff:"):
        cleaned = cleaned[7:]
    try:
        if ipaddress.ip_address(cleaned).is_loopback:
            return True
    except ValueError:
        pass
    return cleaned in local_addresses()


def terminate_session_shell(session: Session, expected_pid: int | None = None) -> None:
    """Stop the shell currently owned by a session.

    A WebSocket handler passes its own PID so an older connection cannot kill a
    replacement shell that was created during a reconnect. Cleanup and logout
    omit expected_pid and intentionally terminate whichever shell is current.
    """
    with session.lock:
        if expected_pid is not None and session.pid != expected_pid:
            return
        pid = session.pid
        fd = session.pty_fd
        session.pid = None
        session.pty_fd = None
    if fd is not None:
        try:
            os.close(fd)
        except OSError:
            pass
    if pid:
        try:
            os.killpg(pid, signal.SIGHUP)
        except (ProcessLookupError, PermissionError):
            try:
                os.kill(pid, signal.SIGHUP)
            except ProcessLookupError:
                return
        for _ in range(10):
            try:
                waited, _ = os.waitpid(pid, os.WNOHANG)
            except ChildProcessError:
                return
            if waited:
                return
            time.sleep(0.05)
        try:
            os.killpg(pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            try:
                os.kill(pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
        try:
            os.waitpid(pid, 0)
        except ChildProcessError:
            pass


def set_window_size(fd: int, rows: int, cols: int) -> None:
    rows = max(8, min(int(rows), 200))
    cols = max(20, min(int(cols), 300))
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))


def spawn_shell(session: Session, rows: int, cols: int) -> tuple[int, int]:
    account = pwd.getpwnam(session.username)
    pid, fd = pty.fork()
    if pid == 0:  # child
        try:
            if os.geteuid() == 0:
                os.initgroups(account.pw_name, account.pw_gid)
                os.setgid(account.pw_gid)
                os.setuid(account.pw_uid)
            elif os.geteuid() != account.pw_uid:
                raise PermissionError("terminal service user does not match the configured shell user")
            os.chdir(account.pw_dir)
            env = {
                "HOME": account.pw_dir,
                "USER": account.pw_name,
                "LOGNAME": account.pw_name,
                "SHELL": account.pw_shell or "/bin/bash",
                "PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
                "TERM": "xterm-256color",
                "COLORTERM": "truecolor",
                "LANG": os.environ.get("LANG", "C.UTF-8"),
                "BOTHY_TERMINAL": "1",
            }
            runtime_dir = f"/run/user/{account.pw_uid}"
            if os.path.isdir(runtime_dir):
                env["XDG_RUNTIME_DIR"] = runtime_dir
                bus = os.path.join(runtime_dir, "bus")
                if os.path.exists(bus):
                    env["DBUS_SESSION_BUS_ADDRESS"] = "unix:path=" + bus
            shell = account.pw_shell if account.pw_shell and os.path.exists(account.pw_shell) else "/bin/bash"
            if os.path.basename(shell) == "bash":
                os.execve(shell, ["-bash"], env)
            os.execve(shell, ["-" + os.path.basename(shell)], env)
        except Exception as exc:
            os.write(2, f"Bothy terminal could not start the shell: {exc}\r\n".encode())
            os._exit(126)
    set_window_size(fd, rows, cols)
    os.set_blocking(fd, False)
    with session.lock:
        session.pid = pid
        session.pty_fd = fd
    return pid, fd


def websocket_accept(key: str) -> str:
    digest = hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode("ascii")).digest()
    return base64.b64encode(digest).decode("ascii")


def encode_ws_frame(payload: bytes, opcode: int = 2) -> bytes:
    first = 0x80 | (opcode & 0x0F)
    length = len(payload)
    if length < 126:
        return bytes((first, length)) + payload
    if length <= 0xFFFF:
        return bytes((first, 126)) + struct.pack("!H", length) + payload
    return bytes((first, 127)) + struct.pack("!Q", length) + payload


def parse_ws_frames(buffer: bytes) -> tuple[list[tuple[int, bytes]], bytes]:
    frames: list[tuple[int, bytes]] = []
    offset = 0
    total = len(buffer)
    while total - offset >= 2:
        b1, b2 = buffer[offset], buffer[offset + 1]
        fin = bool(b1 & 0x80)
        opcode = b1 & 0x0F
        masked = bool(b2 & 0x80)
        length = b2 & 0x7F
        pos = offset + 2
        if not fin:
            raise ValueError("fragmented WebSocket frames are not supported")
        if length == 126:
            if total - pos < 2:
                break
            length = struct.unpack("!H", buffer[pos : pos + 2])[0]
            pos += 2
        elif length == 127:
            if total - pos < 8:
                break
            length = struct.unpack("!Q", buffer[pos : pos + 8])[0]
            pos += 8
        if length > MAX_FRAME:
            raise ValueError("WebSocket frame is too large")
        mask = b""
        if masked:
            if total - pos < 4:
                break
            mask = buffer[pos : pos + 4]
            pos += 4
        if total - pos < length:
            break
        payload = bytearray(buffer[pos : pos + length])
        if masked:
            for i in range(length):
                payload[i] ^= mask[i % 4]
        frames.append((opcode, bytes(payload)))
        offset = pos + length
    return frames, buffer[offset:]


def cookie_token(header: str | None) -> str | None:
    if not header:
        return None
    jar = http.cookies.SimpleCookie()
    try:
        jar.load(header)
        morsel = jar.get(COOKIE_NAME)
        return morsel.value if morsel else None
    except http.cookies.CookieError:
        return None


class TerminalHTTPServer(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address: tuple[str, int], handler: type[http.server.BaseHTTPRequestHandler], config: Config):
        super().__init__(address, handler)
        self.config = config
        self.sessions = SessionStore(config)


class Handler(http.server.BaseHTTPRequestHandler):
    server: TerminalHTTPServer
    protocol_version = "HTTP/1.1"
    server_version = "BothyTerminal/1"

    def log_message(self, fmt: str, *args: Any) -> None:
        print(f"{self.address_string()} - {fmt % args}", flush=True)

    def client_ip(self) -> str:
        return (self.headers.get("X-Real-IP") or self.client_address[0]).split(",", 1)[0].strip()

    def origin_ok(self) -> bool:
        origin = self.headers.get("Origin")
        if not origin:
            return True
        try:
            parsed = urllib.parse.urlsplit(origin)
            # With the port: another service on this device is another site.
            return parsed.scheme in {"http", "https"} and parsed.netloc.lower() == (self.headers.get("Host") or "").lower()
        except ValueError:
            return False

    def is_physical_pi_client(self) -> bool:
        # A website opened on the device, whose name leads here, isn't the device's own page.
        return bothy_conf.own_name(self.headers.get("Host")) and is_local_client(self.client_ip())

    def access_ok(self) -> bool:
        return self.server.config.allow_remote or self.is_physical_pi_client()

    def local_auto_login_ok(self) -> bool:
        # Deliberately independent from allow_remote: enabling remote terminal
        # access must never turn passwordless login on for another device.
        return self.server.config.auto_login_local and self.is_physical_pi_client()

    def session_cookie(self, session: Session) -> str:
        return (
            f"{COOKIE_NAME}={session.token}; Path=/terminal/; "
            f"Max-Age={self.server.config.absolute_timeout}; HttpOnly; SameSite=Strict"
        )

    def send_json(self, payload: dict[str, Any], code: int = 200, headers: dict[str, str] | None = None) -> None:
        raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        if headers:
            for key, value in headers.items():
                self.send_header(key, value)
        self.end_headers()
        self.wfile.write(raw)

    def read_json(self) -> dict[str, Any]:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as exc:
            raise ValueError("invalid content length") from exc
        if length <= 0 or length > MAX_BODY:
            raise ValueError("invalid request size")
        raw = self.rfile.read(length)
        value = json.loads(raw.decode("utf-8"))
        if not isinstance(value, dict):
            raise ValueError("JSON object required")
        return value

    def current_session(self, touch: bool = True) -> Session | None:
        return self.server.sessions.get(cookie_token(self.headers.get("Cookie")), touch=touch)

    def do_GET(self) -> None:
        path = urllib.parse.urlsplit(self.path).path.rstrip("/") or "/"
        if path == "/health":
            self.send_json({"ok": True, "version": VERSION, "service": "bothy-terminal"})
            return
        if path == "/status":
            session = self.current_session()
            headers: dict[str, str] | None = None
            auto_created = False
            auto_login_active = self.local_auto_login_ok()
            if not session and auto_login_active:
                session = self.server.sessions.create(self.server.config.user, self.client_ip())
                headers = {"Set-Cookie": self.session_cookie(session)}
                auto_created = True
            self.send_json(
                {
                    "ok": True,
                    "version": VERSION,
                    "authenticated": bool(session),
                    "user": session.username if session else self.server.config.user,
                    "local_only": not self.server.config.allow_remote,
                    "client_allowed": self.access_ok(),
                    "shell_active": bool(session and session.pid),
                    "idle_timeout": self.server.config.idle_timeout,
                    "auto_login_local": self.server.config.auto_login_local,
                    "auto_login_active": auto_login_active,
                    "auto_session_created": auto_created,
                    "authentication_mode": "local-auto" if auto_login_active else "password",
                },
                headers=headers,
            )
            return
        if path == "/ws":
            self.handle_websocket()
            return
        self.send_json({"ok": False, "error": "not found"}, 404)

    def do_POST(self) -> None:
        path = urllib.parse.urlsplit(self.path).path.rstrip("/") or "/"
        if not self.origin_ok():
            self.send_json({"ok": False, "error": "origin rejected"}, 403)
            return
        if path == "/login":
            self.handle_login()
            return
        if path == "/logout":
            token = cookie_token(self.headers.get("Cookie"))
            self.server.sessions.invalidate(token)
            self.send_json(
                {"ok": True},
                headers={"Set-Cookie": f"{COOKIE_NAME}=; Path=/terminal/; Max-Age=0; HttpOnly; SameSite=Strict"},
            )
            return
        self.send_json({"ok": False, "error": "not found"}, 404)

    def handle_login(self) -> None:
        ip = self.client_ip()
        if not self.access_ok():
            self.send_json({"ok": False, "error": "Terminal access is limited to this Bothy's own screen."}, 403)
            return
        allowed, remaining = self.server.sessions.allow_attempt(ip)
        if not allowed:
            self.send_json({"ok": False, "error": "Too many failed attempts. Wait five minutes."}, 429)
            return
        try:
            payload = self.read_json()
            username = str(payload.get("username", "")).strip()
            password = str(payload.get("password", ""))
        except Exception as exc:
            self.send_json({"ok": False, "error": str(exc)}, 400)
            return
        if username != self.server.config.user or not password:
            self.server.sessions.record_failure(ip)
            time.sleep(0.35)
            self.send_json({"ok": False, "error": "Authentication failed.", "remaining": max(0, remaining - 1)}, 401)
            return
        try:
            authenticated = pam_authenticate_user(self.server.config.pam_service, username, password)
        except Exception as exc:
            print(f"PAM error: {exc}", flush=True)
            self.send_json({"ok": False, "error": "Authentication service error."}, 500)
            return
        finally:
            password = ""
        if not authenticated:
            self.server.sessions.record_failure(ip)
            time.sleep(0.35)
            self.send_json({"ok": False, "error": "Authentication failed.", "remaining": max(0, remaining - 1)}, 401)
            return
        self.server.sessions.clear_failures(ip)
        session = self.server.sessions.create(username, ip)
        self.send_json(
            {"ok": True, "user": username, "authentication_mode": "password"},
            headers={"Set-Cookie": self.session_cookie(session)},
        )

    def handle_websocket(self) -> None:
        if not self.origin_ok():
            self.send_json({"ok": False, "error": "origin rejected"}, 403)
            return
        if not self.access_ok():
            self.send_json({"ok": False, "error": "local access required"}, 403)
            return
        session = self.current_session()
        if not session:
            self.send_json({"ok": False, "error": "authentication required"}, 401)
            return
        if self.server.sessions.shell_count() >= self.server.config.max_shells and not session.pid:
            self.send_json({"ok": False, "error": "terminal session limit reached"}, 429)
            return
        if session.pid:
            terminate_session_shell(session)
        if self.headers.get("Upgrade", "").lower() != "websocket":
            self.send_json({"ok": False, "error": "WebSocket upgrade required"}, 426)
            return
        key = self.headers.get("Sec-WebSocket-Key", "")
        if not key:
            self.send_json({"ok": False, "error": "missing WebSocket key"}, 400)
            return
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
        try:
            cols = int(query.get("cols", ["100"])[0])
            rows = int(query.get("rows", ["30"])[0])
        except ValueError:
            cols, rows = 100, 30

        self.send_response(101, "Switching Protocols")
        self.send_header("Upgrade", "websocket")
        self.send_header("Connection", "Upgrade")
        self.send_header("Sec-WebSocket-Accept", websocket_accept(key))
        self.end_headers()
        self.close_connection = True

        sock = self.connection
        sock.setblocking(False)
        pid = 0
        fd = -1
        try:
            pid, fd = spawn_shell(session, rows, cols)
            self.websocket_loop(sock, fd, session)
        except Exception as exc:
            print(f"WebSocket terminal error: {exc}", flush=True)
            try:
                sock.sendall(encode_ws_frame(str(exc).encode("utf-8", "replace"), opcode=1))
            except OSError:
                pass
        finally:
            terminate_session_shell(session, expected_pid=pid or None)
            try:
                sock.close()
            except OSError:
                pass

    def websocket_loop(self, sock: socket.socket, fd: int, session: Session) -> None:
        incoming = b""
        last_ping = time.monotonic()
        while True:
            if not self.server.sessions.get(session.token, touch=False):
                break
            readable, _, exceptional = select.select([sock, fd], [], [sock, fd], 1.0)
            if exceptional:
                break
            if fd in readable:
                try:
                    data = os.read(fd, 65536)
                except BlockingIOError:
                    data = b""
                except OSError:
                    break
                if not data:
                    break
                session.last_used = time.monotonic()
                sock.sendall(encode_ws_frame(data, opcode=2))
            if sock in readable:
                try:
                    chunk = sock.recv(65536)
                except BlockingIOError:
                    chunk = b""
                except OSError:
                    break
                if not chunk:
                    break
                incoming += chunk
                try:
                    frames, incoming = parse_ws_frames(incoming)
                except ValueError:
                    break
                for opcode, payload in frames:
                    if opcode == 0x8:
                        try:
                            sock.sendall(encode_ws_frame(payload[:125], opcode=0x8))
                        except OSError:
                            pass
                        return
                    if opcode == 0x9:
                        sock.sendall(encode_ws_frame(payload[:125], opcode=0xA))
                        continue
                    if opcode == 0xA:
                        continue
                    if opcode != 0x1:
                        continue
                    try:
                        message = json.loads(payload.decode("utf-8"))
                    except Exception:
                        continue
                    if not isinstance(message, dict):
                        continue
                    kind = message.get("type")
                    if kind == "input":
                        value = str(message.get("data", ""))
                        if value:
                            os.write(fd, value.encode("utf-8"))
                            session.last_used = time.monotonic()
                    elif kind == "resize":
                        try:
                            set_window_size(fd, int(message.get("rows", 30)), int(message.get("cols", 100)))
                            os.kill(session.pid or 0, signal.SIGWINCH)
                        except (ValueError, OSError):
                            pass
            now = time.monotonic()
            if now - last_ping > 30:
                sock.sendall(encode_ws_frame(b"bothy", opcode=0x9))
                last_ping = now


def self_test() -> int:
    checks: dict[str, Any] = {"version": VERSION}
    try:
        ctypes.CDLL(ctypes.util.find_library("pam") or "libpam.so.0")
        checks["pam"] = True
    except OSError as exc:
        checks["pam"] = False
        checks["pam_error"] = str(exc)
    payload = b"hello"
    encoded = encode_ws_frame(payload)
    checks["websocket_encode"] = encoded.endswith(payload)
    masked = bytes([0x81, 0x80 | len(payload)]) + b"abcd" + bytes(v ^ b"abcd"[i % 4] for i, v in enumerate(payload))
    frames, remainder = parse_ws_frames(masked)
    checks["websocket_parse"] = frames == [(1, payload)] and not remainder
    checks["local_addresses"] = sorted(local_addresses())
    checks["remote_not_local"] = not is_local_client("198.51.100.42")
    checks["local_auto_login_default"] = Config().auto_login_local is True
    ok = all(bool(checks.get(name)) for name in (
        "pam", "websocket_encode", "websocket_parse",
        "remote_not_local", "local_auto_login_default",
    ))
    checks["ok"] = ok
    print(json.dumps(checks, indent=2, sort_keys=True))
    return 0 if ok else 1


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Bothy browser terminal backend")
    parser.add_argument("--config", default=os.environ.get("BOTHY_TERMINAL_CONFIG", DEFAULT_CONFIG))
    parser.add_argument("--host")
    parser.add_argument("--port", type=int)
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--version", action="store_true")
    args = parser.parse_args(argv)
    if args.version:
        print(VERSION)
        return 0
    if args.self_test:
        return self_test()
    config = Config.load(args.config)
    if args.host or args.port:
        config = Config(
            user=config.user,
            host=args.host or config.host,
            port=args.port or config.port,
            allow_remote=config.allow_remote,
            auto_login_local=config.auto_login_local,
            idle_timeout=config.idle_timeout,
            absolute_timeout=config.absolute_timeout,
            max_shells=config.max_shells,
            pam_service=config.pam_service,
        )
    server = TerminalHTTPServer((config.host, config.port), Handler, config)
    print(f"Bothy Terminal {VERSION} listening on http://{config.host}:{config.port}", flush=True)
    try:
        server.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        for token in list(server.sessions.sessions):
            server.sessions.invalidate(token)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
