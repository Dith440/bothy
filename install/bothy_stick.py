#!/usr/bin/env python3
"""BOTHY_STICK_V1: what a Bothy USB stick keeps on its BOTHY drive beside the content.

The notes, the vault and Translate's languages are the same in the browser version (portable/), which has them in
the drive's Content folder. The services look for them under /var/lib, so there these folders are mounted. The
installer sets that up (share), also on a stick that was made before a folder was shared. It also gives the stick's
start menu its entries (start_menu).
"""
import os
import shutil
import sqlite3
import struct
import sys

DRIVE = "/mnt/bothy"         # the stick's exFAT partition, which other computers can open too
CONTENT = "/data"            # its Content folder
# The folder in Content: what it is, where its service has it, the service's units, its account.
SHARED = {
    "notes": ("notes", "/var/lib/bothy-notes", ("bothy-notes.service",), "bothy"),
    "vault": ("vault", "/var/lib/bothy-vault", ("bothy-vault.service", "bothy-vault.socket"), "bothy-vault"),
    "translate": ("translation languages", "/var/lib/bothy-translator", ("bothy-translator-api.service",), "www-data"),
}
MOUNTS = tuple(at for _, at, _, _ in SHARED.values())
INSTALL_UNIT = "bothy-install-to-disk.service"   # what "Install Bothy on this PC" in the start menu runs
DROP_IN = "bothy-stick.conf"
UNIT = """[Unit]
WantsMountsFor={at}

[Service]
# exFAT keeps no owners: systemd must not set one, and everything on the drive belongs to the user and this group.
StateDirectory=
SupplementaryGroups=bothy
ReadWritePaths={at}
"""
# What gives the drive Bothy's icon: Windows reads the first file, the file managers of GNOME, Cinnamon, Xfce and
# others the second one, KDE's Dolphin the third.
ICON_FILES = {
    "autorun.inf": "[autorun]\r\nicon=Bothy\\bothy.ico\r\n",
    ".xdg-volume-info": "[Volume Info]\nIconFile=Bothy/bothy.png\n",
    ".directory": "[Desktop Entry]\nIcon=./Bothy/bothy.png\n",
}


def icon(drive):
    """Give the drive Bothy's icon. Files of these names that somebody else put there stay as they are."""
    for name, text in ICON_FILES.items():
        path = os.path.join(drive, name)
        try:
            if os.path.lexists(path):
                with open(path, "rb") as fh:
                    if fh.read(4096) != text.encode():
                        continue
            else:
                with open(path, "wb") as fh:
                    fh.write(text.encode())
            hide(path)
        except OSError as error:   # only the icon is missing then, such as when a virus scanner guards autorun.inf
            print(f"  The drive keeps its old icon ({name}: {error.strerror or error})")


def hide(path):
    """Set the file's "hidden" attribute, which Windows goes by; Linux has it on FAT and exFAT drives only."""
    if sys.platform == "win32":
        import ctypes
        ctypes.windll.kernel32.SetFileAttributesW(str(path), 0x2)
        return
    import fcntl
    get, put, hidden = 0x80047210, 0x40047211, 0x2   # FAT_IOCTL_GET_ATTRIBUTES, FAT_IOCTL_SET_ATTRIBUTES
    fd = os.open(path, os.O_RDONLY)
    try:
        now = struct.unpack("I", fcntl.ioctl(fd, get, bytes(4)))[0]
        fcntl.ioctl(fd, put, struct.pack("I", now | hidden))
    except OSError:
        pass   # another file system, or an older kernel: the file is just not hidden
    finally:
        os.close(fd)


def vault_in_use(folder):
    """Whether somebody made a vault here: only then its database has a passphrase to check."""
    database = os.path.join(folder, "vault.db")
    if not os.path.isfile(database):
        return False
    try:
        link = sqlite3.connect(database)
        try:
            return link.execute("SELECT 1 FROM meta WHERE key='verifier'").fetchone() is not None
        finally:
            link.close()
    except sqlite3.Error:
        return True  # it can't be read: leave it alone


def move_in(folder, own, drive):
    """Copy what the service has into the drive's folder. Returns why not, if that would lose something."""
    if not os.path.isdir(own) or not os.listdir(own):
        return ""
    if folder == "vault":
        if vault_in_use(drive):
            return "both have a vault. To make them one, restore a backup of the one in the other" if vault_in_use(own) else ""
        for name in ("vault.db", "vault.db-wal", "vault.db-shm"):  # without a passphrase there is nothing in it
            if os.path.exists(os.path.join(drive, name)):
                os.remove(os.path.join(drive, name))
    size = sum(os.path.getsize(os.path.join(at, name)) for at, _, names in os.walk(own) for name in names)
    if size > shutil.disk_usage(drive).free - 50 * 1024 ** 2:
        return "the BOTHY drive has no room for them"
    shutil.copytree(own, drive, dirs_exist_ok=True, copy_function=shutil.copyfile)
    os.sync()
    return ""


def read_mounts(path):
    """The device's fstab, and what it mounts where."""
    try:
        with open(path("/etc/fstab"), encoding="utf-8") as fh:
            table = fh.read()
    except FileNotFoundError:
        return "", []
    return table, [line.split()[:2] for line in table.splitlines() if line.strip() and not line.lstrip().startswith("#")]


def start_menu(path, run, live):
    """Give the stick's start menu "Install Bothy on this PC", also on a stick that was made before it had that; does
    nothing on other devices. Returns notes for the user."""
    debian, own = path("/etc/grub.d/10_linux"), path("/etc/grub.d/10_bothy")
    if [f"{DRIVE}/Content", CONTENT] not in read_mounts(path)[1] or not os.path.isfile(debian):
        return []
    run("systemctl", "enable", INSTALL_UNIT)
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "start-menu/10_bothy"), "rb") as fh:
        new = fh.read()
    old = None
    if os.path.isfile(own):
        with open(own, "rb") as fh:
            old = fh.read()
    if old == new and not os.stat(debian).st_mode & 0o111:
        return []
    with open(own + ".bothy-new", "wb") as fh:   # not executable yet, so update-grub leaves it alone
        fh.write(new)
        fh.flush()
        os.fsync(fh.fileno())
    os.chmod(own + ".bothy-new", 0o755)
    os.replace(own + ".bothy-new", own)
    os.chmod(debian, 0o644)   # 10_bothy runs it; on its own it would write its entries a second time
    if live and run("update-grub", check=False).returncode:   # an image gets its menu at the end (build-image.sh)
        return ["The start menu stays as it was, without \"Install Bothy on this PC\". Try again: sudo update-grub"]
    return []


def share(path, run, live):
    """Mount the drive's folders where the services look for them; does nothing on other devices.

    path(p) is p inside the install root; live: the services of this device are running. Returns notes for the user."""
    table, mounts = read_mounts(path)
    if [f"{DRIVE}/Content", CONTENT] not in mounts or live and not os.path.ismount(DRIVE):
        return []
    notes, added = [], []
    for folder, (title, at, units, account) in SHARED.items():
        source = f"{DRIVE}/Content/{folder}"
        own, drive = path(at), path(source)
        os.makedirs(drive, exist_ok=True)
        if [source, at] not in mounts:
            if live:
                run("systemctl", "stop", *units, check=False)
            problem = move_in(folder, own, drive)
            if problem:
                notes.append(f"The {title} here and in the stick's browser version stay separate: {problem}.")
                continue
            if not os.path.isdir(own):  # used when the drive is missing
                os.makedirs(own)
                os.chmod(own, 0o700)
                shutil.chown(own, account, account)
            table += (f"{source}  {at}  none  bind,nofail,x-systemd.before=basic.target,"
                      f"x-systemd.requires-mounts-for={DRIVE}  0  0\n")
            added.append(at)
        for unit in units:
            if unit.endswith(".service"):
                os.makedirs(path(f"/etc/systemd/system/{unit}.d"), exist_ok=True)
                with open(path(f"/etc/systemd/system/{unit}.d/{DROP_IN}"), "w", encoding="utf-8") as fh:
                    fh.write(UNIT.format(at=at))
    if added:
        with open(path("/etc/fstab.bothy-new"), "w", encoding="utf-8") as fh:
            fh.write(table)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(path("/etc/fstab.bothy-new"), path("/etc/fstab"))
        if live:
            run("systemctl", "daemon-reload")
            for at in added:
                run("mount", at)
    return notes
