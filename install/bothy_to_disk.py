#!/usr/bin/env python3
"""BOTHY_TO_DISK_V1: puts the Bothy that runs from a stick on this PC's own disk.

Two ways lead here: "Install Bothy on this PC" in the stick's start menu, which goes through it page by page before
anything else of Bothy starts (--guided, bothy-install-to-disk.service), and sudo bothy install-to-disk in the Terminal.

It lists the PC's disks, asks which one, and says what is on it. Everything on that disk is deleted, so it only goes
on after the word ERASE is typed. Then the disk gets the stick's system and content (maps, books, media, notes, vault), and
starts by itself without the stick, on UEFI and on old BIOS PCs.

It becomes a Bothy of its own: its keys, PIN and password are made on its first start (bothy_first_start.py), so a
lost stick doesn't open the laptop. The stick stays as it is.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(os.path.dirname(HERE), "services/common"), "/usr/local/lib/bothy"]
import bothy_cli  # noqa: E402
import bothy_first_start as first_start  # noqa: E402
from bothy_stick import DROP_IN, MOUNTS, SHARED  # noqa: E402

TARGET = "/run/bothy-disk"
GIB = 1024 ** 3
ROOM = 4 * GIB          # free space the new system needs beside what is copied
WORD = "ERASE"
SAME_KEYS = "ERQSE"      # what these keys give on a French keyboard, as long as the stick still takes it for a US one
PAGES = 4
# Not "systemctl poweroff": that asks logind over D-Bus, which waits for this program to end, and gives up only after a
# minute or so.
POWER_OFF = ("systemctl", "start", "poweroff.target", "--job-mode=replace-irreversibly", "--no-block")
STEPS = ("Preparing the disk", "Copying the system", "Copying your content", "Making it a Bothy of its own", "Making it start")
TABLE = """label: gpt
first-lba: 2048
size=1MiB, type=21686148-6449-6E6F-744E-656564454649, name="bothy-bios"
size=512MiB, type=C12A7328-F81F-11D2-BA4B-00A0C93EC93B, name="bothy-start"
type=4F68BCE3-E8CD-4DB1-96E7-FBCAF984B709, name="bothy-disk"
"""


class Stop(Exception):
    """Something the person at the keyboard can act on."""


def output(*command, **kw):
    return subprocess.run(command, check=True, capture_output=True, text=True, **kw).stdout


def stick_disk(tree):
    """The disk this Bothy runs from, when that is a stick made from the image; else None."""
    for disk in tree:
        labels = {part.get("partlabel"): part for part in disk.get("children") or []}
        system = labels.get("bothy-system")
        if system and "bothy-drive" in labels and "/" in (system.get("mountpoints") or []):
            return disk
    return None


def below(node):
    for child in node.get("children") or []:
        yield child
        yield from below(child)


def why_not(disk, stick, needed):
    """Why Bothy can't go on this disk, or "" when it can."""
    if disk["path"] == stick["path"]:
        return "this stick"
    if disk.get("ro"):
        return "write-protected"
    if disk["size"] < needed:
        return f"too small, {needed / 1e9:.0f} GB needed"
    parts = [disk, *below(disk)]
    if any(point for part in parts for point in part.get("mountpoints") or []):
        return "in use: eject it first"
    if any(part["type"] not in ("disk", "part") for part in parts):
        return "in use by another system on this PC"
    return ""


def contents(disk):
    """What is on a disk, in words: the partitions with a name or a known kind."""
    kinds = {"ntfs": "Windows files", "BitLocker": "Windows files (locked with BitLocker)", "apfs": "macOS",
             "ext4": "Linux files", "btrfs": "Linux files", "xfs": "Linux files", "crypto_LUKS": "encrypted Linux files",
             "LVM2_member": "Linux files", "exfat": "files", "vfat": "start-up files or a small drive"}
    found = []
    for part in below(disk):
        kind = kinds.get(part.get("fstype") or "")
        if kind:
            name = f' "{part["label"]}"' if part.get("label") else ""
            found.append(f"{kind}{name}, " + (f"{part['size'] / 1e9:.0f} GB" if part["size"] >= 1e9 else "less than 1 GB"))
    return found


def partition(disk, number):
    """/dev/sda + 3 is /dev/sda3; /dev/nvme0n1 + 3 is /dev/nvme0n1p3."""
    return f"{disk}{'p' if disk[-1].isdigit() else ''}{number}"


def new_fstab(old, system_uuid, start_uuid):
    """The stick's fstab for the new disk: its own partitions, and no BOTHY drive."""
    keep = [line for line in old.splitlines() if line.strip() and not line.lstrip().startswith("#")
            and line.split()[1] not in ("/", "/boot/efi", "/mnt/bothy", "/data", *MOUNTS)]
    return "\n".join([f"UUID={system_uuid}  /  ext4  noatime,errors=remount-ro  0  1",
                      f"UUID={start_uuid}  /boot/efi  vfat  umask=0077,nofail  0  2", *keep]) + "\n"


def used(at):
    fs = os.statvfs(at)
    return (fs.f_blocks - fs.f_bfree) * fs.f_frsize


def say(title):
    bothy_cli.step(STEPS.index(title) + 1, len(STEPS), title, bothy_cli.fancy())


def paint(text, code):
    return bothy_cli.style(text, code, bothy_cli.fancy())


def page(number, text, lines):
    """The next page of the guided way, with room for this many lines."""
    first_start.title(f"{number} of {PAGES}  /  {text}", lines, "Install on this PC")


def ask(question):
    """What is typed, as long as it takes; None when there is no keyboard to ask any more."""
    return first_start.ask(question, None)


def choose(tree, guided=False):
    """Ask for the disk, and for the word that lets it be erased. Until both are there, nothing changes."""
    stick = stick_disk(tree)
    if not stick:
        raise Stop("This only works on a Bothy that was started from a Bothy USB stick.")
    needed = used("/") + (used("/data") if os.path.ismount("/data") else 0) + ROOM
    quiet = bothy_cli.DIM
    disks, lines = [], []
    for disk in tree:
        if disk["type"] != "disk" or disk["size"] < GIB or disk["path"].startswith(("/dev/zram", "/dev/fd")):
            continue
        reason = why_not(disk, stick, needed)
        name = f"{' '.join((disk.get('model') or 'disk').split())}, {disk['size'] / 1e9:.0f} GB"
        if reason:
            lines.append(paint(f"  -  {name}  ({disk['path']})  can't be used: {reason}", quiet))
            continue
        disks.append(disk)
        lines.append(f"  {paint(str(len(disks)), '1;' + bothy_cli.BLUE)}  {paint(name, '1')}  {paint('(' + disk['path'] + ')', quiet)}")
        lines += [f"     {line}" for line in contents(disk)]
    if guided:
        page(2, "The disk for Bothy", len(lines) + 4)
    else:
        print("\n  Bothy can move onto this PC's own disk. The PC then starts Bothy without the stick.\n")
    print("\n".join(lines))
    if not disks:
        raise Stop("There is no disk in this PC that Bothy can go on.")
    number = "1" if len(disks) == 1 else f"1-{len(disks)}"
    while True:
        answer = ask(f"\n  Which disk? {paint(f'[{number}, Enter stops]', quiet)} > ")
        if not answer:
            raise Stop("Nothing was changed.")
        if answer.isascii() and answer.isdigit() and 1 <= int(answer) <= len(disks):
            break
        bothy_cli.problem(f"Type the number in front of the disk: {number}.", bothy_cli.fancy())
    disk = disks[int(answer) - 1]
    name = " ".join((disk.get("model") or "this disk").split())
    if guided:
        page(3, "Delete everything on it", len(contents(disk)) + 6)
    else:
        print()
    print(paint(f"  Everything on {name} ({disk['size'] / 1e9:.0f} GB) will be deleted:", "1;" + bothy_cli.DANGER))
    print("  Windows or any other system, programs and files. This can't be undone.")
    if guided and contents(disk):
        print("\n  On it now:\n" + "\n".join(f"     {line}" for line in contents(disk)))
    if ask(f"\n  Type {paint(WORD, '1;' + bothy_cli.DANGER)} in capital letters to go on, anything else stops > ") not in (WORD, SAME_KEYS):
        raise Stop("Nothing was changed.")
    # The same disk must still be there under the same name: a drive may have been swapped while this waited.
    now = next((d for d in lsblk() if d["path"] == disk["path"]), None)
    if not now or (now["size"], now.get("serial"), why_not(now, stick, needed)) != (disk["size"], disk.get("serial"), ""):
        raise Stop("That disk changed in the meantime. Nothing was changed; start again.")
    return disk


def lsblk():
    # Without NAME, lsblk lists partitions beside their disk instead of below it.
    return json.loads(output("lsblk", "--json", "--bytes", "--paths", "-o",
                             "NAME,PATH,TYPE,SIZE,MODEL,SERIAL,RO,FSTYPE,LABEL,PARTLABEL,MOUNTPOINTS"))["blockdevices"]


def inside(*command, **kw):
    return subprocess.run(["chroot", TARGET, "/usr/bin/env", "-i", "PATH=/usr/sbin:/usr/bin:/sbin:/bin", "HOME=/root",
                           "LANG=C.UTF-8", *command], check=True, capture_output=True, text=True, **kw)


def unmount():
    points = [line.split()[1] for line in open("/proc/self/mounts", encoding="utf-8")]
    for at in sorted((p for p in points if p == TARGET or p.startswith(TARGET + "/")), reverse=True):
        if subprocess.run(["umount", at], capture_output=True).returncode:
            subprocess.run(["umount", "-l", at], check=False)


def progress(text):
    """What rsync says about the whole copy, in short: "1,234,567  45%   23.45MB/s    0:01:23" is "45%, 23 MB/s, 0:01:23 left"."""
    found = re.search(r"(\d+)%\s+([\d.]+)([kMG]?)B/s\s+([\d:]+)", text)
    return f"{found[1]}%, {float(found[2]):.0f} {found[3]}B/s, {found[4]} left" if found else ""


def copy(source, target, *options):
    command = ["rsync", "-x", "--info=progress2", "--outbuf=N", "--no-inc-recursive", *options, source.rstrip("/") + "/", target.rstrip("/") + "/"]
    with bothy_cli.Working("Looking at what there is to copy", bothy_cli.fancy()) as line, \
            subprocess.Popen(command, stdout=subprocess.PIPE, text=True, errors="replace") as process:
        for part in process.stdout:   # text mode: each \r of the progress line counts as the end of a line
            line.text = progress(part) or line.text
    if process.returncode:
        raise subprocess.CalledProcessError(process.returncode, command)


def working(text):
    return bothy_cli.Working(text, bothy_cli.fancy())


def install(disk):
    import bothy_conf
    say("Preparing the disk")
    path = disk["path"]
    start, system = partition(path, 2), partition(path, 3)
    with working("New partitions"):
        output("sfdisk", "--quiet", "--wipe", "always", "--wipe-partitions", "always", path, input=TABLE)
        subprocess.run(["udevadm", "settle", "--timeout=20"], check=False)
        output("mkfs.vfat", "-F", "32", "-n", "BOTHYBOOT", start)
        output("mkfs.ext4", "-q", "-F", "-L", "bothy-disk", system)
        os.makedirs(TARGET, exist_ok=True)
        output("mount", "-o", "noatime", system, TARGET)

    say("Copying the system")
    copy("/", TARGET, "-aHAX", "--numeric-ids", "--exclude=/tmp/*", "--exclude=/var/tmp/*", "--exclude=/var/log/journal/*",
         "--exclude=/swapfile", f"--exclude={first_start.COPY}*", f"--exclude=/etc/systemd/system/*.d/{DROP_IN}")
    user = bothy_conf.USER
    say("Copying your content")
    shared = {folder: (at, account) for folder, (_, at, _, account) in SHARED.items() if os.path.ismount(at)}
    if os.path.isdir("/data"):
        copy("/data", TARGET + "/data", "-rt", f"--chown={user}:{user}", "--chmod=D755,F644",
             *(f"--exclude=/{folder}" for folder in shared))
    for at, account in shared.values():
        copy(at, TARGET + at, "-rt", f"--chown={account}:{account}", "--chmod=D700,F600")
        os.chmod(TARGET + at, 0o700)
        shutil.chown(TARGET + at, account, account)

    say("Making it a Bothy of its own")
    for name in first_start.DEVICE_FILES:
        if os.path.isdir(TARGET + name):
            for entry in os.scandir(TARGET + name):
                os.unlink(entry.path)
        elif os.path.lexists(TARGET + name):
            os.unlink(TARGET + name)
    open(TARGET + "/etc/machine-id", "w").close()
    os.makedirs(os.path.dirname(TARGET + first_start.TODO), exist_ok=True)
    open(TARGET + first_start.TODO, "w").close()
    uuid = lambda part: output("blkid", "-p", "-s", "UUID", "-o", "value", part).strip()
    with open("/etc/fstab", encoding="utf-8") as fh:
        table = new_fstab(fh.read(), uuid(system), uuid(start))
    with open(TARGET + "/etc/fstab", "w", encoding="utf-8") as fh:
        fh.write(table)
    os.makedirs(TARGET + "/boot/efi", exist_ok=True)
    output("mount", start, TARGET + "/boot/efi")
    for name in ("dev", "dev/pts", "proc", "sys"):
        output("mount", "--bind", "/" + name, f"{TARGET}/{name}")
    output("mount", "-t", "tmpfs", "tmpfs", TARGET + "/run")
    # The installer's own step gives the shared folders their group again: exFAT kept no owners.
    inside("python3", "-c", "import argparse, importlib.util, sys\n"
           "sys.path.insert(0, '/usr/local/lib/bothy')\nimport bothy_conf\n"
           "spec = importlib.util.spec_from_file_location('bothy_install', sys.argv[1])\n"
           "installer = importlib.util.module_from_spec(spec); spec.loader.exec_module(installer)\n"
           "step = installer.Installer(argparse.Namespace(root=None, plain=True, image=False))\n"
           "step.user, step.content = bothy_conf.USER, bothy_conf.CONTENT\nstep.content_dirs()\n",
           os.path.join(HERE, "bothy-install.py"))

    say("Making it start")
    with working("The start-up files, for new and for old PCs"):
        inside("grub-install", "--target=x86_64-efi", "--efi-directory=/boot/efi", "--uefi-secure-boot", "--removable", "--no-nvram")
        inside("grub-install", "--target=i386-pc", path)
        inside("update-grub")
    with open(TARGET + "/boot/grub/grub.cfg", encoding="utf-8") as fh:
        if f"root=UUID={uuid(system)}" not in fh.read():
            raise OSError("the start-up menu doesn't name the new disk")
    if os.path.isdir("/sys/firmware/efi/efivars") and shutil.which("efibootmgr"):
        # Its own entry in the PC's start menu, first in the order. Without one, most PCs still find it on the disk.
        made = subprocess.run(["efibootmgr", "--quiet", "--create", "--disk", path, "--part", "2", "--label", "Bothy",
                               "--loader", r"\EFI\BOOT\BOOTX64.EFI"], capture_output=True, text=True)
        if made.returncode:
            bothy_cli.note("The PC didn't take a start menu entry. If it doesn't start Bothy, choose the disk in its start menu.",
                           bothy_cli.fancy())
    with working("Writing the last of it to the disk"):
        os.sync()


def writers():
    """Bothy's services that may write while the system is copied; not the Terminal, which may be running this."""
    lines = output("systemctl", "list-units", "bothy-*.service", "--state=active", "--plain", "--no-legend").splitlines()
    names = [line.split()[0] for line in lines if line.split()]
    return [name for name in names if not name.startswith(("bothy-terminal", "bothy-first-start", "bothy-install-to-disk"))]


def put_on_disk(guided=False):
    """All of it, from the question to the finished disk. Returns whether this PC has its Bothy now."""
    disk, stopped, pretty = None, [], bothy_cli.fancy()
    try:
        disk = choose(lsblk(), guided)
        began = time.monotonic()
        if guided:
            page(PAGES, "Installing", 4 * len(STEPS) + 9)
            print("  Leave the stick in and the PC on until it says that Bothy is on this PC.")
        stopped = writers()
        if stopped:
            subprocess.run(["systemctl", "stop", *stopped], check=False, capture_output=True)
        install(disk)
    except Stop as exc:
        print(f"\n  {exc}")
        return False
    except KeyboardInterrupt:
        print("\n  Stopped." + ("\n  The disk isn't ready to start. The stick still works: you can try again." if disk else ""))
        return False
    except (OSError, subprocess.CalledProcessError) as exc:
        print()
        bothy_cli.problem(f"{paint('It did not work.', '1')} {exc}\n     {(getattr(exc, 'stderr', '') or '').strip()}\n"
                          "     The disk isn't ready to start. The stick still works: you can try again.", pretty)
        return False
    finally:
        unmount()
        if stopped:
            subprocess.run(["systemctl", "start", "--no-block", *stopped], check=False)
    bothy_cli.finished("Bothy is on this PC.", bothy_cli.clock(time.monotonic() - began), pretty)
    print()
    bothy_cli.rows((*((("Next", "press Enter, and the PC switches off"), ("", "then take the stick out and switch the PC on again"))
                      if guided else (("Next", "shut the PC down, take the stick out and switch it on again"),)),
                    ("PIN", "the first start asks for a PIN and a password, for this PC only")), pretty)
    return True


def leaves(answer):
    return answer is None or answer.lower() in ("n", "no", "nein")


def guide():
    """The start menu's "Install Bothy on this PC". Whoever leaves it gets the stick's usual start."""
    arrow = paint(">", bothy_cli.BLUE)
    subprocess.run(["udevadm", "settle", "--timeout=30"], check=False)   # every disk has shown up
    try:
        while True:
            page(1, "Before you start", 12)
            print("  This puts Bothy on a disk of this PC. The PC then starts Bothy by itself,\n  without the stick.\n")
            bothy_cli.note(paint("Everything on that disk is deleted: Windows, programs and files.", "1"), bothy_cli.fancy())
            bothy_cli.note("What is on the stick comes along: maps, books, notes, the vault.", bothy_cli.fancy())
            bothy_cli.note("Plug in the charger. It takes a few minutes, longer with many maps.", bothy_cli.fancy())
            print("\n  Nothing changes before you have chosen the disk and confirmed it.")
            if leaves(ask(f"\n  Enter: go on    N and Enter: start Bothy from the stick {arrow} ")):
                return 0
            if put_on_disk(guided=True):
                break
            if leaves(ask(f"\n  Enter: from the beginning    N and Enter: start Bothy from the stick {arrow} ")):
                return 0
    except KeyboardInterrupt:
        return 0
    try:
        ask(f"\n  Enter: switch the PC off {arrow} ")
    except KeyboardInterrupt:
        pass
    print("\n  Switching off. Take the stick out when the PC is off.", flush=True)
    os.sync()
    subprocess.run(POWER_OFF, check=True)
    time.sleep(600)   # the start mustn't go on meanwhile: switching off ends this
    return 0


def main(arguments=()):
    if os.geteuid() != 0:
        print("Run with sudo: sudo bothy install-to-disk", file=sys.stderr)
        return 1
    if "--guided" in arguments:
        return guide()
    with open("/opt/bothy/current/VERSION", encoding="utf-8") as fh:
        bothy_cli.banner("Install on this PC", f"{fh.read().strip()}  /  from the USB stick")
    done = put_on_disk()
    print()
    return 0 if done else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
