#!/usr/bin/env python3
"""A website opened on the Bothy's own screen can't pass for the Bothy by making its name lead to 127.0.0.1: the rule
for names (bothy_conf.own_name and the same one in nginx), and the Terminal, which signs the device itself in without
a password. Starts the Terminal service on loopback; no shell is opened. (Settings: check-settings-https.py.)

    python3 tools/checks/check-own-name.py
"""
import getpass
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
sys.path.insert(0, str(REPO / "services/common"))
import bothy_conf  # noqa: E402

OWN = ("127.0.0.1", "127.0.0.1:8088", "localhost", "localhost:8443", "LOCALHOST", "[::1]", "[::1]:80", "bothy", "bothy.local",
       "bothy.local.", "192.168.1.20", "app.localhost")
FOREIGN = ("example.com", "example.com:80", "127.0.0.1.example.com", "localhost.example.com", "bothy.local.example.com",
           "example.com.", "1.2.3.4.example", "evil-local.com")
failures = []


def check(name, cond, detail=""):
    print(("  ok    " if cond else "  FAIL  ") + name + ("" if cond else f"  -> {detail}"))
    if not cond:
        failures.append(name)


def nginx_rule():
    """(client, host) -> whether nginx refuses it, from the map in bothy-main.conf (first matching line wins)."""
    text = (REPO / "nginx/bothy-main.conf").read_text(encoding="utf-8")
    body = re.search(r"\$bothy_foreign_name \{(.*?)\n\}", text, re.S).group(1)
    rules = [(re.compile(m.group(1)), m.group(2) == "1") for m in re.finditer(r'"~(.*)" ([01]);', body)]
    return lambda client, host: next((value for rule, value in rules if rule.search(f"{client}|{host}")), False)


def main():
    refused = nginx_rule()
    bare = lambda host: re.sub(r":\d+$", "", host).lower()  # nginx's $host: lower case, no port
    for host in OWN:
        check(f"{host} is the Bothy", bothy_conf.own_name(host) and not refused("127.0.0.1", bare(host)))
    for host in FOREIGN:
        check(f"{host} isn't", not bothy_conf.own_name(host) and refused("127.0.0.1", bare(host)) and refused("::1", bare(host)))
    check("a request without a name isn't", not bothy_conf.own_name("") and not bothy_conf.own_name(None))
    check("other devices may use any name (they need the PIN)", not refused("192.168.1.50", "bothy.example.com"))

    tmp = Path(tempfile.mkdtemp(prefix="bothy-own-name-"))
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    (tmp / "terminal.json").write_text(json.dumps({"user": getpass.getuser(), "host": "127.0.0.1", "port": port}))
    proc = subprocess.Popen([sys.executable, "-B", str(REPO / "services/terminal/terminal_server.py"), "--config", str(tmp / "terminal.json")],
                            env=dict(os.environ, PYTHONPATH=str(REPO / "services/common"), BOTHY_CONF=str(tmp / "bothy.conf")),
                            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

    def ask(path, host, origin=None, method="GET", client="127.0.0.1"):
        headers = {"Host": host, "X-Real-IP": client, **({"Origin": origin} if origin else {})}
        try:
            with urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{port}{path}", method=method, headers=headers,
                                                               data=b"{}" if method == "POST" else None), timeout=10) as r:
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
                    raise SystemExit("the Terminal service stopped:\n" + proc.stderr.read().decode()[-2000:])
                time.sleep(0.1)
        _, res, cookie = ask("/status", "127.0.0.1")
        check("Terminal: the Bothy's own screen is signed in", res.get("authenticated") and cookie, res)
        _, res, cookie = ask("/status", "example.com")
        check("Terminal: a website's name is not", not res.get("authenticated") and not res.get("client_allowed") and not cookie, res)
        _, res, cookie = ask("/status", "bothy.local", client="192.0.2.50")
        check("Terminal: another device is not", not res.get("authenticated") and not cookie, res)
        check("Terminal: a page of the Bothy may send requests", ask("/logout", "127.0.0.1", "http://127.0.0.1", "POST")[0] == 200)
        check("Terminal: also on another port (the simulator)",
              ask("/logout", "localhost:8443", "https://localhost:8443", "POST")[0] == 200)
        check("Terminal: a page of another service on the device may not",
              ask("/logout", "127.0.0.1", "http://127.0.0.1:9000", "POST")[0] == 403)
    finally:
        proc.terminate()
        proc.wait(timeout=10)
    if failures:
        raise SystemExit(f"{len(failures)} check(s) failed")
    print("All name checks passed.")


if __name__ == "__main__":
    main()
