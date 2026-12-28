#!/usr/bin/env python3
"""BOTHY_FIRST_START_V1: what a Bothy made from a ready disk image (tools/image/) does the first time it starts.

An image is the same for everybody, so it holds no secrets: the installer's --image leaves them out. Here each
stick gets its own, before any Bothy service or the kiosk runs (bothy-first-start.service):

  1. the system partition and the BOTHY drive grow to the size of the stick
  2. the keys, tokens and https:// certificate, with the installer's own make_secrets()
  3. on the screen: the keyboard layout, and a new Settings PIN and password for the desktop user, to write down

The PIN and the password are kept only as hashes. Until somebody confirms them with Enter, every start makes and
shows new ones, so a stick started without a keyboard, or switched off too early, never ends up with a PIN nobody
knows. After that TODO is gone and the service has nothing left to do.
"""
import argparse
import importlib.util
import json
import os
import re
import secrets
import select
import shutil
import subprocess
import sys
import termios
import time

HERE = os.path.dirname(os.path.abspath(__file__))
TODO = "/var/lib/bothy/first-start"
KEYS = "keys made"           # a line in it, once they are
SET_PIN = "/usr/local/sbin/bothy-settings-set-pin"
DRIVE = "/mnt/bothy"         # the stick's exFAT partition, which other computers can open too
CONTENT_MOUNT = "/data"      # its Content folder
NOTES_MOUNT = "/var/lib/bothy-notes"   # its Content/notes, so the notes are the same in the browser version
# What each device makes for itself; a folder stands for what is in it. An image has none of them (check-image.py),
# and a disk copied from a stick gets new ones (bothy_to_disk.py).
DEVICE_FILES = ("/etc/bothy-settings/security.json", "/etc/bothy-settings/audit.key", "/etc/bothy-api-gateway",
                "/etc/bothy-native-webbrowser/token", "/var/www/html/assets/bothy-webbrowser/config.js", "/etc/bothy-tls",
                "/var/www/html/bothy-ca.crt", "/var/lib/systemd/random-seed", "/var/lib/systemd/credential.secret",
                "/var/lib/NetworkManager/secret_key")
COPY = "/var/lib/bothy/drive-copy"
MAKING_ROOM = "  Making room for the full size of this stick. This happens once and takes a few minutes; don't unplug it."
SECTOR, GIB, GB = 512, 1024 ** 3, 1000 ** 3
WAIT_SECONDS = 180          # without an answer (no keyboard), the Bothy starts anyway
PASSWORD_LENGTH = 12
# Letters that are on the same key of all the layouts below, and that can't be mistaken for one another.
PASSWORD_LETTERS = "bcdefghjknprstuvx"
LAYOUTS = (("us", "English (US)"), ("gb", "English (UK)"), ("de", "Deutsch"), ("ch", "Schweiz"), ("fr", "Français"),
           ("es", "Español"), ("it", "Italiano"), ("pt", "Português"))


def new_password():
    return "".join(secrets.choice(PASSWORD_LETTERS) for _ in range(PASSWORD_LENGTH))


def set_layout(text, layout):
    """The kiosk's environment file (~/.config/labwc/environment) with another keyboard layout."""
    line = f"XKB_DEFAULT_LAYOUT={layout}"
    if re.search(r"^XKB_DEFAULT_LAYOUT=.*$", text, re.M):
        return re.sub(r"^XKB_DEFAULT_LAYOUT=.*$", line, text, flags=re.M)
    return text + ("" if text.endswith("\n") or not text else "\n") + line + "\n"


def system_size(disk_bytes):
    """How large the system partition becomes on a stick of this size; the BOTHY drive gets the rest."""
    if disk_bytes >= 28 * GB:
        return 12 * GIB
    if disk_bytes >= 14 * GB:
        return 8 * GIB
    return 0  # an 8 GB stick stays as it was written


def new_table(dump, wanted):
    """sfdisk's dump of the stick with the system partition (3) at the wanted size and the drive (4) after it, to the
    end; None when nothing would change or the partitions aren't the image's own."""
    head, rows = [], []
    for line in dump.splitlines():
        (rows if re.match(r"\S+\s*:\s*start=", line) else head).append(line)
    if len(rows) != 4 or 'name="bothy-system"' not in rows[2] or 'name="bothy-drive"' not in rows[3]:
        return None
    number = lambda row, key: int(re.search(rf"\b{key}=\s*(\d+)", row)[1])
    start, size = number(rows[2], "start"), number(rows[2], "size")
    sectors = wanted // SECTOR
    if sectors <= size:
        return None
    rows[2] = re.sub(r"\bsize=\s*\d+", f"size={sectors}", rows[2])
    rows[3] = re.sub(r"\bsize=\s*\d+,\s*", "", re.sub(r"\bstart=\s*\d+", f"start={start + sectors}", rows[3]))
    return "\n".join([line for line in head if not line.startswith("last-lba")] + rows) + "\n"


def output(*command):
    return subprocess.run(command, check=True, capture_output=True, text=True).stdout


def mounted(at):
    return subprocess.run(["findmnt", "-n", "--mountpoint", at], capture_output=True).returncode == 0


def fit_to_stick():
    """Make the system partition and the BOTHY drive as large as the stick allows.

    An exFAT drive can't grow, so what is on it moves to the system partition, the drive is made anew at its full
    size, and everything moves back. A stick that is unplugged on the way carries on at its next start: COPY exists
    exactly while it holds everything. It is called COPY.part until it is complete, and COPY.done from the moment the
    drive has everything again, before the first file of it is deleted."""
    for leftover in (COPY + ".part", COPY + ".done"):
        shutil.rmtree(leftover, ignore_errors=True)
    root = output("findmnt", "-n", "-o", "SOURCE", "/").strip()
    disk = output("lsblk", "-n", "--paths", "-o", "PKNAME", root).split()
    if not disk:
        return
    disk = disk[0]
    drive = f"{disk}{'p' if disk[-1].isdigit() else ''}4"   # /dev/sda4, /dev/mmcblk0p4
    bytes_ = int(output("blockdev", "--getsize64", disk))
    if not os.path.isdir(COPY):
        table = new_table(output("sfdisk", "--dump", disk), system_size(bytes_))
        if table is None:
            return
        if not mounted(DRIVE):
            raise OSError("the BOTHY drive can't be opened")
        used = int(output("du", "-s", "--block-size=1", DRIVE).split()[0])
        free = os.statvfs("/").f_bavail * os.statvfs("/").f_frsize
        if used > free - 300 * 1024 ** 2:
            raise OSError("the BOTHY drive already holds more than fits beside the system; its size stays as it is")
        print(MAKING_ROOM, flush=True)
        subprocess.run(["cp", "-r", "--preserve=timestamps", DRIVE, COPY + ".part"], check=True)
        os.sync()
        with open(COPY + ".table", "w") as fh:
            fh.write(table)
            fh.flush()
            os.fsync(fh.fileno())
        os.rename(COPY + ".part", COPY)
        os.sync()
    else:
        print(MAKING_ROOM, flush=True)
    for at in (NOTES_MOUNT, CONTENT_MOUNT, DRIVE):
        if mounted(at):
            output("umount", at)
    # The disk is in use, so sfdisk only writes the table; partx tells the kernel. An exFAT drive's old start would be
    # found again after a cut-off run, so the partition is made anew each time.
    output("sfdisk", "--relocate", "gpt-bak-std", disk)
    if os.path.exists(drive):
        output("partx", "-d", "--nr", "4", disk)
    with open(COPY + ".table") as fh:
        subprocess.run(["sfdisk", "--no-reread", "--no-tell-kernel", "--force", "--wipe", "never", disk], check=True,
                       input=fh.read(), capture_output=True, text=True)
    output("partx", "-u", "--nr", "3", disk)
    output("partx", "-a", "--nr", "4", disk)
    subprocess.run(["udevadm", "settle", "--timeout=10"], check=False)
    output("resize2fs", root)
    output("mkfs.exfat", "-L", "BOTHY", drive)
    subprocess.run(["udevadm", "settle", "--timeout=10"], check=False)
    output("mount", DRIVE)
    subprocess.run(["cp", "-r", "--preserve=timestamps", COPY + "/.", DRIVE], check=True)
    os.sync()
    for at in (CONTENT_MOUNT, NOTES_MOUNT):
        if not mounted(at):
            output("mount", at)
    os.sync()
    os.rename(COPY, COPY + ".done")
    os.sync()
    shutil.rmtree(COPY + ".done")
    os.remove(COPY + ".table")


def make_secrets(user):
    """The installer's own step, without its PIN: that one is made, and shown, below.

    What a start that was cut off left behind may be half written, so keys only count once KEYS says that they are
    safely on the disk."""
    with open(TODO, encoding="utf-8") as fh:
        if KEYS in fh.read():
            return
    for name in DEVICE_FILES:
        if os.path.isdir(name):
            for entry in os.scandir(name):
                os.unlink(entry.path)
        elif os.path.lexists(name):
            os.unlink(name)
    spec = importlib.util.spec_from_file_location("bothy_install", os.path.join(HERE, "bothy-install.py"))
    installer = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(installer)
    step = installer.Installer(argparse.Namespace(root=None, plain=True, image=False))
    step.user = user
    step.make_secrets(pin=False)
    os.sync()
    with open(TODO, "a", encoding="utf-8") as fh:
        fh.write(KEYS + "\n")
        fh.flush()
        os.fsync(fh.fileno())


def new_pin():
    result = subprocess.run([SET_PIN, "--generate", "--no-restart", "--json"], check=True, capture_output=True, text=True)
    return json.loads(result.stdout)["pin"]


def ask(question, seconds=WAIT_SECONDS):
    """A line from the keyboard, or None when nobody answers in time."""
    print(question, end="", flush=True)
    termios.tcflush(sys.stdin, termios.TCIFLUSH)  # keys pressed while the PC was still starting don't count
    ready, _, _ = select.select([sys.stdin], [], [], seconds)
    line = sys.stdin.readline() if ready else ""
    if not line:
        print()
        return None
    return line.strip()


def title(text):
    print("\033[2J\033[H\n\n  \033[1mBothy\033[0m  " + text + "\n")


def ask_layout(environment):
    title("first start")
    for number, (_, name) in enumerate(LAYOUTS, 1):
        print(f"    {number}  {name}")
    while True:
        answer = ask("\n  Your keyboard (1-%d, Enter for 1): " % len(LAYOUTS))
        if answer is None:
            return False
        if answer == "" or answer.isascii() and answer.isdigit() and 1 <= int(answer) <= len(LAYOUTS):
            break
        print("  Type a number from the list.")
    layout = LAYOUTS[int(answer or 1) - 1][0]
    try:
        with open(environment, encoding="utf-8") as fh:
            text = fh.read()
    except FileNotFoundError:
        text = ""
    owner = os.stat(os.path.dirname(environment))
    with open(environment, "w", encoding="utf-8") as fh:
        fh.write(set_layout(text, layout))
    os.chown(environment, owner.st_uid, owner.st_gid)
    return True


def show_secrets(user):
    pin, password = new_pin(), new_password()
    subprocess.run(["chpasswd"], input=f"{user}:{password}\n", check=True, text=True)
    title("write these two down")
    print("  They were made for this Bothy just now and aren't shown again.\n")
    print(f"    Settings PIN     \033[1m{pin}\033[0m")
    print("                     opens Settings from a phone or another PC\n")
    print(f"    Password         \033[1m{password}\033[0m")
    print(f"                     for sudo in the Terminal (the user's name is {user})\n")
    print("  You can change both later: the PIN in Settings, the password with passwd in the Terminal.")
    return ask("\n  Press Enter when you have written them down: ") is not None


def main():
    if os.geteuid() != 0:
        sys.exit("Run as root.")
    if not os.path.exists(TODO):
        print("The first start is done; nothing to do.")
        return 0
    sys.path.insert(0, "/usr/local/lib/bothy")
    import bothy_conf
    title("first start: preparing this Bothy")
    try:
        fit_to_stick()
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        # Bothy runs without it, just with less space.
        print(f"  The stick's full size can't be used yet: {exc} {getattr(exc, 'stderr', '') or ''}", file=sys.stderr)
    make_secrets(bothy_conf.USER)
    answered = ask_layout(os.path.join(bothy_conf.HOME, ".config/labwc/environment"))
    if show_secrets(bothy_conf.USER) and answered:
        os.sync()  # the PIN, password and keyboard layout first
        os.remove(TODO)
        os.sync()
        title("starting")
    else:
        title("starting. The next start shows a new PIN and password")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:  # noqa: BLE001 - say it on the screen; the log has the rest
        print(f"\n  The first start didn't work: {type(exc).__name__}: {exc}\n"
              "  Bothy tries again at the next start: switch the PC off and on.", flush=True)
        time.sleep(30)
        raise
