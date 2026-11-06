#!/usr/bin/env python3
"""Fixed privileged index operation; results live in a root-owned directory."""
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

import bothy_conf

REQUEST = Path("/var/lib/bothy-library/refresh")
OUTPUT = Path("/var/lib/bothy-library-index/result.json")


def main():
    with REQUEST.open("rb") as stream:
        request = json.loads(stream.read(1024))
    ident = request.get("id", "")
    if not isinstance(ident, str) or not re.fullmatch(r"[a-f0-9]{32}", ident):
        raise SystemExit("Invalid refresh request.")
    result = {"id": ident, "ok": False}
    try:
        args = ["/usr/local/bin/bothy-refresh-kiwix-index", "--allow-empty", "--json"]
        root = Path(bothy_conf.content("kiwix"))
        if not any(p.is_file() and not p.is_symlink() for p in root.rglob("*") if p.suffix.lower() == ".zim"):
            # Stop serving the deleted last book, then index the empty folder without
            # waiting for an HTTP server which intentionally sleeps until a ZIM exists.
            subprocess.run(["systemctl", "restart", "bothy-kiwix.service"], check=True, timeout=20)
            args.append("--no-restart")
        command = subprocess.run(args,
                                 capture_output=True, text=True, timeout=140)
        result["ok"] = command.returncode == 0
    except (subprocess.TimeoutExpired, subprocess.CalledProcessError):
        pass
    fd, name = tempfile.mkstemp(prefix=".result-", dir=OUTPUT.parent)
    try:
        with os.fdopen(fd, "w") as stream:
            json.dump(result, stream)
        os.chmod(name, 0o644)
        os.replace(name, OUTPUT)
    finally:
        Path(name).unlink(missing_ok=True)


if __name__ == "__main__":
    main()
