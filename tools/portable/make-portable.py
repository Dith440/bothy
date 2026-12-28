#!/usr/bin/env python3
"""Puts "Bothy in the browser" (portable/bothy_portable.py) on a drive, such as the stick's BOTHY partition.

    make-portable.py DRIVE [--downloads DIR]

DRIVE gets "Start Bothy on Windows.cmd", "start-bothy-on-linux.sh", "READ ME.txt", the program with Bothy's pages and
services in Bothy/, and an empty Content/ with the guides that come with Bothy. Content that is there stays; Bothy/ is
replaced, except for what it remembers (Bothy/state).

DIR has the two programs Windows and Linux don't bring along, as programs.py downloads and checks them: Python for
Windows and kiwix-serve, which reads the Library's books. Without DIR, those already on the drive stay (an update of
Bothy on the stick does that); when there are none, Windows needs its own Python and the Library can't open books.
"""
import argparse
import re
import shutil
import sys
import tarfile
import zipfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from programs import PROGRAMS, checked  # noqa: E402  (next to this file)

WEB = "/var/www/html/"
VALUES = {"BOTHY_CONTENT": "/data", "BOTHY_USER": "user", "BOTHY_HOME": "/home/user"}
# The services it runs, side by side in Bothy/services; two are both called server.py in the repo.
SERVICES = {
    "services/common/bothy_conf.py": "bothy_conf.py",
    "tools/bothy/bothy_content.py": "bothy_content.py",
    "services/knowledge-packs/bothy_packs.py": "bothy_packs.py",
    "services/knowledge-packs/bothy_pack_files.py": "bothy_pack_files.py",
    "services/knowledge-packs/bothy_pdf_clean.py": "bothy_pdf_clean.py",
    "services/knowledge-editor/server.py": "knowledge-editor.py",
    "services/knowledge-media/server.py": "knowledge-media.py",
    "services/notes/bothy_notes.py": "bothy_notes.py",
    "services/maps/bothy_maps.py": "bothy_maps.py",
    "services/library/bothy_library.py": "bothy_library.py",
    "services/media/media_api_v2.py": "media_api_v2.py",
    "services/kiwix/bin/bothy-refresh-kiwix-index": "bothy-refresh-kiwix-index",
    "services/api-gateway/bothy-api-gateway.py": "bothy-api-gateway.py",
}


# The pages name folders as they are on a Bothy; here they are in the drive's Content folder.
FOLDERS = re.compile(rb"(?<![\w.}/-])/data/(?=(?:media|kiwix|maps|library|knowledge)\b)")


def fill(source, target, page=False):
    """Copy a file, with the @BOTHY_*@ templates filled in as the installer does."""
    target.parent.mkdir(parents=True, exist_ok=True)
    data = source.read_bytes()
    if b"@BOTHY_" in data and b"\0" not in data:
        data = re.sub(rb"@(BOTHY_[A-Z_]+)@", lambda m: VALUES[m[1].decode()].encode(), data)
    if page and source.suffix in (".html", ".js"):
        data = FOLDERS.sub(b"Content/", data)
    target.write_bytes(data)


def pages(app):
    count = 0
    for line in (REPO / "install/files.tsv").read_text(encoding="utf-8").splitlines():
        if line.startswith("#") or not line.strip():
            continue
        repo_path, install_path, *_ = line.split("\t")
        if install_path.startswith(WEB):
            fill(REPO / repo_path, app / "web" / install_path[len(WEB):], page=True)
            count += 1
    return count


def unpack(downloads, app):
    """The programs from other projects, each from the exact file programs.py names."""
    windows = checked(downloads, "python-windows")
    with zipfile.ZipFile(windows) as archive:
        archive.extractall(app / "python")
    for key, folder, name in (("kiwix-windows", "windows", "kiwix-serve.exe"), ("kiwix-linux", "linux", "kiwix-serve")):
        target = app / "kiwix" / folder
        target.mkdir(parents=True)
        source = checked(downloads, key)
        if source.suffix == ".zip":
            with zipfile.ZipFile(source) as archive:
                for entry in archive.infolist():
                    base = entry.filename.rsplit("/", 1)[-1]
                    if base == name or base.lower().endswith(".dll"):
                        (target / base).write_bytes(archive.read(entry))
        else:
            with tarfile.open(source) as archive:
                entry = next(m for m in archive.getmembers() if m.isfile() and m.name.rsplit("/", 1)[-1] == name)
                (target / name).write_bytes(archive.extractfile(entry).read())
                (target / name).chmod(0o755)
        if not (target / name).is_file():
            raise SystemExit(f"{source.name} has no {name}")
    (app / "PROGRAMS.txt").write_text(
        "Programs from other projects in this folder, unchanged:\n\n"
        + "\n".join(f"{p['name']}\n  licence: {p['licence']}\n  from:    {p['url']}\n  source:  {p['source']}\n" for p in PROGRAMS.values()),
        encoding="utf-8", newline="\r\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("drive", type=Path)
    parser.add_argument("--downloads", type=Path)
    args = parser.parse_args()
    drive = args.drive.resolve()
    if not drive.is_dir():
        sys.exit(f"{drive} isn't a folder.")
    app, new, old = drive / "Bothy", drive / "Bothy.new", drive / "Bothy.old"
    keep = ("state", *(() if args.downloads else ("python", "kiwix", "PROGRAMS.txt")))
    if old.is_dir() and not app.is_dir():  # the last run was cut off while it swapped the folders
        for name in keep:
            if (new / name).exists() and not (old / name).exists():
                (new / name).rename(old / name)
        old.rename(app)
    for folder in (new, old):
        if folder.is_dir():
            shutil.rmtree(folder)
    new.mkdir()
    count = pages(new)
    for repo_path, name in SERVICES.items():
        fill(REPO / repo_path, new / "services" / name)
    for name in ("bothy_portable.py", "portable-mode.js"):
        shutil.copyfile(REPO / "portable" / name, new / name)
    shutil.copyfile(REPO / "VERSION", new / "VERSION")
    if args.downloads:
        unpack(args.downloads, new)
    if app.is_dir():
        for name in keep:
            if (app / name).exists():
                (app / name).rename(new / name)
        app.rename(old)
    new.rename(app)
    if old.is_dir():
        shutil.rmtree(old)
    for name, line_end in (("Start Bothy on Windows.cmd", "\r\n"), ("start-bothy-on-linux.sh", "\n"), ("READ ME.txt", "\r\n")):
        text = (REPO / "portable" / name).read_text(encoding="utf-8")
        with open(drive / name, "w", encoding="utf-8", newline=line_end) as fh:
            fh.write(text)
    (drive / "start-bothy-on-linux.sh").chmod(0o755)
    packs = drive / "Content/knowledge/packs"
    packs.mkdir(parents=True, exist_ok=True)
    for pack in sorted((REPO / "content/packs").iterdir()):
        if (pack / "pack.json").is_file() and not (packs / pack.name).exists():
            shutil.copytree(pack, packs / pack.name, copy_function=shutil.copyfile)
    print(f"  {count} page files and {len(SERVICES)} service files in {app}"
          + ("" if (app / "kiwix").is_dir() else ", without Python and kiwix-serve"))


if __name__ == "__main__":
    main()
