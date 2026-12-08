#!/usr/bin/env python3
"""The Settings PIN from another device only over https:// (BOTHY_TLS_V1): starts the Settings service on loopback
with a throwaway PIN and folders, and signs in the way nginx passes requests on.

    python3 tools/checks/check-settings-https.py
"""
import base64
import hashlib
import json
import os
import secrets
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
PIN = "482913"
failures = []


def check(name, cond, detail=""):
    print(("  ok    " if cond else "  FAIL  ") + name + ("" if cond else f"  -> {detail}"))
    if not cond:
        failures.append(name)


def b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def main():
    tmp = Path(tempfile.mkdtemp(prefix="bothy-settings-check-"))
    salt = secrets.token_bytes(16)
    (tmp / "security.json").write_text(json.dumps({
        "pin_salt": b64(salt), "pin_hash": b64(hashlib.pbkdf2_hmac("sha256", PIN.encode(), salt, 1000)),
        "iterations": 1000, "session_secret": b64(secrets.token_bytes(32))}))
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env = dict(os.environ, PYTHONPATH=str(REPO / "services/common"), BOTHY_CONF=str(tmp / "bothy.conf"),
               BOTHY_HOME=str(tmp), BOTHY_SETTINGS_STATE=str(tmp / "state.json"),
               BOTHY_SETTINGS_AUDIT=str(tmp / "audit.jsonl"), BOTHY_SETTINGS_AUDIT_KEY=str(tmp / "audit.key"),
               BOTHY_SETTINGS_SECURITY=str(tmp / "security.json"), BOTHY_SETTINGS_PORT=str(port))
    (tmp / "audit.key").write_text(secrets.token_hex(32))
    proc = subprocess.Popen([sys.executable, "-B", str(REPO / "services/settings/settings-api.py")], env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

    def login(client, scheme, pin=PIN):
        host = "bothy.local"
        req = urllib.request.Request(f"http://127.0.0.1:{port}/api/auth/login", method="POST",
                                     data=json.dumps({"pin": pin}).encode(), headers={
                                         "Content-Type": "application/json", "Host": host,
                                         "Origin": f"{scheme}://{host}", "X-Bothy-Proxy": "bothy-settings-v2",
                                         "X-Bothy-Client-IP": client, "X-Forwarded-Proto": scheme})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status, json.loads(r.read()), r.headers.get("Set-Cookie", "")
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b"{}"), e.headers.get("Set-Cookie", "")

    try:
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", port), timeout=1).close()
                break
            except OSError:
                if proc.poll() is not None:
                    raise SystemExit("the Settings service stopped:\n" + proc.stderr.read().decode()[-2000:])
                time.sleep(0.1)
        status, res, _ = login("192.168.1.50", "http")
        check("another device over http://: refused, the PIN isn't checked", status == 403 and res.get("https_required"), (status, res))
        status, res, cookie = login("192.168.1.50", "https")
        check("another device over https://: signed in", status == 200 and res.get("csrf_token"), (status, res))
        check("its session cookie is Secure", "; Secure" in cookie, cookie)
        status, res, _ = login("192.168.1.51", "https", pin="000000")
        check("a wrong PIN over https://: refused (401)", status == 401, (status, res))
        status, res, cookie = login("127.0.0.1", "http")
        check("the Bothy's own screen over http://: signed in", status == 200 and res.get("local_client"), (status, res))
        check("its cookie works on http:// (not Secure)", cookie and "Secure" not in cookie, cookie)

        def status_for(host, client="127.0.0.1"):
            req = urllib.request.Request(f"http://127.0.0.1:{port}/api/auth/status", headers={
                "Host": host, "X-Bothy-Proxy": "bothy-settings-v2", "X-Bothy-Client-IP": client, "X-Forwarded-Proto": "http"})
            try:
                with urllib.request.urlopen(req, timeout=20) as r:
                    return r.status, r.headers.get("Set-Cookie", "")
            except urllib.error.HTTPError as e:
                return e.code, e.headers.get("Set-Cookie", "")
        check("the Bothy's own screen needs no PIN", status_for("127.0.0.1")[0] == 200, status_for("127.0.0.1"))
        check("a website opened on it, whose name leads to 127.0.0.1, does", status_for("example.com") == (401, ""), status_for("example.com"))
    finally:
        proc.terminate()
        proc.wait(timeout=10)
    if failures:
        raise SystemExit(f"{len(failures)} check(s) failed")
    print("All Settings https checks passed.")


if __name__ == "__main__":
    main()
