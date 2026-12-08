#!/usr/bin/env python3
"""USB drives are mounted where File exchange looks for them, whatever the desktop user is called.

    python3 tools/checks/check-usb-folders.py
"""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
PROBE = """
import importlib.util, sys
from importlib.machinery import SourceFileLoader
def load(name, path):
    module = importlib.util.module_from_spec(importlib.util.spec_from_loader(name, SourceFileLoader(name, path)))
    sys.modules[name] = module
    module.__spec__.loader.exec_module(module)
    return module
import bothy_conf
files = load("transfer", "services/transfer/transfer-api.py")
usb = load("usb", "services/usb-automount/bin/bothy-usb-automount")
print(usb.DEFAULT_BASE, *files.MOUNT_ROOTS)
"""


def main():
    failed = 0
    for user in ("user", "maria"):
        with tempfile.TemporaryDirectory() as tmp:
            conf = Path(tmp, "bothy.conf")
            conf.write_text(f"BOTHY_USER={user}\n")
            env = {k: v for k, v in os.environ.items() if not k.startswith("BOTHY_")}
            run = subprocess.run([sys.executable, "-B", "-c", PROBE], cwd=REPO, capture_output=True, text=True,
                                 env=dict(env, BOTHY_CONF=str(conf), PYTHONPATH=str(REPO / "services/common")))
        base, *roots = run.stdout.split() or [""]
        ok = base == f"/media/{user}" and base in roots and f"/run/media/{user}" in roots
        failed += not ok
        print(("  ok    " if ok else "  FAIL  ") + f"desktop user {user}: {base} is one of {' '.join(roots)}" + run.stderr[-500:])
    return failed


if __name__ == "__main__":
    sys.exit(main())
