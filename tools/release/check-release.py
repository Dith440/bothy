#!/usr/bin/env python3
"""Checks a release tarball the way a deck will see it. Changes nothing outside a throwaway folder.

    check-release.py bothy-X.Y.Z.tar.gz vX.Y.Z

The tag must be a version Settings → Updates accepts, the file must be named
bothy-X.Y.Z.tar.gz and stay under the download limit, and it must unpack with the updater's own code
(services/settings/bothy_update.py: safe entries only, size limits, installer present, VERSION equal to the tag).
Then the unpacked release is test-installed with check-install.py.
Exit status is the number of failures.
"""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "services" / "settings"))
import bothy_update  # noqa: E402

failures = []


def fail(msg):
    failures.append(msg)
    print("FAIL", msg)


def ok(msg):
    print("PASS", msg)


if len(sys.argv) != 3:
    sys.exit(__doc__)
archive, tag = Path(sys.argv[1]).resolve(), sys.argv[2]
version = tag.removeprefix("v")

if not tag.startswith("v") or not bothy_update.TAG.fullmatch(tag):
    fail(f"tag {tag!r} is not a version like v0.1.0 (or v0.2.0-rc.1)")
else:
    ok(f"tag {tag} is a version the updater accepts")

if archive.name != f"bothy-{version}.tar.gz":
    fail(f"file is named {archive.name}, the updater looks for bothy-{version}.tar.gz")
else:
    ok(f"file name {archive.name}")

size = archive.stat().st_size
if not 0 < size <= bothy_update.MAX_DOWNLOAD:
    fail(f"{size} bytes is over the updater's download limit of {bothy_update.MAX_DOWNLOAD}")
else:
    ok(f"size {size / 1024**2:.1f} MB (limit {bothy_update.MAX_DOWNLOAD // 1024**2} MB)")

with tempfile.TemporaryDirectory(prefix="bothy-release-") as tmp:
    try:
        root = bothy_update.unpack_release(archive, Path(tmp), tag)
    except (bothy_update.UpdateError, OSError, ValueError) as exc:
        fail(f"the updater refuses the tarball: {exc}")
        root = None
    if root is not None:
        ok(f"the updater unpacks it into {root.name}/ and VERSION says {version}")
        if root.name != f"bothy-{version}":
            fail(f"top folder is {root.name}/, expected bothy-{version}/ (the install guide cds into it)")
        if not os.access(root / "install.sh", os.R_OK):
            fail("install.sh is missing or unreadable")
        print("--- test install of the unpacked release")
        r = subprocess.run([sys.executable, str(HERE / "check-install.py"), str(root)])
        if r.returncode:
            fail(f"test install of the unpacked release: {r.returncode} failure(s)")
        else:
            ok("test install of the unpacked release")

print(f"{len(failures)} failure(s)")
sys.exit(len(failures))
