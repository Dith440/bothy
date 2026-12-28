"""bothy content: adds free official content on the device. Used by the bothy command.

Everything goes into the content folder (bothy.conf) and belongs to the desktop user. Downloads resume after an
interruption, are checked against the publisher's checksum, and stop early when the disk is too full. Program
files fetched from the internet (pmtiles, Ollama) are pinned to an exact version and SHA-256 below.
"""
import hashlib
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
import xml.etree.ElementTree as ET

import bothy_conf

CATALOG = "https://opds.library.kiwix.org/catalog/v2/entries"
PROTOMAPS_BUILDS = "https://build-metadata.protomaps.dev/builds.json"
PROTOMAPS_BASE = "https://build.protomaps.com/"
USER_AGENT = "Bothy content helper"

# Pinned program downloads: (version, {machine: (url, sha256)}).
PMTILES = ("1.30.3", {
    "aarch64": ("https://github.com/protomaps/go-pmtiles/releases/download/v1.30.3/go-pmtiles_1.30.3_Linux_arm64.tar.gz",
                "bbcd1f2c67ca56f5f69eca50d2ab5d91e1de0de11d86d410604b8c2034a6fea7"),
    "x86_64": ("https://github.com/protomaps/go-pmtiles/releases/download/v1.30.3/go-pmtiles_1.30.3_Linux_x86_64.tar.gz",
               "adda9f979b719416d0c0069f57401a21c32078c46870a94f9bbda95d850f199f"),
    # Bothy in the browser of a Windows PC (portable/)
    "windows-x86_64": ("https://github.com/protomaps/go-pmtiles/releases/download/v1.30.3/go-pmtiles_1.30.3_Windows_x86_64.zip",
                       "f0a93fba0c17276e15d8e514a95260b102ba46a1a337e2545b986478770222f6"),
})
OLLAMA = ("0.31.1", {
    "aarch64": ("https://github.com/ollama/ollama/releases/download/v0.31.1/ollama-linux-arm64.tar.zst",
                "47c82a67e59e060a735d1cb50a2acf020126a3a4be3f6847d5b58b7dd59620b6"),
    "x86_64": ("https://github.com/ollama/ollama/releases/download/v0.31.1/ollama-linux-amd64.tar.zst",
               "d297381efc136451f6fabb9dd644a67f70fe51c16815a0c4a95ff0e327a3afb4"),
})
ASK_MODELS = ("tinyllama", "qwen2.5:1.5b", "smollm2:1.7b")  # the models Ask AI allows (bothy-ask.service)

# Map regions as west,south,east,north. Rounded outwards a little, so borders aren't cut off.
REGIONS = {
    "germany": (5.8, 47.2, 15.1, 55.1),
    "austria": (9.5, 46.3, 17.2, 49.1),
    "switzerland": (5.9, 45.8, 10.5, 47.9),
    "dach": (5.8, 45.8, 17.2, 55.1),
    "netherlands": (3.3, 50.7, 7.3, 53.6),
    "belgium": (2.5, 49.4, 6.5, 51.6),
    "france": (-5.2, 41.3, 9.6, 51.2),
    "uk": (-8.7, 49.8, 1.8, 60.9),
    "ireland": (-10.7, 51.4, -5.9, 55.4),
    "denmark": (8.0, 54.5, 15.3, 57.8),
    "poland": (14.1, 49.0, 24.2, 54.9),
    "czechia": (12.0, 48.5, 18.9, 51.1),
    "italy": (6.6, 35.4, 18.6, 47.1),
    "spain": (-9.4, 35.9, 4.4, 43.8),
    "central-europe": (-5.8, 41.0, 24.6, 58.2),
}


class Problem(Exception):
    """Something the user can fix; printed without a traceback."""


# Small helpers -----------------------------------------------------------------------------------------------

def need_root(what):
    if os.geteuid() != 0:
        raise Problem(f"{what} writes to the device. Run it with sudo: sudo bothy content {' '.join(sys.argv[2:])}")


def gb(n):
    return f"{n / 1e9:.1f} GB" if n >= 1e8 else f"{n / 1e6:.0f} MB" if n >= 1e6 else f"{max(1, round(n / 1e3))} kB"


def fetch(url, timeout=60):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def own(path):
    """Content belongs to the desktop user, so the apps (which run as that user) can manage it."""
    try:
        shutil.chown(path, user=bothy_conf.USER, group=bothy_conf.USER)
    except (LookupError, OSError):
        pass


def refresh_status():
    """The status service caches its checks for a few minutes; ask for a fresh one so Home shows the change now."""
    try:
        fetch("http://127.0.0.1/api/status?fresh=1", timeout=30)
    except (OSError, urllib.error.URLError):
        pass


def check_space(folder, needed):
    os.makedirs(folder, exist_ok=True)
    free = shutil.disk_usage(folder).free
    if free < needed * 1.05 + 200e6:
        raise Problem(f"Not enough space in {folder}: {gb(needed)} needed, {gb(free)} free.")


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for block in iter(lambda: fh.read(4 << 20), b""):
            h.update(block)
    return h.hexdigest()


def download(url, dest, size=None, sha256=None):
    """Download url to dest, resuming a partial dest.part, then check the size and SHA-256."""
    part = dest + ".part"
    have = os.path.getsize(part) if os.path.exists(part) else 0
    headers = {"User-Agent": USER_AGENT}
    if have:
        headers["Range"] = f"bytes={have}-"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=60) as r:
        if have and r.status != 206:
            have = 0  # the server ignored the resume request: start over
        total = size or (int(r.headers.get("Content-Length", 0)) + have) or None
        mode = "ab" if have else "wb"
        done, shown, start = have, -1, time.time()
        with open(part, mode) as fh:
            for block in iter(lambda: r.read(1 << 20), b""):
                fh.write(block)
                done += len(block)
                if total:
                    pct = int(done * 100 / total)
                    if pct != shown and (pct % 5 == 0 or pct == 100):
                        speed = (done - have) / max(time.time() - start, 0.1)
                        print(f"  {pct:3d}%  {gb(done)} of {gb(total)}  ({speed / 1e6:.1f} MB/s)", flush=True)
                        shown = pct
    if size and os.path.getsize(part) != size:
        raise Problem(f"The download stopped at {gb(os.path.getsize(part))} of {gb(size)}. "
                      "Run the same command again to resume it.")
    if sha256:
        print("  checking the file...", flush=True)
        if sha256_of(part) != sha256.lower():
            os.remove(part)
            raise Problem("The downloaded file doesn't match the publisher's checksum, so it was deleted. "
                          "Run the same command again to download it fresh.")
    os.replace(part, dest)
    return dest


def machine():
    m = platform.machine().lower()
    m = {"arm64": "aarch64", "amd64": "x86_64"}.get(m, m)
    return "windows-" + m if os.name == "nt" else m


def pinned(entry, what):
    version, builds = entry
    if machine() not in builds:
        raise Problem(f"{what} {version} isn't available for this processor ({machine()}).")
    return version, builds[machine()]


# Knowledge packs from the community collection ----------------------------------------------------------------

def knowledge():
    import bothy_pack_files  # installed next to bothy_conf
    url = bothy_conf.get("BOTHY_KNOWLEDGE_CATALOGUE", bothy_pack_files.DEFAULT_CATALOGUE)
    packs = bothy_conf.content("knowledge", "packs")
    return bothy_pack_files, url, packs


def knowledge_catalogue():
    files, url, packs = knowledge()
    try:
        key = files.catalogue_key(url, bothy_conf.get("BOTHY_KNOWLEDGE_CATALOGUE_KEY", ""))
        return files, url, packs, files.catalogue_status(files.read_catalogue(url, key=key), packs)
    except (OSError, urllib.error.URLError) as exc:
        raise Problem(f"Can't reach the community collection ({url}): {exc}")
    except files.PackError as exc:
        raise Problem(f"The community collection at {url} can't be read: {exc}")


def knowledge_install(entries):
    files, url, packs = knowledge()
    stage = os.path.join(os.path.dirname(packs), ".imports")
    kept = os.path.join(os.path.dirname(packs), ".replaced")
    for path in (packs, stage, os.path.join(stage, "downloads"), kept):
        os.makedirs(path, exist_ok=True)
        own(path)
    done = 0
    for entry in entries:
        check_space(packs, entry["size"] * 3)
        print(f"{entry['id']} {entry['version']} ({gb(entry['size'])})...", flush=True)
        try:
            result = files.install_entry(url, entry, packs, stage, keep_root=kept)
        except (OSError, urllib.error.URLError, files.PackError) as exc:
            print(f"  not installed: {exc}")
            continue
        for top in (os.path.join(packs, result["id"]), stage, kept):  # the apps run as the desktop user
            for root, dirs, names in os.walk(top):
                own(root)
                for name in names:
                    own(os.path.join(root, name))
        print(f"  {'updated' if result['updated'] else 'installed'}")
        done += 1
    if done:
        subprocess.run(["systemctl", "start", "bothy-knowledge-build.service"], check=False)
        print("The Knowledge and Medical apps now include it." if done == 1 else
              f"The Knowledge and Medical apps now include these {done} packs.")
    return 0 if done == len(entries) else 1


def label(value):
    return (value or {}).get("en") or (value or {}).get("de") or ""


def cmd_knowledge_list(args):
    _, url, _, entries = knowledge_catalogue()
    print(f"Community collection: {url}")
    if not entries:
        print("  It doesn't offer any packs yet.")
    state_text = {"new": "", "installed": "installed", "update": "update available", "taken": "id used by your own pack",
                  "newer": "needs a newer Bothy"}
    for e in entries:
        if e["state"] == "withdrawn":
            print(f"  {e['id']:<28} {e['installedVersion'] or '':<8} {'':<14} {'':>7}  {label(e.get('title'))}"
                  "   [withdrawn by the collection: 'bothy content knowledge update' removes it]")
            continue
        n = e["guides"] if e["kind"] == "knowledge" else e.get("protocols", 0)
        count = f"{n} {'guide' if e['kind'] == 'knowledge' else 'protocol'}{'' if n == 1 else 's'}"
        extra = state_text[e["state"]] + (f" (you have {e['installedVersion']})" if e["state"] == "update" else "")
        print(f"  {e['id']:<28} {e['version']:<8} {count:<14} {gb(e['size']):>7}  {label(e.get('title'))}"
              + (f"   [{extra}]" if extra else ""))
    return 0


def cmd_knowledge_add(args):
    need_root("Adding knowledge packs")
    _, _, _, entries = knowledge_catalogue()
    by_id = {e["id"]: e for e in entries}
    missing = [i for i in args.ids if i not in by_id]
    if missing:
        raise Problem(f"The community collection has no pack called {', '.join(missing)}. See: bothy content knowledge list")
    wanted = []
    for i in args.ids:
        e = by_id[i]
        if e["state"] == "installed":
            print(f"{i} {e['version']} is already installed.")
        elif e["state"] == "withdrawn":
            raise Problem(f"The community collection withdrew {i}; it isn't offered any more.")
        elif e["state"] == "taken":
            raise Problem(f"One of your own packs is called {i}; rename or remove it first.")
        else:
            wanted.append(e)
    return knowledge_install(wanted) if wanted else 0


def cmd_knowledge_update(args):
    need_root("Updating knowledge packs")
    _, _, _, entries = knowledge_catalogue()
    wanted = [e for e in entries if e["state"] == "update"]
    gone = [e for e in entries if e["state"] == "withdrawn"]
    if not wanted and not gone:
        print("All packs from the community collection are up to date.")
        return 0
    removed = knowledge_withdraw(gone) if gone else 0
    return knowledge_install(wanted) if wanted else removed


def knowledge_withdraw(entries):
    """Remove the packs the collection withdrew: they move aside to .replaced, like replaced packs."""
    files, _, packs = knowledge()
    kept = os.path.join(os.path.dirname(packs), ".replaced")
    os.makedirs(kept, exist_ok=True)
    own(kept)
    done = 0
    for entry in entries:
        try:
            result = files.withdraw_entry(entry, packs, kept)
        except (OSError, files.PackError) as exc:
            print(f"{entry['id']}: not removed: {exc}")
            continue
        for root, dirs, names in os.walk(result["kept"]):  # the apps run as the desktop user
            own(root)
            for name in names:
                own(os.path.join(root, name))
        print(f"{entry['id']}: withdrawn by the collection, removed (kept aside in {kept})")
        done += 1
    if done:
        subprocess.run(["systemctl", "start", "bothy-knowledge-build.service"], check=False)
    return 0 if done == len(entries) else 1


# Status ------------------------------------------------------------------------------------------------------

def cmd_status(args):
    content = bothy_conf.CONTENT
    kiwix = bothy_conf.content("kiwix")
    zims = []
    for root, _, files in os.walk(kiwix):
        zims += [os.path.join(root, f) for f in files if f.lower().endswith(".zim")]
    print(f"Content folder {content}: {gb(shutil.disk_usage(content).free)} free" if os.path.isdir(content)
          else f"Content folder {content} doesn't exist yet")
    print(f"  ZIM files    {len(zims)}" + (f" ({gb(sum(os.path.getsize(z) for z in zims))})" if zims else
                                         "   add one: bothy content zim search wikipedia"))
    basemap = bothy_conf.content("maps/pmtiles/basemap.pmtiles")
    print(f"  Map          {gb(os.path.getsize(basemap)) if os.path.isfile(basemap) else 'none'}"
          + ("" if os.path.isfile(basemap) else "   add one: sudo bothy content map germany"))
    if shutil.which("ollama"):
        models = subprocess.run(["ollama", "list"], capture_output=True, text=True).stdout.splitlines()[1:]
        names = [m.split()[0] for m in models if m.strip()]
        print(f"  Ask AI       Ollama installed, models: {', '.join(names) or 'none'}"
              + ("" if names else "   add one: sudo bothy content ai"))
    else:
        print("  Ask AI       Ollama not installed   add it: sudo bothy content ai")
    packages = "/var/lib/bothy-translator/packages"
    pairs = sorted(os.listdir(packages)) if os.path.isdir(packages) else []
    print(f"  Translate    {len(pairs)} language pairs" + ("" if pairs else "   add some: sudo bothy content translate core"))
    return 0


# ZIM files ---------------------------------------------------------------------------------------------------

ATOM = {"a": "http://www.w3.org/2005/Atom"}


def catalog(**query):
    url = CATALOG + "?" + urllib.parse.urlencode({k: v for k, v in query.items() if v})
    feed = ET.fromstring(fetch(url))
    entries = []
    for e in feed.findall("a:entry", ATOM):
        link = next((l for l in e.findall("a:link", ATOM) if l.get("type") == "application/x-zim"), None)
        if link is None:
            continue
        href = link.get("href") or ""
        entries.append({
            "name": e.findtext("a:name", "", ATOM), "flavour": e.findtext("a:flavour", "", ATOM),
            "title": e.findtext("a:title", "", ATOM), "summary": e.findtext("a:summary", "", ATOM),
            "language": e.findtext("a:language", "", ATOM), "updated": e.findtext("a:updated", "", ATOM)[:10],
            "size": int(link.get("length") or 0),
            # The catalogue links the book itself (until December 2026 its checksum file, which is still beside it).
            "meta4": href if href.endswith(".meta4") else href + ".meta4",
        })
    return entries


def cmd_zim_search(args):
    entries = catalog(q=" ".join(args.text), lang=args.lang, count=args.count)
    if not entries:
        print("Nothing found. Try fewer words, or another language with --lang eng|deu|fra|spa...")
        return 1
    print(f"{'NAME':<34} {'FLAVOUR':<8} {'SIZE':>9}  LANG  TITLE")
    for e in entries:
        print(f"{e['name']:<34} {e['flavour'] or '-':<8} {gb(e['size']):>9}  {e['language']:<4}  {e['title']}")
    print("\nDownload one with: sudo bothy content zim add NAME [--flavour mini|nopic|maxi]")
    return 0


def cmd_zim_add(args):
    need_root("Adding a ZIM file")
    matches = [e for e in catalog(name=args.name, count=50) if e["name"] == args.name]
    if args.flavour:
        matches = [e for e in matches if e["flavour"] == args.flavour]
    if not matches:
        raise Problem(f"No ZIM called {args.name}" + (f" in flavour {args.flavour}" if args.flavour else "")
                      + ". Find the exact name with: bothy content zim search TEXT")
    sizes = {e["flavour"]: e["size"] for e in matches}
    if len(sizes) > 1 and not args.flavour:
        raise Problem(f"{args.name} comes in several flavours: "
                      + ", ".join(f"{f} ({gb(s)})" for f, s in sorted(sizes.items())) + ". Pick one with --flavour.")
    entry = max(matches, key=lambda e: e["updated"])
    meta = ET.fromstring(fetch(entry["meta4"]))
    ns = {"m": "urn:ietf:params:xml:ns:metalink"}
    file = meta.find("m:file", ns)
    filename = file.get("name")
    if not re.fullmatch(r"[A-Za-z0-9._-]+\.zim", filename or ""):
        raise Problem("The catalogue returned an unexpected file name; nothing was downloaded.")
    size = int(file.findtext("m:size", "0", ns))
    sha = next((h.text for h in file.findall("m:hash", ns) if h.get("type") == "sha-256"), None)
    folder = bothy_conf.content("kiwix")
    dest = os.path.join(folder, filename)
    if os.path.exists(dest):
        print(f"{filename} is already there.")
    else:
        check_space(folder, size)
        print(f"Downloading {entry['title']} ({entry['flavour'] or 'standard'}, {gb(size)}) to {folder}")
        download(entry["meta4"][: -len(".meta4")], dest, size, sha)
        own(dest)
        print(f"Saved {dest}")
    return cmd_refresh(args)


def cmd_refresh(args):
    need_root("Refreshing the Library")
    print("Updating the Library catalogue...", flush=True)
    r = subprocess.run(["/usr/local/bin/bothy-refresh-kiwix-index", "--allow-empty", "--json"],
                       capture_output=True, text=True)
    try:
        result = json.loads(r.stdout.strip().splitlines()[-1])
    except (ValueError, IndexError):
        raise Problem("The Library catalogue couldn't be updated: " + (r.stderr or r.stdout).strip()[-300:])
    if not result.get("ok"):
        raise Problem("The Library catalogue couldn't be updated: " + "; ".join(result.get("errors") or ["unknown error"]))
    refresh_status()
    print(f"The Library lists {result.get('count', 0)} ZIM file(s). Kiwix picks up new files within a minute.")
    return 0


# Maps --------------------------------------------------------------------------------------------------------

def pmtiles_cli(destination=None):
    if destination is None:
        found = shutil.which("pmtiles")
        if found:
            return found
    elif os.path.isfile(destination) and os.access(destination, os.X_OK):
        return str(destination)
    version, (url, sha) = pinned(PMTILES, "The pmtiles tool")
    print(f"Installing the pmtiles tool {version}...", flush=True)
    destination = destination or "/usr/local/bin/pmtiles"
    with tempfile.TemporaryDirectory(dir=os.path.dirname(destination)) as tmp:
        archive = download(url, os.path.join(tmp, "pmtiles.archive"), sha256=sha)
        executable = os.path.join(tmp, "pmtiles")
        if url.endswith(".zip"):
            with zipfile.ZipFile(archive) as z, open(executable, "wb") as fh:
                fh.write(z.read("pmtiles.exe"))
        else:
            with tarfile.open(archive) as t:
                member = next(m for m in t.getmembers() if os.path.basename(m.name) == "pmtiles" and m.isfile())
                member.name = "pmtiles"
                t.extract(member, tmp, filter="data")
        os.chmod(executable, 0o755)
        os.replace(executable, destination)
    return str(destination)


def latest_build():
    builds = json.loads(fetch(PROTOMAPS_BUILDS))
    usable = [b for b in builds if str(b.get("version", "")).startswith("4.")]  # the map style Bothy uses
    if not usable:
        raise Problem("No Protomaps world map in the format Bothy uses (version 4) is listed right now.")
    return max(usable, key=lambda b: b["key"])["key"]


def cmd_map(args):
    if args.list:
        for name, box in sorted(REGIONS.items()):
            print(f"  {name:<16} {','.join(str(v) for v in box)}")
        return 0
    if args.bbox:
        box = tuple(float(v) for v in args.bbox.split(","))
        if len(box) != 4 or not (-180 <= box[0] < box[2] <= 180 and -90 <= box[1] < box[3] <= 90):
            raise Problem("--bbox needs WEST,SOUTH,EAST,NORTH in degrees, for example 13.0,52.3,13.8,52.7")
    elif args.region in REGIONS:
        box = REGIONS[args.region]
    else:
        raise Problem("Name a region (see bothy content map --list) or give --bbox WEST,SOUTH,EAST,NORTH.")
    if not args.dry_run:
        need_root("Adding a map")
    cli = shutil.which("pmtiles") if args.dry_run else pmtiles_cli()
    if not cli:
        raise Problem("The pmtiles tool isn't installed yet; run without --dry-run (with sudo) to install it.")
    build = latest_build()
    folder = bothy_conf.content("maps/pmtiles")
    dest = os.path.join(folder, "basemap.pmtiles")
    cmd = [cli, "extract", PROTOMAPS_BASE + build, dest + ".part", f"--bbox={','.join(str(v) for v in box)}",
           f"--maxzoom={args.maxzoom}"]
    if args.dry_run:
        cmd.append("--dry-run")
    else:
        os.makedirs(folder, exist_ok=True)
        print(f"Cutting {args.region or 'your area'} from the world map of {build[:8]} (zoom up to {args.maxzoom}). "
              "This downloads only the part you need.", flush=True)
    r = subprocess.run(cmd)
    if r.returncode:
        raise Problem("pmtiles couldn't cut the map (see its message above). Run the same command again to retry.")
    if args.dry_run:
        return 0
    if os.path.exists(dest):
        os.replace(dest, dest + ".previous")
        print(f"The old map was kept as {dest}.previous")
    os.replace(dest + ".part", dest)
    own(dest)
    refresh_status()
    print(f"Saved {dest} ({gb(os.path.getsize(dest))}). Reload Maps to see it.")
    return 0


# Ask AI and Translate ----------------------------------------------------------------------------------------

def ollama_install():
    if shutil.which("ollama"):
        return
    version, (url, sha) = pinned(OLLAMA, "Ollama")
    if not shutil.which("zstd"):
        raise Problem("Unpacking Ollama needs zstd: sudo apt-get install zstd")
    print(f"Installing Ollama {version} (a large download, about 1.5 GB)...", flush=True)
    check_space("/usr/local", 4e9)
    with tempfile.TemporaryDirectory(dir="/var/tmp") as tmp:
        archive = download(url, os.path.join(tmp, "ollama.tar.zst"), sha256=sha)
        subprocess.run(["tar", "--zstd", "-xf", archive, "-C", "/usr/local"], check=True)
    if subprocess.run(["id", "ollama"], capture_output=True).returncode:
        subprocess.run(["adduser", "--system", "--group", "--home", "/usr/share/ollama", "ollama"], check=True)
    subprocess.run(["systemctl", "daemon-reload"], check=False)
    subprocess.run(["systemctl", "enable", "--now", "ollama.service"], check=True)
    for _ in range(30):
        if subprocess.run(["ollama", "list"], capture_output=True).returncode == 0:
            return
        time.sleep(1)
    raise Problem("Ollama was installed but doesn't answer yet. Check: journalctl -u ollama -n 30")


def cmd_ai(args):
    if args.model not in ASK_MODELS:
        raise Problem(f"Ask AI uses one of: {', '.join(ASK_MODELS)}")
    need_root("Setting up Ask AI")
    ollama_install()
    print(f"Downloading the model {args.model}...", flush=True)
    if subprocess.run(["ollama", "pull", args.model]).returncode:
        raise Problem("The model download failed. Run the same command again to resume it.")
    subprocess.run(["systemctl", "try-restart", "bothy-ask.service"], check=False)
    print(f"Ask AI can now answer with {args.model}. Pick the model in Ask AI.")
    return 0


def cmd_translate(args):
    need_root("Adding Translate languages")
    tool = "/usr/local/sbin/bothy-translator-models"
    cmd = [tool, "install", args.what] if args.what in ("core", "all") else [tool, "install-pair", *args.what.split("-", 1)]
    if args.what not in ("core", "all") and not re.fullmatch(r"[a-z]{2}-[a-z]{2}", args.what):
        raise Problem("Name core, all, or one direction such as en-de.")
    if subprocess.run(cmd).returncode:
        raise Problem("Translate couldn't install the languages (see the message above).")
    subprocess.run(["systemctl", "try-restart", "bothy-translator-api.service"], check=False)
    return 0


# Command line ------------------------------------------------------------------------------------------------

def add_parser(sub):
    p = sub.add_parser("content", help="add free official content: ZIM files, maps, AI and Translate models")
    c = p.add_subparsers(dest="content_cmd", required=True)
    c.add_parser("status", help="what's on the device").set_defaults(func=cmd_status)
    z = c.add_parser("zim", help="ZIM files from the official Kiwix catalogue").add_subparsers(dest="zim_cmd", required=True)
    s = z.add_parser("search", help="search the catalogue")
    s.add_argument("text", nargs="+")
    s.add_argument("--lang", help="language code, for example eng or deu")
    s.add_argument("--count", type=int, default=20)
    s.set_defaults(func=cmd_zim_search)
    a = z.add_parser("add", help="download a ZIM file (sudo)")
    a.add_argument("name", help="the NAME column from zim search, for example wikipedia_en_all")
    a.add_argument("--flavour", help="mini, nopic or maxi, when there are several")
    a.set_defaults(func=cmd_zim_add)
    c.add_parser("refresh", help="update the Library after copying ZIM files yourself (sudo)").set_defaults(func=cmd_refresh)
    m = c.add_parser("map", help="cut a region from the Protomaps world map (sudo)")
    m.add_argument("region", nargs="?", help="a region name from --list")
    m.add_argument("--bbox", help="WEST,SOUTH,EAST,NORTH in degrees, instead of a region name")
    m.add_argument("--maxzoom", type=int, default=15, help="most detailed zoom level (default 15, streets)")
    m.add_argument("--list", action="store_true", help="list the region names")
    m.add_argument("--dry-run", action="store_true", help="show how big the map would be, without downloading")
    m.set_defaults(func=cmd_map)
    i = c.add_parser("ai", help="install Ollama and a model for Ask AI (sudo)")
    i.add_argument("model", nargs="?", default="tinyllama", help=f"one of {', '.join(ASK_MODELS)} (default tinyllama)")
    i.set_defaults(func=cmd_ai)
    k = c.add_parser("knowledge", help="guides and protocols from the community collection").add_subparsers(
        dest="knowledge_cmd", required=True)
    k.add_parser("list", help="what the collection offers, and what's installed").set_defaults(func=cmd_knowledge_list)
    ka = k.add_parser("add", help="install packs (sudo)")
    ka.add_argument("ids", nargs="+", metavar="ID")
    ka.set_defaults(func=cmd_knowledge_add)
    k.add_parser("update", help="install newer versions of installed packs (sudo)").set_defaults(func=cmd_knowledge_update)
    t = c.add_parser("translate", help="add Translate languages (sudo)")
    t.add_argument("what", nargs="?", default="core", help="core (German, Spanish, French), all, or a direction like en-de")
    t.set_defaults(func=cmd_translate)


def run(args):
    try:
        return args.func(args)
    except Problem as exc:
        print(exc, file=sys.stderr)
        return 1
    except (OSError, urllib.error.URLError) as exc:
        print(f"Couldn't reach the download server or write the file: {exc}", file=sys.stderr)
        return 1
