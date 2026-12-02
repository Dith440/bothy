#!/usr/bin/env python3
"""Knowledge Media changes only through the Settings gateway: starts the media service and the gateway on loopback
with throwaway keys and folders, then checks what each side lets through.

    python3 tools/checks/check-knowledge-media-access.py

Needs nothing installed (no nginx, no systemd); the simulator's check-editor.py checks the same through nginx.
"""
import base64
import hashlib
import hmac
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
failures = []


def check(name, cond, detail=""):
    print(("  ok    " if cond else "  FAIL  ") + name + ("" if cond else f"  -> {detail}"))
    if not cond:
        failures.append(name)


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def b64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def session(secret):
    now = int(time.time())
    payload = {"v": 1, "ip": "127.0.0.1", "local": False, "csrf": b64url(secrets.token_bytes(24)), "iat": now,
               "exp": now + 900, "nonce": b64url(secrets.token_bytes(16))}
    encoded = b64url(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode())
    return f"{encoded}.{b64url(hmac.new(secret, encoded.encode(), hashlib.sha256).digest())}", payload["csrf"]


def ask(url, method="GET", body=None, headers=None):
    req = urllib.request.Request(url, data=body, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            raw = r.read()
            status = r.status
    except urllib.error.HTTPError as e:
        raw, status = e.read(), e.code
    try:
        return status, json.loads(raw) if raw else {}
    except ValueError:
        return status, {"raw": raw[:200]}


def wait_for(url):
    for _ in range(100):
        try:
            urllib.request.urlopen(url, timeout=1).read()
            return
        except urllib.error.HTTPError:
            return  # it answers
        except OSError:
            time.sleep(0.1)
    raise SystemExit(f"{url} didn't start")


def main():
    tmp = Path(tempfile.mkdtemp(prefix="bothy-km-check-"))
    secret = secrets.token_bytes(32)
    (tmp / "security.json").write_text(json.dumps({"session_secret": b64url(secret)}))
    tokens = {name: secrets.token_urlsafe(32) for name in
              ("mesh_bridge", "mesh_settings", "media", "translator", "knowledge_media")}
    (tmp / "upstreams.json").write_text(json.dumps({"marker": "BOTHY_RELEASE2A_UPSTREAM_SECRETS_V1", "tokens": tokens}))
    media_port, gateway_port = free_port(), free_port()
    media = f"http://127.0.0.1:{media_port}"
    gateway = f"http://127.0.0.1:{gateway_port}"
    env = dict(os.environ, PYTHONPATH=str(REPO / "services" / "common"), BOTHY_CONF=str(tmp / "bothy.conf"),
               KNOWLEDGE_MEDIA_BIND="127.0.0.1", KNOWLEDGE_MEDIA_PORT=str(media_port),
               KNOWLEDGE_MEDIA_ROOT=str(tmp / "media"), KNOWLEDGE_MEDIA_MAX_BYTES="100000",
               KNOWLEDGE_MEDIA_RESERVE_BYTES="0", KNOWLEDGE_MEDIA_YOUTUBE_COOKIES=str(tmp / "media" / "auth" / "cookies.txt"),
               BOTHY_GATEWAY_TOKEN=tokens["knowledge_media"],
               BOTHY_GATEWAY_PORT=str(gateway_port), BOTHY_GATEWAY_UPSTREAM_SECRETS=str(tmp / "upstreams.json"),
               BOTHY_SETTINGS_SECURITY=str(tmp / "security.json"), BOTHY_KNOWLEDGE_MEDIA_UPSTREAM=media)
    procs = [subprocess.Popen([sys.executable, "-B", str(REPO / "services/knowledge-media/server.py")], env=env,
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL),
             subprocess.Popen([sys.executable, "-B", str(REPO / "services/api-gateway/bothy-api-gateway.py")], env=env,
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)]
    try:
        wait_for(media + "/api/status")
        wait_for(gateway + "/api/health")
        cookie, csrf = session(secret)
        host = f"127.0.0.1:{gateway_port}"
        proxy = {"X-Bothy-Proxy": "bothy-gateway-v1", "X-Bothy-Client-IP": "127.0.0.1", "Host": host,
                 "Origin": "http://" + host}
        signed_in = dict(proxy, Cookie=f"bothy_settings_session={cookie}", **{"X-Bothy-CSRF": csrf})
        g = lambda path: gateway + "/api/knowledge-media" + path

        print("The media service on its own")
        check("reading stays open", ask(media + "/api/items")[0] == 200)
        for method, path in (("POST", "/api/scan?category=films"), ("DELETE", "/api/youtube/auth/cookies"),
                             ("PUT", "/api/upload?category=films&name=a.mp4"), ("DELETE", "/api/item/" + "0" * 32),
                             ("POST", "/api/youtube")):
            status, _ = ask(media + path, method, b"x" if method != "DELETE" else None)
            check(f"{method} {path.split('?')[0]} without the gateway's token: refused (403)", status == 403, status)
        status, _ = ask(media + "/api/scan?category=films", "POST", headers={"X-Bothy-Gateway": "wrong"})
        check("a wrong token: refused (403)", status == 403, status)

        print("Through the Settings gateway")
        status, res = ask(g("/scan?category=films"), "POST", headers=proxy)
        check("no Settings session: refused (401)", status == 401 and res.get("authentication_required"), (status, res))
        status, _ = ask(g("/scan?category=films"), "POST", headers=dict(signed_in, **{"X-Bothy-CSRF": "x"}))
        check("a wrong CSRF token: refused (403)", status == 403, status)
        status, _ = ask(g("/scan?category=films"), "POST", headers=dict(signed_in, Origin="http://elsewhere.example"))
        check("another site's page: refused (403)", status == 403, status)
        status, res = ask(g("/scan?category=films"), "POST", headers=signed_in)
        check("scan with a session", status == 200 and res.get("ok"), (status, res))
        status, res = ask(g("/upload?category=films&name=a.mp4&check=1&size=1000"), "PUT",
                          headers=dict(signed_in, **{"Content-Length": "0"}))
        check("ask whether an upload would be taken", status == 200 and res.get("ok"), (status, res))
        status, res = ask(g("/upload?category=films&name=a.mp4&check=1&size=200000"), "PUT",
                          headers=dict(signed_in, **{"Content-Length": "0"}))
        check("a file over the limit is refused before it is sent (413)", status == 413, (status, res))
        status, res = ask(g("/upload?category=films&name=clip.mp4&title=Clip"), "PUT", b"\0" * 1000,
                          dict(signed_in, **{"Content-Type": "application/octet-stream"}))
        item = res.get("item", {})
        check("upload with a session", status == 201 and item.get("title") == "Clip", (status, res))
        check("the upload is listed", any(i.get("id") == item.get("id") for i in ask(media + "/api/items")[1].get("items", [])))
        status, res = ask(g("/item/" + str(item.get("id"))), "DELETE", headers=signed_in)
        check("remove it with a session", status == 200 and res.get("ok"), (status, res))
        status, res = ask(g("/youtube/auth/cookies"), "PUT", b"not a cookies file\n",
                          dict(signed_in, **{"Content-Type": "text/plain"}))
        check("the YouTube session file is checked by the service (400)", status == 400, (status, res))
        status, res = ask(g("/youtube/auth/cookies"), "DELETE", headers=signed_in)
        check("remove the YouTube session file with a session", status == 200, (status, res))
        status, res = ask(g("/youtube"), "POST", json.dumps({"url": "file:///etc/passwd"}).encode(),
                          dict(signed_in, **{"Content-Type": "application/json"}))
        # The service answers itself: 400 for the address, or 503 where yt-dlp isn't installed (as here).
        check("a URL import reaches the service", status in (400, 503) and "downloader" in res or status == 400, (status, res))
        status, _ = ask(g("/../../api/status"), "POST", headers=signed_in)
        check("anything else: refused (404)", status == 404, status)
        status, _ = ask(g("/scan?category=films"), "POST", headers=dict(signed_in, **{"X-Bothy-Proxy": "x"}))
        check("not from the dashboard's proxy: refused (403)", status == 403, status)
    finally:
        for proc in procs:
            proc.terminate()
            proc.wait(timeout=10)
    if failures:
        raise SystemExit(f"{len(failures)} check(s) failed")
    print("All Knowledge Media access checks passed.")


if __name__ == "__main__":
    main()
