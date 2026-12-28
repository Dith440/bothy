#!/usr/bin/env python3
"""Puts "Bothy in the browser" (portable/bothy_portable.py) on a drive, such as the stick's BOTHY partition.

    make-portable.py DRIVE [--downloads DIR]

DRIVE gets "Start Bothy on Windows.cmd", "start-bothy-on-linux.sh", "READ ME.txt", the program with Bothy's pages and
services in Bothy/, Bothy's icon, and an empty Content/ with the guides that come with Bothy. Content that is there
stays; Bothy/ is replaced, except for what it remembers (Bothy/state).

DIR has the programs Windows and Linux don't bring along, as programs.py downloads and checks them: Python with the
libraries of the Vault and Translate, and kiwix-serve, which reads the Library's books. Without DIR, those already on
the drive stay; when there are none, the computer needs its own Python, and the Library can't open books.

With --fetch (an update of Bothy on the stick does that) it downloads them itself, if the drive has other ones than
programs.py names. Without internet, those on the drive stay.
"""
import argparse
import re
import shutil
import sys
import tarfile
import tempfile
import zipfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(Path(__file__).resolve().parent), str(REPO / "install")]
import bothy_stick  # noqa: E402
from programs import PROGRAMS, checked, fetch, libraries  # noqa: E402  (next to this file)

WEB = "/var/www/html/"
VALUES = {"BOTHY_CONTENT": "/data", "BOTHY_USER": "user", "BOTHY_HOME": "/home/user"}
# The services it runs, side by side in Bothy/services; two are both called server.py in the repo.
SERVICES = {
    "services/common/bothy_conf.py": "bothy_conf.py",
    "services/common/bothy_cli.py": "bothy_cli.py",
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
    "services/vault/server.py": "vault.py",
    "services/translator/server.py": "translator/server.py",
    "services/translator/engine_worker.py": "translator/engine_worker.py",
    "services/translator/model_manager.py": "translator/model_manager.py",
    "services/translator/bpe.py": "translator/bpe.py",
    "services/translator/config/config.json": "translator/config.json",
    "services/translator/config/phrasebook.json": "translator/phrasebook.json",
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


# What Bothy doesn't need of Python for Linux: tools, windows (Tk), and pip.
NOT_NEEDED = {"test", "idlelib", "tkinter", "turtledemo", "ensurepip", "pydoc_data", "site-packages", "config-3.14-x86_64-linux-gnu"}


def linux_python(source, target):
    """Python for Linux without links, which exFAT doesn't have."""
    with tarfile.open(source) as archive:
        for entry in archive:
            _, *parts = entry.name.split("/")
            if not entry.isfile():
                continue
            if parts == ["bin", "python3.14"]:
                parts = ["bin", "python3"]
            elif parts[:2] != ["lib", "python3.14"] or parts[2] in NOT_NEEDED:
                continue
            path = target.joinpath(*parts)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(archive.extractfile(entry).read())
            path.chmod(entry.mode & 0o755)


def programs_text():
    return ("Programs from other projects in this folder, unchanged except that their tests and some tools are left out:\n\n"
            + "\n".join(f"{p['name']}\n  licence: {p['licence']}\n  from:    {p['url']}\n  source:  {p['source']}\n" for p in PROGRAMS.values()))


def unpack(downloads, app):
    """The programs from other projects, each from the exact file programs.py names."""
    with zipfile.ZipFile(checked(downloads, "python-windows")) as archive:
        archive.extractall(app / "python")
    with open(next((app / "python").glob("python*._pth")), "a", encoding="ascii") as fh:
        fh.write("\nsite-packages\n")
    linux_python(checked(downloads, "python-linux"), app / "python-linux")
    for system, folder in (("windows", "python/site-packages"), ("linux", "python-linux/lib/python3.14/site-packages")):
        for key in libraries(system):
            with zipfile.ZipFile(checked(downloads, key)) as archive:
                archive.extractall(app / folder, [name for name in archive.namelist() if "/tests/" not in name])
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
    (app / "PROGRAMS.txt").write_text(programs_text(), encoding="utf-8", newline="\r\n")


ROOM = 700 * 1000 ** 2  # the new programs, while the old ones are still there


def fetched(drive, folder):
    """The folder with newly downloaded programs, or None when the drive has the right ones already or can't get them."""
    try:
        if (drive / "Bothy/PROGRAMS.txt").read_text(encoding="utf-8") == programs_text():
            return None
    except OSError:
        pass
    if shutil.disk_usage(drive).free < ROOM:
        print("  The browser version keeps its old programs: new ones need 700 MB free on the drive")
        return None
    try:
        print("  Downloading the programs for the browser version (190 MB)", flush=True)
        fetch(folder, minutes=10)  # Settings stops an update that takes longer than 25 minutes, and undoes it
        return Path(folder)
    except (OSError, SystemExit) as exc:
        print(f"  They couldn't be downloaded; those on the drive stay: {exc}")
        return None


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("drive", type=Path)
    parser.add_argument("--downloads", type=Path)
    parser.add_argument("--fetch", action="store_true", help="download the programs when the drive needs other ones")
    args = parser.parse_args()
    drive = args.drive.resolve()
    if not drive.is_dir():
        sys.exit(f"{drive} isn't a folder.")
    if args.fetch and not args.downloads:
        with tempfile.TemporaryDirectory(prefix="bothy-programs-", dir="/var/tmp" if Path("/var/tmp").is_dir() else None) as folder:
            make(drive, fetched(drive, folder))
    else:
        make(drive, args.downloads)


def make(drive, downloads):
    app, new, old = drive / "Bothy", drive / "Bothy.new", drive / "Bothy.old"
    keep = ("state", *(() if downloads else ("python", "python-linux", "kiwix", "PROGRAMS.txt")))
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
    for name in ("bothy.ico", "bothy.png"):
        shutil.copyfile(REPO / "portable/icon" / name, new / name)
    shutil.copyfile(REPO / "VERSION", new / "VERSION")
    if downloads:
        unpack(downloads, new)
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
    bothy_stick.icon(drive)
    packs = drive / "Content/knowledge/packs"
    packs.mkdir(parents=True, exist_ok=True)
    for pack in sorted((REPO / "content/packs").iterdir()):
        if (pack / "pack.json").is_file() and not (packs / pack.name).exists():
            shutil.copytree(pack, packs / pack.name, copy_function=shutil.copyfile)
    print(f"  {count} page files and {len(SERVICES)} service files in {app}"
          + ("" if (app / "kiwix").is_dir() else ", without Python and kiwix-serve"))


if __name__ == "__main__":
    main()
