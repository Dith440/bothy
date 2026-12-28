"""The programs "Bothy in the browser" brings along from other projects: exact files, checked by their SHA-256.

    tools/portable/programs.py DIR     downloads them into DIR (for make-portable.py and build-image.sh)

Python and kiwix-serve for Windows, and kiwix-serve for Linux (which has Python itself). Kiwix publishes only MD5
sums; the SHA-256 here are those of the files whose MD5 matched.
"""
import hashlib
import os
import sys
import urllib.request
from pathlib import Path

KIWIX = "https://download.kiwix.org/release/kiwix-tools/"
PROGRAMS = {
    "python-windows": {
        "name": "Python 3.14.11 for Windows (embeddable package)",
        "url": "https://www.python.org/ftp/python/3.14.11/python-3.14.11-embed-amd64.zip",
        "sha256": "52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964",
        "licence": "Python Software Foundation License",
        "source": "https://www.python.org/ftp/python/3.14.11/"},
    "kiwix-windows": {
        "name": "kiwix-serve 4.0.0 for Windows",
        "url": KIWIX + "kiwix-tools_win-x86_64-4.0.0.zip",
        "sha256": "cb825b9207b59932787901fed21f9dae3af0aaef98e61d3dfba27d8f98bad168",
        "licence": "GPL-3.0-or-later",
        "source": "https://github.com/kiwix/kiwix-tools"},
    "kiwix-linux": {
        "name": "kiwix-serve 4.0.0 for Linux",
        "url": KIWIX + "kiwix-tools_linux-x86_64-musl-4.0.0.tar.gz",
        "sha256": "9659a98a86a29057a8e2d806e48985b580135eade07eec2c3da1f0c59eaeb1fe",
        "licence": "GPL-3.0-or-later",
        "source": "https://github.com/kiwix/kiwix-tools"},
}


def path_of(folder, key):
    return Path(folder) / PROGRAMS[key]["url"].rsplit("/", 1)[-1]


def checked(folder, key):
    """The downloaded file, only if it is exactly the one named here."""
    path = path_of(folder, key)
    digest = hashlib.sha256()
    with open(path, "rb") as fh:
        while piece := fh.read(1024 * 1024):
            digest.update(piece)
    if digest.hexdigest() != PROGRAMS[key]["sha256"]:
        raise SystemExit(f"{path} isn't the expected file (SHA-256 {digest.hexdigest()}).")
    return path


def fetch(folder):
    os.makedirs(folder, exist_ok=True)
    for key, program in PROGRAMS.items():
        path = path_of(folder, key)
        if not path.is_file():
            print(f"  {program['url']}", flush=True)
            request = urllib.request.Request(program["url"], headers={"User-Agent": "bothy-build"})
            part = path.with_name(path.name + ".part")
            with urllib.request.urlopen(request, timeout=60) as reply, open(part, "wb") as fh:
                while piece := reply.read(1024 * 1024):
                    fh.write(piece)
            part.replace(path)
        checked(folder, key)
        print(f"  ok  {path.name}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__.strip())
    fetch(sys.argv[1])
