#!/usr/bin/env python3
"""Checks the Bothy USB stick without a stick: how it fits itself to its size, how it goes on a PC's own disk, and
Bothy in the browser of another computer (make-portable.py and bothy_portable.py, started for real).

    python3 tools/checks/check-stick.py
"""
import contextlib
import http.client
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
import types
import urllib.error
import urllib.request

REPO = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(REPO / "install"), str(REPO / "services/common")]
os.environ["BOTHY_CONF"] = os.devnull
if os.name == "nt":
    sys.modules["termios"] = types.SimpleNamespace()
    os.sync = lambda: None
import bothy_conf  # noqa: E402
import bothy_first_start as first  # noqa: E402
import bothy_stick as own_folders  # noqa: E402
import bothy_to_disk as to_disk  # noqa: E402

GB, GIB = 1000 ** 3, 1024 ** 3

# The first start: how the stick is divided -------------------------------------------------------------------
DUMP = """label: gpt
label-id: 11111111-2222-3333-4444-555555555555
device: /dev/sda
unit: sectors
first-lba: 2048
last-lba: 14868446
sector-size: 512

/dev/sda1 : start=        2048, size=        2048, type=21686148-6449-6E6F-744E-656564454649, uuid=A, name="bothy-bios"
/dev/sda2 : start=        4096, size=      524288, type=C12A7328-F81F-11D2-BA4B-00A0C93EC93B, uuid=B, name="bothy-start"
/dev/sda3 : start=      528384, size=    12083200, type=4F68BCE3-E8CD-4DB1-96E7-FBCAF984B709, uuid=C, name="bothy-system"
/dev/sda4 : start=    12611584, size=     2252800, type=EBD0A0A2-B9E5-4433-87C0-68B6B72699C7, uuid=D, name="bothy-drive"
"""
assert [first.system_size(n * GB) for n in (8, 16, 32, 512)] == [0, 8 * GIB, 12 * GIB, 12 * GIB]
table = first.new_table(DUMP, 8 * GIB).splitlines()
rows = [line for line in table if " : start=" in line]
assert len(rows) == 4 and rows[:2] == DUMP.splitlines()[8:10] and not any(line.startswith("last-lba") for line in table)
assert f"size={8 * GIB // 512}," in rows[2] and "uuid=C" in rows[2] and "start=      528384" in rows[2]
assert f"start={528384 + 8 * GIB // 512}," in rows[3] and "size=" not in rows[3] and "uuid=D" in rows[3], "the drive keeps its id: fstab names it"
assert first.new_table(DUMP, 0) is None and first.new_table(DUMP, 5 * GIB) is None, "it never shrinks"
assert first.new_table(DUMP.replace("bothy-drive", "data"), 8 * GIB) is None and first.new_table("label: gpt\n", 8 * GIB) is None
assert first.set_layout("A=1\nXKB_DEFAULT_LAYOUT=us\n", "de") == "A=1\nXKB_DEFAULT_LAYOUT=de\n"
assert first.set_layout("A=1", "de") == "A=1\nXKB_DEFAULT_LAYOUT=de\n" and first.set_layout("", "fr") == "XKB_DEFAULT_LAYOUT=fr\n"
assert first.new_password() != first.new_password() and len(first.new_password()) == 12
assert not set("yzaqwmöäü0o1li") & set(first.PASSWORD_LETTERS), "these are on other keys, or look alike"
print("PASS the stick fits itself to its size, and only when its partitions are the image's own")

# The first start: people choose the PIN and the password, or have them made -----------------------------------
for text, good in (("1234", True), ("0" * 16, True), ("123", False), ("0" * 17, False), ("12 34", False), ("12a4", False), ("\u0661\u0662\u0663\u0664", False)):
    assert bool(first.PIN_RULE.fullmatch(text)) is good, text
for text, good in (("long enough", True), ("a:b'\"$\\~!", True), ("short", False), ("M\u00fcller-2026", False), ("tab\tinside it", False), ("x" * 65, False)):
    assert bool(first.PASSWORD_RULE.fullmatch(text)) is good, text


def first_start(*answers, keys=True):
    """What the pages set when these are the answers (None: nobody answers): (confirmed, the PINs and passwords set)."""
    answers, done = list(answers), []
    real = {name: getattr(first, name) for name in ("ask", "ask_layout", "set_pin", "console_layout", "subprocess")}
    first.ask = lambda question, seconds=0: answers.pop(0)
    first.ask_layout = lambda environment: answers.pop(0)
    first.set_pin = lambda pin: done.append(pin or "made") or done[-1]
    first.console_layout = lambda layout: keys
    first.subprocess = types.SimpleNamespace(run=lambda command, input, **_: done.append(input))
    try:
        with contextlib.redirect_stdout(io.StringIO()) as page:
            confirmed = first.ask_all("user", "")
    finally:
        for name, value in real.items():
            setattr(first, name, value)
    assert not answers, answers
    return confirmed, done, page.getvalue()


assert first_start("de", "2468", "my own words", "")[:2] == (True, ["2468", "user:my own words\n"])
confirmed, done, page = first_start("de", "", "", "")
assert confirmed and done[0] == "made" and re.fullmatch(f"user:[{first.PASSWORD_LETTERS}]{{12}}\n", done[1]) and done[1][5:-1] in page
assert first_start("de", "12", "abcd", "2468", "short", "my own words", "")[1] == ["2468", "user:my own words\n"], "a wrong one is asked for again"
assert first_start("us", "1111", "first words", "n", "de", "2468", "other words", "")[:2] == (True, ["1111", "user:first words\n", "2468", "user:other words\n"])
for nobody in ((None, None), ("de", None, None), ("de", "2468", None, None), ("de", "2468", "my own words", None)):
    confirmed, done, _ = first_start(*nobody)
    assert not confirmed and len(done) == 2, "without a confirmation, the next start asks again"
assert first_start(None, "")[0] is False, "Enter alone doesn't confirm when nobody chose a keyboard"
assert "US keyboard" in first_start("de", "", "", "", keys=False)[2] and "US keyboard" not in first_start("us", "", "", "", keys=False)[2]
print("PASS the first start takes a PIN and password of one's own, makes missing ones, and asks again until they are confirmed")

# From the stick onto a PC's own disk --------------------------------------------------------------------------


def part(path, size=GB, **more):
    return {"path": path, "type": "part", "size": size, "mountpoints": [None], **more}


stick = {"path": "/dev/sdb", "type": "disk", "size": 32 * GB, "children": [
    part("/dev/sdb3", partlabel="bothy-system", mountpoints=["/"]), part("/dev/sdb4", partlabel="bothy-drive", mountpoints=["/data", "/mnt/bothy"])]}
windows = {"path": "/dev/nvme0n1", "type": "disk", "size": 512 * GB, "ro": False, "children": [
    part("/dev/nvme0n1p1", fstype="vfat"), part("/dev/nvme0n1p3", 500 * GB, fstype="ntfs", label="Windows")]}
assert to_disk.stick_disk([windows, stick]) is stick and to_disk.stick_disk([windows]) is None
installed = {"path": "/dev/sda", "type": "disk", "size": GB, "children": [part("/dev/sda3", partlabel="bothy-disk", mountpoints=["/"])]}
assert to_disk.stick_disk([installed]) is None, "an installed Bothy isn't a stick"
reason = lambda disk, needed=12 * GB: to_disk.why_not(disk, stick, needed)
assert reason(windows) == "" and reason(stick) == "this stick"
assert "too small" in reason(windows, 600 * GB) and "write-protected" in reason({**windows, "ro": True})
assert "in use" in reason({**windows, "children": [part("/dev/nvme0n1p1", mountpoints=["/media/x"])]})
assert "in use" in reason({**windows, "children": [part("/dev/nvme0n1p1", children=[{"path": "/dev/dm-0", "type": "crypt", "size": GB, "mountpoints": [None]}])]})
assert any("Windows" in line for line in to_disk.contents(windows))
assert to_disk.partition("/dev/nvme0n1", 3) == "/dev/nvme0n1p3" and to_disk.partition("/dev/sda", 3) == "/dev/sda3"
fstab = to_disk.new_fstab("""UUID=old  /  ext4  noatime  0  1
UUID=old2  /boot/efi  vfat  umask=0077  0  2
# The BOTHY drive
PARTUUID=x  /mnt/bothy  exfat  uid=1000  0  2
/mnt/bothy/Content  /data  none  bind  0  0
/mnt/bothy/Content/notes  /var/lib/bothy-notes  none  bind  0  0
/mnt/bothy/Content/vault  /var/lib/bothy-vault  none  bind  0  0
UUID=mine  /srv  ext4  defaults  0  2
""", "NEW", "START")
assert [line.split()[:2] for line in fstab.splitlines()] == [["UUID=NEW", "/"], ["UUID=START", "/boot/efi"], ["UUID=mine", "/srv"]]
assert to_disk.progress("    123,456,789  45%   23.45MB/s    0:01:23  \n") == "45%, 23 MB/s, 0:01:23 left" and to_disk.progress("\n") == ""
assert set(re.findall(r'say\("([^"]+)"\)', (REPO / "install/bothy_to_disk.py").read_text(encoding="utf-8"))) == set(to_disk.STEPS)
print("PASS only a free disk that is large enough can be chosen, and the new system names its own partitions")


def guided(*answers, tree=None, works=True):
    """The start menu's "Install Bothy on this PC" with these answers: (disks that were erased, whether the PC was switched
    off, the pages as text)."""
    answers, erased, commands = list(answers), [], []
    fake = {"ask": lambda question: (print(question), answers.pop(0))[1], "used": lambda at: GB, "writers": lambda: [],
            "lsblk": lambda: tree or [windows, stick], "unmount": lambda: None,
            "install": lambda disk: erased.append(disk["path"]) if works else (_ for _ in ()).throw(OSError("the disk is broken")),
            "subprocess": types.SimpleNamespace(run=lambda command, **_: commands.append(command), CalledProcessError=subprocess.CalledProcessError),
            "time": types.SimpleNamespace(monotonic=time.monotonic, sleep=lambda seconds: None)}
    real = {name: getattr(to_disk, name) for name in fake}
    vars(to_disk).update(fake)
    try:
        with contextlib.redirect_stdout(io.StringIO()) as text:
            assert to_disk.guide() == 0
    finally:
        vars(to_disk).update(real)
    assert not answers, answers
    assert max(map(len, text.getvalue().splitlines())) < 80, "every line fits the smallest screen"
    return erased, to_disk.POWER_OFF in commands, text.getvalue()


assert guided("n")[:2] == ([], False) and guided(None)[:2] == ([], False), "back to the stick's usual start"
erased, off, text = guided("", "1", "ERASE", "")
assert erased == ["/dev/nvme0n1"] and off and "Windows files" in text and all(f"{n} of 4" in text for n in (1, 2, 3, 4)) and "Bothy is on this PC" in text
assert guided("", "1", "ERQSE", "")[0] == ["/dev/nvme0n1"], "the same keys on a French keyboard"
for wrong in ("erase", "yes", "", None, "ERASE it"):
    assert guided("", "1", wrong, "n")[:2] == ([], False), wrong
assert guided("", "", "n")[:2] == ([], False) and guided("", "7", "x", "1", "ERASE", "")[0] == ["/dev/nvme0n1"], "a wrong number is asked for again"
assert guided("", "", "", "", "1", "ERASE", "")[0] == ["/dev/nvme0n1"], "from the beginning"
erased, off, text = guided("", "1", "ERASE", "n", works=False)
assert not off and "It did not work" in text and "Bothy is on this PC." not in text.replace("says that Bothy is on this PC.", "")
assert "no disk in this PC" in guided("", "n", tree=[stick])[2] and "can't be used: too small" in guided("", "n", tree=[{**windows, "size": 3 * GB}, stick])[2]
print("PASS the guided installation erases a disk only after its number and ERASE, and otherwise the stick starts as usual")

# The start menu ("sh" and awk: not on every Windows PC) ---------------------------------------------------------
ENTRIES = """### a comment
menuentry 'Bothy GNU/Linux' --class bothy --class os $menuentry_id_option 'gnulinux-simple-1234' {
\tload_video
\tif [ x$feature_platform_search_hint = xy ]; then
\t  search --no-floppy --fs-uuid --set=root 1234
\tfi
\techo\t'Loading Linux 6.12 ...'
\tlinux\t/boot/vmlinuz-6.12 root=UUID=1234 ro  quiet plymouth.enable=0
\tinitrd\t/boot/initrd.img-6.12
}
submenu 'Advanced options for Bothy GNU/Linux' $menuentry_id_option 'gnulinux-advanced-1234' {
\tmenuentry 'Bothy GNU/Linux, with Linux 6.12' --class bothy {
\t\tlinux\t/boot/vmlinuz-6.12 root=UUID=1234 ro  quiet plymouth.enable=0
\t}
}
"""
if shutil.which("sh") and shutil.which("awk"):
    with tempfile.TemporaryDirectory() as folder:
        def menu(entries, table):
            for name, text in (("linux", "cat <<'END'\n" + entries + "END\n"), ("fstab", table)):
                (Path(folder) / name).write_text(text, encoding="utf-8", newline="\n")
            return subprocess.run(["sh", str(REPO / "install/start-menu/10_bothy")], check=True, capture_output=True, text=True, encoding="utf-8",
                                  env={**os.environ, "BOTHY_FSTAB": f"{folder}/fstab", "BOTHY_GRUB_LINUX": f"{folder}/linux"}).stdout
        on_stick = menu(ENTRIES, "UUID=1  /  ext4  noatime  0  1\nPARTUUID=x  /mnt/bothy  exfat  uid=1000  0  2\n")
        own = menu(ENTRIES, "UUID=1  /  ext4  noatime  0  1\n# PARTUUID=x  /mnt/bothy  exfat  uid=1000  0  2\n")
        start = ENTRIES.replace("menuentry 'Bothy GNU/Linux' ", "menuentry 'Start Bothy' ")
        assert own == start, "a PC with Bothy on its disk only gets the other name"
        first_entry = start[start.index("menuentry"):start.index("submenu")]
        install = (first_entry.replace("Start Bothy", "Install Bothy on this PC").replace("gnulinux-simple", "bothy-install")
                   .replace("plymouth.enable=0\n", "plymouth.enable=0 bothy.install\n"))
        assert on_stick == 'if [ "${timeout}" = "2" ]; then set timeout=5; fi\n' + start.replace("submenu", install + "submenu", 1), on_stick
        assert menu("something else\n", "") == "something else\n"
        assert subprocess.run(["sh", str(REPO / "install/start-menu/10_bothy")], capture_output=True,
                              env={**os.environ, "BOTHY_FSTAB": os.devnull, "BOTHY_GRUB_LINUX": f"{folder}/missing"}).returncode, "update-grub keeps the old menu then"

        # The installer puts it on a stick, once, and nowhere else.
        top = Path(folder) / "device"
        (top / "etc/grub.d").mkdir(parents=True)
        (top / "etc/grub.d/10_linux").write_text("#!/bin/sh\n")
        (top / "etc/grub.d/10_linux").chmod(0o755)
        commands = []
        run = lambda *command, check=True: commands.append(command) or types.SimpleNamespace(returncode=0)
        path = lambda name: str(top / name.lstrip("/"))
        (top / "etc/fstab").write_text("UUID=x  /  ext4  noatime  0  1\n")
        assert own_folders.start_menu(path, run, live=True) == [] and not commands and len(os.listdir(top / "etc/grub.d")) == 1
        (top / "etc/fstab").write_text("/mnt/bothy/Content  /data  none  bind  0  0\n")
        assert own_folders.start_menu(path, run, live=True) == [] and ("update-grub",) in commands
        assert (top / "etc/grub.d/10_bothy").read_bytes() == (REPO / "install/start-menu/10_bothy").read_bytes()
        assert sorted(os.listdir(top / "etc/grub.d")) == ["10_bothy", "10_linux"]
        if os.name != "nt":
            assert os.access(top / "etc/grub.d/10_bothy", os.X_OK) and not (top / "etc/grub.d/10_linux").stat().st_mode & 0o111
            commands.clear()
            assert own_folders.start_menu(path, run, live=True) == [] and ("update-grub",) not in commands, "a second time changes nothing"
unit = (REPO / "install/systemd/bothy-install-to-disk.service").read_text(encoding="utf-8")
assert "ConditionKernelCommandLine=bothy.install\n" in unit and "Before=bothy-first-start.service basic.target" in unit
print("PASS the stick's start menu begins with the usual start, then offers to install; a PC's own disk doesn't")

# What each device makes for itself is what the installer makes.
installer = (REPO / "install/bothy-install.py").read_text(encoding="utf-8")
for name in first.DEVICE_FILES:
    assert name in installer or name.startswith(("/var/lib/", "/etc/bothy-tls", "/var/www/html/bothy-ca")), name
assert all(name in installer for name in ("install/bothy_first_start.py", "install/bothy_to_disk.py", "install/bothy_stick.py", "install/start-menu/10_bothy"))

# The folders both ways of using a stick share -----------------------------------------------------------------


def make_vault(folder, passphrase):
    folder.mkdir(parents=True, exist_ok=True)
    link = sqlite3.connect(folder / "vault.db")
    link.execute("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value BLOB NOT NULL)")
    if passphrase:
        link.execute("INSERT INTO meta VALUES ('verifier', ?)", (passphrase,))
    link.commit()
    link.close()


for mine, theirs, wanted in (("a", None, "a"), ("a", "", "a"), ("", "b", "b"), (None, None, None), ("a", "b", "b")):
    with tempfile.TemporaryDirectory() as folder:
        top = Path(folder)
        for name in ("etc", "var/lib/bothy-notes", "var/lib/bothy-translator/packages/en_de", "mnt/bothy/Content"):
            (top / name).mkdir(parents=True)
        (top / "var/lib/bothy-vault").mkdir()
        (top / "var/lib/bothy-translator/packages/en_de/model.bin").write_bytes(b"model")
        for at, passphrase in ((top / "var/lib/bothy-vault", mine), (top / "mnt/bothy/Content/vault", theirs)):
            if passphrase is not None:
                make_vault(at, passphrase)
        start = "/mnt/bothy/Content  /data  none  bind  0  0\n/mnt/bothy/Content/notes  /var/lib/bothy-notes  none  bind  0  0\n"
        (top / "etc/fstab").write_text(start)
        path = lambda name: str(top / name.lstrip("/"))
        notes = own_folders.share(path, None, live=False)
        table = (top / "etc/fstab").read_text()
        both = bool(mine and theirs)
        assert bool(notes) == both and ("/var/lib/bothy-vault" in table) != both, (mine, theirs, notes)
        assert table.startswith(start) and table.count("/var/lib/bothy-notes") == 1 and table.count("/var/lib/bothy-translator") == 1
        assert (top / "mnt/bothy/Content/translate/packages/en_de/model.bin").is_file()
        assert (top / "etc/systemd/system/bothy-vault.service.d/bothy-stick.conf").is_file() != both
        if wanted:
            link = sqlite3.connect(top / "mnt/bothy/Content/vault/vault.db")
            assert link.execute("SELECT value FROM meta").fetchone() == (wanted,)
            link.close()
        own_folders.share(path, None, live=False)
        assert (top / "etc/fstab").read_text() == table, "a second time changes nothing"
with tempfile.TemporaryDirectory() as folder:
    (Path(folder) / "fstab").write_text("UUID=x  /  ext4  noatime  0  1\n")
    assert own_folders.share(lambda name: str(Path(folder) / Path(name).name), None, live=False) == [] and len(os.listdir(folder)) == 1
print("PASS notes, vault and languages are shared on a stick, two vaults are never mixed, and other devices stay as they are")

# Drives without owners ----------------------------------------------------------------------------------------
if os.path.exists("/proc/self/mounts"):
    assert bothy_conf.keeps_owners("/proc")

# Bothy in the browser -----------------------------------------------------------------------------------------
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
    drive = Path(folder) / "drive"
    drive.mkdir()
    make = [sys.executable, "-B", str(REPO / "tools/portable/make-portable.py"), str(drive)]
    subprocess.run(make, check=True, capture_output=True)
    (drive / "Bothy/state").mkdir()
    (drive / "Bothy/state/kept").write_text("x")
    for kept in ("kiwix/linux", "python-linux/bin"):
        (drive / "Bothy" / kept).mkdir(parents=True)
    (drive / "Bothy/web/old.html").write_text("x")
    (drive / ".directory").unlink()
    (drive / ".directory").write_text("[Desktop Entry]\nIcon=mine\n")
    subprocess.run(make, check=True, capture_output=True)
    assert (drive / "Bothy/state/kept").is_file() and (drive / "Bothy/kiwix/linux").is_dir() and (drive / "Bothy/python-linux/bin").is_dir(), "an update keeps these"
    assert not (drive / "Bothy/web/old.html").exists()
    assert sorted(p.name for p in drive.iterdir()) == [".directory", ".xdg-volume-info", "Bothy", "Content", "READ ME.txt", "Start Bothy on Windows.cmd",
                                                       "autorun.inf", "start-bothy-on-linux.sh"]
    assert "Icon=mine" in (drive / ".directory").read_text(), "somebody's own file stays"
    icon = (drive / "autorun.inf").read_text(encoding="ascii").split("icon=")[1].strip().replace("\\", "/")
    ico, count = (drive / icon).read_bytes(), int.from_bytes((drive / icon).read_bytes()[4:6], "little")
    assert ico[:4] == b"\0\0\1\0" and {ico[6 + 16 * n] or 256 for n in range(count)} >= {16, 32, 48, 256}
    for n in range(count):   # each picture is where the list says, and nothing is cut off
        size, at = (int.from_bytes(ico[6 + 16 * n + k:10 + 16 * n + k], "little") for k in (8, 12))
        assert ico[at:at + 4] in (b"\x28\0\0\0", b"\x89PNG") and at + size <= len(ico)
    assert (drive / (drive / ".xdg-volume-info").read_text().split("IconFile=")[1].strip()).read_bytes()[:4] == b"\x89PNG"
    if os.name == "nt":
        assert (drive / "autorun.inf").stat().st_file_attributes & 2, "hidden"
    assert b"\r\n" in (drive / "Start Bothy on Windows.cmd").read_bytes() and b"\r" not in (drive / "start-bothy-on-linux.sh").read_bytes()
    left = [p for p in (drive / "Bothy").rglob("*") if p.suffix in (".html", ".js", ".py") and b"@BOTHY_" in p.read_bytes().replace(b"@BOTHY_*@", b"")]
    assert not [p for p in left if p.parent.name != "services"], left
    print("PASS the drive gets Bothy for the browser, and an update keeps what it remembers")

    pmtiles = bytearray(127)
    pmtiles[:8] = b"PMTiles\x03"
    pmtiles = bytes(pmtiles) + b"\r\n\x1a" * 5000   # bytes Windows would change in a text file
    (drive / "Content/maps/pmtiles").mkdir(parents=True)
    (drive / "Content/maps/pmtiles/test.pmtiles").write_bytes(pmtiles)
    log = open(Path(folder) / "log", "w+")
    process = subprocess.Popen([sys.executable, "-B", "-u", str(drive / "Bothy/bothy_portable.py"), "--port", "0", "--no-browser"], stdout=log,
                               stderr=subprocess.STDOUT, cwd=folder)
    try:
        port = None
        for _ in range(300):
            text = Path(log.name).read_text()
            if re.search(r"Open +http://127\.0\.0\.1:\d+/", text):
                port = int(text.split("http://127.0.0.1:")[1].split("/")[0])
                break
            assert process.poll() is None, text
            time.sleep(0.2)
        assert port, text
        assert "Problem:" not in text, text
        own = f"127.0.0.1:{port}"

        def call(method, path, body=None, **headers):
            link = http.client.HTTPConnection("127.0.0.1", port, timeout=20)
            link.request(method, path, None if body is None else json.dumps(body),
                         {**({"Content-Type": "application/json"} if body is not None else {}), **{k.replace("_", "-"): v for k, v in headers.items()}})
            reply = link.getresponse()
            data = reply.read()
            link.close()
            return reply, data

        for page in ("/", "/knowledge/", "/medical/", "/maps/viewer.html", "/kiwix/", "/media/", "/ops/", "/tools/", "/search/", "/settings/", "/translate/", "/vault/"):
            reply, data = call("GET", page)
            assert reply.status == 200 and b"/bothy/apps.js" in data, page
        script = call("GET", "/bothy/apps.js")[1].decode()
        assert "window.BOTHY_PORTABLE = true" in script and '"terminal"' in script and "BOTHY_PORTABLE_MODE_V1" in script
        assert len(call("GET", "/medical/data/content.js")[1]) > 100_000, "the guides that come with Bothy"
        status = json.loads(call("GET", "/api/status")[1])
        assert status["map_data"]["valid"] and status["services"]["bothy-media-api"] == "active", status
        for path in ("/api/media/status", "/api/library/downloads", "/api/maps/library", "/api/knowledge-media/api/status"):
            assert call("GET", path)[0].status == 200, path
        assert [m["name"] for m in json.loads(call("GET", "/api/maps/library")[1])["maps"]] == ["test.pmtiles"]
        reply, data = call("GET", "/maps/files/pmtiles/test.pmtiles", Range="bytes=120-300")
        assert reply.status == 206 and data == pmtiles[120:301] and reply.getheader("Content-Range") == f"bytes 120-300/{len(pmtiles)}"
        assert call("GET", "/maps/files/pmtiles/test.pmtiles", Range="bytes=999999-")[0].status == 416
        for path in ("/maps/files/../../Bothy/VERSION", "/maps/files/%2e%2e/%2e%2e/Bothy/VERSION", "/..%5c..%5cBothy%5cVERSION", "/games", "/../bothy_portable.py"):
            assert call("GET", path)[0].status == 404, path
        print("PASS its pages, services and maps answer, and nothing outside its folders does")

        assert call("GET", "/", Host="evil.example")[0].status == 403
        assert call("GET", "/api/settings/auth/status", Host=f"evil.example:{port}")[0].status == 403
        reply, data = call("GET", "/api/settings/auth/status")
        token, cookie = json.loads(data)["csrf_token"], reply.getheader("Set-Cookie").split(";")[0]
        assert "HttpOnly" in reply.getheader("Set-Cookie") and "SameSite=Strict" in reply.getheader("Set-Cookie")
        sync, ask = "/api/settings/gateway/notes/sync", {"kind": "note", "since": 0, "changes": [], "writer": "check"}
        good = {"Origin": f"http://{own}", "Cookie": cookie, "X_Bothy_CSRF": token}
        assert call("POST", sync, ask, **good)[0].status == 200
        assert (drive / "Content/notes/notes.db").is_file(), "the notes are with the content, for the stick's own system too"
        for change in ({"Origin": "http://evil.example"}, {"Origin": "null"}, {"X_Bothy_CSRF": "wrong"}, {"Cookie": "bothy_settings_session=a.b"}):
            assert call("POST", sync, ask, **{**good, **change})[0].status in (401, 403), change
        assert call("POST", "/api/settings/action", {}, **good)[0].status == 503

        site = {"Origin": f"http://{own}"}
        phrase = json.loads(call("GET", "/api/translate/phrases")[1])["phrases"][0]["translations"]
        answer = json.loads(call("POST", "/api/translate/translate", {"text": phrase["en"], "source": "en", "target": "ur"}, **site)[1])
        assert answer["translation"] == phrase["ur"], answer
        assert call("POST", "/api/settings/gateway/translator/packs/status", {}, **good)[0].status == 200
        assert call("POST", "/api/translate/worker/stop", {}, **site)[0].status == 503, "only through the gateway"
        if '"vault"' not in script:  # it is off when this Python has no encryption library
            new = {"password": "a passphrase for the check", "confirm": "a passphrase for the check"}
            assert call("POST", "/api/vault/setup", new, Origin="http://evil.example")[0].status == 403
            made = json.loads(call("POST", "/api/vault/setup", new, **site)[1])
            opened = {"X_Vault_Session": made["token"]}
            assert call("POST", "/api/vault/items", {"kind": "note", "payload": {"title": "secret title", "body": "x"}}, **site, **opened)[0].status == 201
            assert b"secret title" in call("GET", "/api/vault/items", **opened)[1] and call("GET", "/api/vault/items")[0].status == 401
            assert not [p for p in (drive / "Content/vault").rglob("*") if p.is_file() and b"secret title" in p.read_bytes()]
            print("PASS Vault and Translate work there, and the vault on the drive is encrypted")
        print("PASS a change needs its own page and session; other websites and names are refused")
    finally:
        process.terminate()
        process.wait(15)
        log.close()

# The browser version's libraries are those of the installed Bothy.
sys.path.insert(0, str(REPO / "tools/portable"))
import programs  # noqa: E402
wanted = [line.strip().lower().replace("==", " ") for line in (REPO / "install/requirements-translator.txt").read_text().splitlines()
          if line.strip() and not line.startswith("#")]
assert not set(wanted) - {name.lower() for name in programs.LIBRARIES}, "change programs.py and requirements-translator.txt together"

# An update never fails because of these programs: without internet, or with a slow connection, the old ones stay.
make_portable = importlib.util.module_from_spec(importlib.util.spec_from_file_location("make_portable", REPO / "tools/portable/make-portable.py"))
make_portable.__spec__.loader.exec_module(make_portable)


class Slow:
    """An internet connection that brings a little and never ends."""
    def __enter__(self): return self
    def __exit__(self, *_): pass
    def read(self, _): return b"x"


def offline(*_, **__):
    raise urllib.error.URLError("no internet")


with tempfile.TemporaryDirectory() as folder:
    top = Path(folder)
    (top / "Bothy").mkdir()
    (top / "Bothy/PROGRAMS.txt").write_text("older ones")
    make_portable.ROOM, get, fetch = 0, urllib.request.urlopen, make_portable.fetch
    make_portable.fetch = lambda to, minutes: fetch(to, minutes / 1200)   # half a second for ten minutes
    try:
        for connection in (offline, lambda *_, **__: Slow()):
            urllib.request.urlopen = connection
            assert make_portable.fetched(top, top / "new") is None
    finally:
        urllib.request.urlopen = get
    (top / "Bothy/PROGRAMS.txt").write_text(make_portable.programs_text(), encoding="utf-8")
    make_portable.fetch = None   # not even asked for
    assert make_portable.fetched(top, top / "new") is None
print("PASS an update goes on with the old programs when the new ones can't be downloaded in time")
print("All stick checks passed.")
