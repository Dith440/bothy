#!/usr/bin/env python3
"""BOTHY_FIRST_START_V1: what a Bothy made from a ready disk image (tools/image/) does the first time it starts.

An image is the same for everybody, so it holds no secrets: the installer's --image leaves them out. Here each
stick gets its own, before any Bothy service or the kiosk runs (bothy-first-start.service):

  1. the system partition and the BOTHY drive grow to the size of the stick
  2. the keys, tokens and https:// certificate, with the installer's own make_secrets()
  3. on the screen: the keyboard layout, the Settings PIN and the desktop user's password. Whoever sits there chooses
     both, or presses Enter to have them made, and then sees them once more

The PIN and the password are kept only as hashes. Until somebody confirms them with Enter, every start asks again, and
makes new ones when nobody answers, so a stick started without a keyboard, or switched off too early, never ends up with
a PIN nobody knows. After that TODO is gone and the service has nothing left to do.

What is typed stays visible: these pages are only on the screen in front of the PC, they show the PIN and the password
anyway, and a wrong keyboard layout is seen at once.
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
sys.path[:0] = [HERE, os.path.join(os.path.dirname(HERE), "services/common"), "/usr/local/lib/bothy"]
import bothy_cli  # noqa: E402
from bothy_stick import CONTENT, DRIVE, MOUNTS, icon  # noqa: E402

TODO = "/var/lib/bothy/first-start"
KEYS = "keys made"           # a line in it, once they are
SET_PIN = "/usr/local/sbin/bothy-settings-set-pin"
# What each device makes for itself; a folder stands for what is in it. An image has none of them (check-image.py),
# and a disk copied from a stick gets new ones (bothy_to_disk.py).
DEVICE_FILES = ("/etc/bothy-settings/security.json", "/etc/bothy-settings/audit.key", "/etc/bothy-api-gateway",
                "/etc/bothy-native-webbrowser/token", "/var/www/html/assets/bothy-webbrowser/config.js", "/etc/bothy-tls",
                "/var/www/html/bothy-ca.crt", "/var/lib/systemd/random-seed", "/var/lib/systemd/credential.secret",
                "/var/lib/NetworkManager/secret_key")
COPY = "/var/lib/bothy/drive-copy"
MAKING_ROOM = ("  Making room for the full size of this stick. This happens once and takes\n"
               "  a few minutes; don't unplug it.\n")
SECTOR, GIB, GB = 512, 1024 ** 3, 1000 ** 3
WAIT_SECONDS = 180          # without an answer (no keyboard), the Bothy starts anyway
PIN_RULE = re.compile(r"[0-9]{4,16}")           # as in Settings and the installer
PASSWORD_RULE = re.compile(r"[ -~]{8,64}")      # what every keyboard and the Terminal agree on: no umlauts or accents
PASSWORD_LENGTH = 12
KEYBOARD = "/etc/default/keyboard"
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


def copy(source, target, drive, bytes_, text):
    """cp with a live line that says how far it is, by how much fuller the target's drive gets."""
    def full():
        fs = os.statvfs(drive)
        return (fs.f_blocks - fs.f_bfree) * fs.f_frsize
    before = full()
    line = lambda: f"{text}: {min(99, max(0, 100 * (full() - before) // max(bytes_, 1)))}%"  # noqa: E731
    with bothy_cli.Working(line, bothy_cli.fancy()):
        subprocess.run(["cp", "-r", "--preserve=timestamps", source, target], check=True)
        os.sync()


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
        copy(DRIVE, COPY + ".part", "/", used, "Setting the content aside")
        with open(COPY + ".table", "w") as fh:
            fh.write(table)
            fh.flush()
            os.fsync(fh.fileno())
        os.rename(COPY + ".part", COPY)
        os.sync()
    else:
        print(MAKING_ROOM, flush=True)
        used = int(output("du", "-s", "--block-size=1", COPY).split()[0])
    for at in (*MOUNTS, CONTENT, DRIVE):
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
    copy(COPY + "/.", DRIVE, DRIVE, used, "Putting it back")
    icon(DRIVE)   # its files are hidden again: cp doesn't keep that
    for at in (CONTENT, *MOUNTS):
        if not mounted(at):
            output("mount", at)
    os.sync()
    os.rename(COPY, COPY + ".done")
    os.sync()
    shutil.rmtree(COPY + ".done")
    os.remove(COPY + ".table")
    bothy_cli.ok("The whole stick can be used", bothy_cli.fancy())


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


def set_pin(pin):
    """Set the Settings PIN to this one, or to a new one when there is none. Returns it."""
    result = subprocess.run([SET_PIN, "--pin-stdin" if pin else "--generate", "--no-restart", "--json"], check=True,
                            input=f"{pin}\n", capture_output=True, text=True)
    return pin or json.loads(result.stdout)["pin"]


def console_layout(layout):
    """The same layout for the text console, now and at later starts; without it, a password typed on the next pages
    would have other letters than in Bothy's Terminal. Returns whether that worked."""
    try:
        with open(KEYBOARD, encoding="utf-8") as fh:
            text = re.sub(r"^XKB(LAYOUT|VARIANT)=.*$", lambda m: f'XKB{m[1]}="{layout if m[1] == "LAYOUT" else ""}"', fh.read(), flags=re.M)
        with open(KEYBOARD, "w", encoding="utf-8") as fh:
            fh.write(text)
        return subprocess.run(["setupcon", "--force", "--keyboard-only", "--save"], stdin=subprocess.DEVNULL,
                              capture_output=True, timeout=60).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def ask(question, seconds=WAIT_SECONDS):
    """A line from the keyboard, or None when nobody answers in time (seconds=None: it waits as long as it takes)."""
    print(question, end="", flush=True)
    if sys.stdin.isatty():
        termios.tcflush(sys.stdin, termios.TCIFLUSH)  # keys pressed while the PC was still starting don't count
    ready, _, _ = select.select([sys.stdin], [], [], seconds)
    line = sys.stdin.readline() if ready else ""
    if not line:
        print()
        return None
    return line.strip()


def title(text, lines=10, program="First start"):
    """A new page: the installer's banner, or one line of it when the screen is too low for it and `lines` more."""
    if not bothy_cli.fancy():
        print(f"\nBothy: {text}\n", flush=True)
        return
    bothy_cli.console_colors()
    print("\033[2J\033[H", end="")
    if shutil.get_terminal_size().lines > len(bothy_cli.LOGO) + 4 + lines:
        bothy_cli.banner(program, text)
    else:
        bothy_cli.heading(text)
    print(flush=True)


def paint(text, code):
    return bothy_cli.style(text, code, bothy_cli.fancy())


def ask_layout(environment):
    """The keyboard, for the kiosk and for this screen. Returns the layout, or None when nobody answers."""
    title("1 of 3  /  Your keyboard", len(LAYOUTS) + 4)
    for number, (_, name) in enumerate(LAYOUTS, 1):
        print(f"  {paint(str(number), '1;' + bothy_cli.BLUE)}  {name}")
    while True:
        answer = ask(f"\n  Keyboard {paint('[1]', bothy_cli.DIM)} > ")
        if answer is None:
            return None
        if answer == "" or answer.isascii() and answer.isdigit() and 1 <= int(answer) <= len(LAYOUTS):
            break
        print(f"  Choose a number from 1 to {len(LAYOUTS)}.")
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
    return layout


def ask_own(page, text, label, rule, wrong):
    """One of the two that people can choose: what they typed, "" for one that Bothy makes, None without an answer."""
    title(page, len(text) + 5)
    for line in text:
        print(f"  {line}")
    while True:
        answer = ask(f"\n  {label} {paint('[Enter: Bothy makes one]', bothy_cli.DIM)} > ")
        if not answer or rule.fullmatch(answer):
            return answer
        bothy_cli.problem(wrong, bothy_cli.fancy())


def ask_secrets(user, same_keys=True):
    """(PIN, password) as chosen, with "" for one to make, or None when nobody answers."""
    pin = ask_own("2 of 3  /  The PIN for Settings", ("You need it to open Settings from a phone or another PC.", "Choose 4 to 16 digits."),
                  "PIN", PIN_RULE, "The PIN has 4 to 16 digits and nothing else.")
    if pin is None:
        return None
    text = [f"For sudo in the Terminal, the administrator's commands (user name: {user}).",
            "Choose 8 characters or more: letters without accents, digits and signs."]
    if not same_keys:
        text.append("The keys are those of a US keyboard here. What you see is what counts.")
    password = ask_own("3 of 3  /  The password", text, "Password", PASSWORD_RULE,
                       "It needs 8 to 64 characters: A to Z, a to z, digits and signs, no umlauts.")
    return None if password is None else (pin, password)


def show_secrets(user, chosen=("", ""), notes=()):
    """Set both and show them. Returns the answer: "" for Enter, None when nobody is there."""
    pin, password = set_pin(chosen[0]), chosen[1] or new_password()
    subprocess.run(["chpasswd"], input=f"{user}:{password}\n", check=True, text=True)
    title("Your PIN and password", 13 + len(notes))
    pretty, secret = bothy_cli.fancy(), "1;" + bothy_cli.AMBER
    print(f"  {paint('Write them down now: they are not shown again.', '1')}\n")
    bothy_cli.rows((("PIN", paint(pin, secret)), ("", "opens Settings from a phone or another PC"),
                    ("Password", paint(password, secret)), ("", f"for sudo in the Terminal (the user's name is {user})")), pretty)
    print(paint("\n  You can change both later: the PIN in Settings, the password in the Terminal\n  with passwd.", bothy_cli.DIM))
    for text in notes:
        bothy_cli.note(text, pretty)
    return ask(f"\n  Enter: done    N and Enter: choose again {paint('>', bothy_cli.BLUE)} ")


def ask_all(user, environment, notes=()):
    """The pages, again until somebody is content with them. Returns whether somebody confirmed the PIN and password."""
    while True:
        layout = ask_layout(environment)
        chosen = layout and ask_secrets(user, console_layout(layout) or layout == "us")
        answer = show_secrets(user, chosen or ("", ""), notes)
        if answer is None or answer.lower() not in ("n", "no", "nein"):
            return bool(chosen) and answer is not None


def main():
    if os.geteuid() != 0:
        sys.exit("Run as root.")
    if not os.path.exists(TODO):
        print("The first start is done; nothing to do.")
        return 0
    import bothy_conf
    notes = []
    title("Preparing this Bothy")
    try:
        fit_to_stick()
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        # Bothy runs without it, just with less space.
        print(f"  The stick's full size can't be used yet: {exc} {getattr(exc, 'stderr', '') or ''}", file=sys.stderr)
        notes.append("The stick's full size can't be used yet. Bothy works, with less space.")
    with bothy_cli.Working("Making this Bothy's own keys", bothy_cli.fancy()):
        make_secrets(bothy_conf.USER)
    if ask_all(bothy_conf.USER, os.path.join(bothy_conf.HOME, ".config/labwc/environment"), notes):
        os.sync()  # the PIN, password and keyboard layout first
        os.remove(TODO)
        os.sync()
        title("Starting")
    else:
        title("Starting  /  the next start asks again")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:  # noqa: BLE001 - say it on the screen; the log has the rest
        print()
        bothy_cli.problem(f"The first start didn't work: {type(exc).__name__}: {exc}\n"
                          "     Bothy tries again at the next start: switch the PC off and on.", bothy_cli.fancy())
        time.sleep(30)
        raise
