#!/usr/bin/env python3
"""Installs or updates Bothy on Debian 13 (trixie): a 64-bit Raspberry Pi, or a 64-bit PC. Run through ../install.sh.

Layout on the device:
    /opt/bothy/releases/<version>/   this repo, with the @BOTHY_*@ templates filled in for this device
    /opt/bothy/current               link to the active release
    /etc/bothy/bothy.conf            the device's settings (created once, never overwritten)

Every file in install/files.tsv goes to its install path in one of two ways:
    settings files (under /etc, except systemd and nginx, and the kiosk session files in the home folder)
        are copied once and never overwritten, so local changes survive updates;
    everything else is a link into /opt/bothy/current, so switching releases is one link change.
Secrets (PIN, tokens, keys) are generated per device and never come from the repo.

    --root DIR    install into DIR instead of / (for tests): no packages, users, services or chown

The Settings PIN (it unlocks Settings and the Knowledge editor from other devices) is chosen on the first install:
the installer asks for it, or reads it from --pin-file, or generates one (--generate-pin, or when nobody is there to
answer). Like the Settings page, it takes 4-16 digits. Later installs keep it; change it in Settings.
"""
import argparse
import collections
import datetime
import getpass
import glob
import grp
import hashlib
import json
import os
import pwd
import re
import secrets
import shutil
import socket
import stat
import subprocess
import sys
import textwrap
import threading
import time

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, "services/common"))
import bothy_cli  # noqa: E402

PLACEHOLDER = re.compile(r"@(BOTHY_[A-Z_]+)@")
# In the terminal, long commands (apt, pip, downloads) write here and show one live line instead of every line.
LOG_FILE = "/var/log/bothy-install.log"
# LightDM logs straight into the Bothy Kiosk session through this link. Only a kiosk install creates it, but every
# install keeps it: updates run with --no-kiosk and must not send the device back to a login screen.
KIOSK_LIGHTDM = "/etc/lightdm/lightdm.conf.d/90-bothy-kiosk.conf"
KIOSK_LIGHTDM_TARGET = "/opt/bothy/current/kiosk/config/lightdm-bothy.conf"
# The display manager systemd starts. On a PC that already logs in with another one (GDM, SDDM), Bothy leaves it.
DISPLAY_MANAGER = "/etc/systemd/system/display-manager.service"
# A device made from an image still has its first start to do (install/bothy_first_start.py).
FIRST_START = "/var/lib/bothy/first-start"
SPINNER = "|/-\\"  # plain ASCII: see services/common/bothy_cli.py
ANSI = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")
BAR_WIDTH = 30
# Nobody answers dpkg's "keep your changed config file?" question in a quiet run: keep the changed file, the
# same answer unattended-upgrades gives.
APT_KEEP_CONFIGS = ("-o", "Dpkg::Options::=--force-confdef", "-o", "Dpkg::Options::=--force-confold")
# bothy runs the services that read outside data (ZIM files, map downloads, the mesh radio, Ask AI), so a
# fault in one of them can't reach the desktop user's home folder, keys or browser profile.
SERVICE_USER = "bothy"
SYSTEM_USERS = ("bothy-settings", "bothy-vault", SERVICE_USER)
# Content folders those services write to (Library downloads ZIMs, Maps downloads maps, the Media service saves
# uploads) and the desktop user
# fills too: the folder's group is bothy, setgid, and group-writable, so either side can add and remove files.
SHARED_CONTENT = ("kiwix", "maps/pmtiles", "media/movies", "media/series", "media/music", "media/photos", "media/recordings")
# Services behind the Settings gateway: token name in upstreams.json, and the .env file the service reads it from.
UPSTREAM_TOKENS = (("media", "media"), ("mesh_bridge", "mesh-bridge"), ("mesh_settings", "mesh-settings"),
                   ("translator", "translator"), ("knowledge_editor", "knowledge-editor"), ("knowledge_media", "knowledge-media"), ("maps", "maps"), ("library", "library"),
                   ("gaming", "gaming"), ("gps", "gps"), ("notes", "notes"))
SYSTEM_GROUPS = ("bothy-gaming",)  # lets the Games service talk to its root helper's socket
PIN_RULE = re.compile(r"^[0-9]{4,16}$")  # the same rule as the Settings page's PIN fields
DESKTOP_GROUPS = ("dialout", "i2c", "gpio", "input", "video", "render", "audio", "plugdev", "netdev", "bluetooth",
                  SERVICE_USER)  # so the desktop user can manage the files the bothy services write
CONTENT_DIRS = ("kiwix", "maps/pmtiles", "media/movies", "media/series", "media/music", "media/photos",
                "media/recordings", "gaming/roms", "gaming/bios", "library", "knowledge/pdfs", "knowledge/images",
                "knowledge/media", "knowledge/packs", "backups", "bothy-transfer", "bothy-imports")
VENVS = (("/opt/bothy-meshtastic-demo/venv", "install/requirements-mesh.txt"),
         ("/opt/bothy-translator-v2", "install/requirements-translator.txt"))


def pack_version(value):
    """A pack's version ("1.0.1") as numbers, for comparing; anything unreadable counts as 0."""
    try:
        return tuple(int(part) for part in str(value or "0").split("."))
    except ValueError:
        return (0,)


def pack_hash(folder):
    """A fingerprint of a pack folder (every file's path and bytes), to tell whether a copy is still as it came."""
    digest = hashlib.sha256()
    for root, dirs, files in sorted(os.walk(folder)):
        dirs.sort()
        for name in sorted(files):
            path = os.path.join(root, name)
            digest.update(os.path.relpath(path, folder).replace(os.sep, "/").encode() + b"\0")
            with open(path, "rb") as fh:
                digest.update(hashlib.sha256(fh.read()).digest())
    return digest.hexdigest()


def sdr_stick():
    """Whether an RTL-SDR stick is plugged in (the Radio app's driver is only fetched then)."""
    for path in glob.glob("/sys/bus/usb/devices/*/idVendor"):
        try:
            with open(path) as vendor, open(os.path.join(os.path.dirname(path), "idProduct")) as product:
                if vendor.read().strip() == "0bda" and product.read().strip() in ("2832", "2838"):
                    return True
        except OSError:
            continue
    return False


def release_hashes(root):
    """Fingerprint installed files after device placeholders have been expanded."""
    result = {}
    for path in sorted(root.rglob('*')):
        if '__pycache__' in path.parts or path.suffix == '.pyc':
            continue
        name = path.relative_to(root).as_posix()
        if path.is_symlink():
            result[name] = 'link:' + os.readlink(path)
        elif path.is_file():
            result[name] = hashlib.sha256(path.read_bytes()).hexdigest()
    return result



class Installer:
    def __init__(self, args):
        self.args = args
        self.root = os.path.abspath(args.root) if args.root else "/"
        self.test = bool(args.root)
        self.version = open(os.path.join(REPO, "VERSION")).read().strip()
        self.notes = []
        self.pin = None  # chosen Settings PIN; None means generate one
        self.edition = None
        self.started = time.monotonic()
        self.log = None
        self.pretty = not args.plain and bothy_cli.color_enabled() and shutil.get_terminal_size().columns >= 52

    # Paths and commands --------------------------------------------------------------------------------

    def path(self, p):
        """A device path inside the install root."""
        return os.path.join(self.root, p.lstrip("/"))

    def run(self, *cmd, check=True, **kw):
        if self.test:
            print("  [test] skip:", " ".join(cmd))
            return subprocess.CompletedProcess(cmd, 0, "", "")
        if not self.pretty or {"stdin", "stdout", "stderr", "capture_output"} & kw.keys():
            return subprocess.run(cmd, check=check, text=True, **kw)
        return self.run_quietly(cmd, check, **kw)

    def open_log(self):
        if self.log is None:
            path = self.path(LOG_FILE)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
            self.log = os.fdopen(fd, "a", encoding="utf-8", errors="replace")
            stamp = datetime.datetime.now().isoformat(timespec="seconds")
            self.log.write(f"\n===== Bothy {self.version} installer, {stamp}\n")
        return self.log

    def run_quietly(self, cmd, check, **kw):
        """Runs a command with its output in the log, showing one live line: spinner, time, what it's doing."""
        log = self.open_log()
        log.write(f"\n$ {' '.join(cmd)}\n")
        log.flush()
        tail = collections.deque(maxlen=15)
        latest = [""]
        proc = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, **kw)

        def pump():
            for raw in proc.stdout:
                text = raw.decode("utf-8", "replace")
                log.write(text)
                for part in ANSI.sub("", text).replace("\r", "\n").split("\n"):
                    part = " ".join(part.split())
                    if part:
                        tail.append(part)
                        latest[0] = part
            log.flush()

        reader = threading.Thread(target=pump, daemon=True)
        reader.start()
        began = time.monotonic()
        frame = 0
        try:
            while proc.poll() is None:
                self.live(SPINNER[frame % len(SPINNER)], time.monotonic() - began, latest[0])
                frame += 1
                time.sleep(0.1)
        except KeyboardInterrupt:
            proc.terminate()
            raise
        finally:
            sys.stdout.write("\r\033[2K")
            sys.stdout.flush()
        reader.join(5)  # a service started by the command may keep the pipe open; don't wait for it
        if proc.returncode and check:
            print(f"  {self.style('x', bothy_cli.DANGER)}  {' '.join(cmd)} stopped (exit {proc.returncode}). Its last lines:")
            for line in tail:
                print(self.style(f"     {line}", "2"))
            print(f"     Everything it printed is in {self.style(LOG_FILE, '1')}")
            raise subprocess.CalledProcessError(proc.returncode, cmd)
        return subprocess.CompletedProcess(cmd, proc.returncode, "", "")

    def live(self, spin, seconds, text):
        width = shutil.get_terminal_size().columns
        clock = f"{int(seconds) // 60}:{int(seconds) % 60:02}"
        room = max(width - len(clock) - 9, 10)
        text = text if len(text) <= room else text[:room - 3] + "..."
        sys.stdout.write(f"\r\033[2K  {self.style(spin, bothy_cli.BLUE)}  {self.style(clock, '2')}  {self.style(text, '2')}")
        sys.stdout.flush()

    def style(self, text, code):
        return bothy_cli.style(text, code, self.pretty)

    def banner(self):
        mode = "First install"
        if self.test:
            mode = "Test install"
        elif os.path.islink(self.path("/opt/bothy/current")):
            mode = "Update"
        bothy_cli.banner("Installer", f"{self.version}  /  {mode}", plain=self.args.plain)

    def step(self, number, total, title):
        label = f"[{number:02}/{total:02}]"
        if self.pretty:
            done = round(BAR_WIDTH * (number - 1) / max(total - 1, 1))
            progress = (self.style("=" * done, bothy_cli.BLUE)
                        + self.style(">", bothy_cli.WHITE)
                        + self.style("-" * (BAR_WIDTH - done), bothy_cli.DIM))
            print(f"\n  {progress}  {self.style(f'{number}/{total}', '2')}", flush=True)
            print(f"  {self.style(title, '1')}", flush=True)
        else:
            print(f"\n== {label} {title}", flush=True)

    def address(self):
        """This device's address on the network, for opening Bothy from a phone or PC."""
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
                probe.connect(("10.255.255.255", 9))  # picks the outgoing interface; nothing is sent
                ip = probe.getsockname()[0]
            if not ip.startswith("127."):
                return f"https://{ip}/"
        except OSError:
            pass
        return f"https://{socket.gethostname()}.local/"

    def finish(self):
        message = (f"Test install complete in {self.root}" if self.test
                   else f"Bothy {self.version} is installed.")
        if not self.pretty:
            print(f"\n{message}")
            for note in self.notes:
                print(f"  Note  {note}")
            if not self.test:
                if not self.args.no_kiosk:
                    print("  Restart the device to start the kiosk.")
                print("  Open the device menu with bothy menu.")
            return
        took = int(time.monotonic() - self.started)
        detail = f"{(self.edition or 'light').title()} edition  /  {took // 60}m {took % 60:02}s"
        print("\n  " + self.style("=" * (BAR_WIDTH + 1), bothy_cli.BLUE) + "  " + self.style("done", "2"))
        print(f"\n  {self.style('OK', '1;' + bothy_cli.BLUE)}  {self.style(message, '1')}   {self.style(detail, '2')}\n")
        pin = [n for n in self.notes if n.startswith("Settings PIN:")]
        rows = []
        if pin and "chose" not in pin[0]:
            rows.append(("PIN", self.style(pin[0].split(":", 1)[1].strip(), "1;" + bothy_cli.AMBER)))
        if not self.test:
            rows.append(("Open", f"{self.style(self.address(), '1')}  from a phone or PC on the same network"))
            rows.append(("Menu", f"{self.style('bothy menu', '1')}  services, diagnostics, hardware, content"))
            if not self.args.no_kiosk:
                rows.append(("Next", f"{self.style('sudo reboot', '1')}  the kiosk opens when the Bothy starts"))
            if self.log is not None:
                rows.append(("Log", LOG_FILE))
        for label, value in rows:
            print(f"  {self.style(label.ljust(6), bothy_cli.BLUE)}{value}")
        others = [n for n in self.notes if n not in pin]
        if others:
            print(f"\n  {self.style('Notes', '1')}")
            width = max(min(shutil.get_terminal_size().columns, 100) - 6, 40)
            for note in others:
                lines = textwrap.wrap(note, width) or [""]
                print(f"  {self.style('-', bothy_cli.AMBER)}  {lines[0]}")
                for line in lines[1:]:
                    print(f"     {line}")
        print()
        self.offer_menu()

    def offer_menu(self):
        """Someone at the keyboard can go straight on to the device menu (bothy menu)."""
        menu = "/usr/local/bin/bothy"
        if self.test or not sys.stdin.isatty() or not os.path.exists(menu):
            return
        try:
            answer = input(f"  Open the device menu now? {self.style('[y/N]', '2')} > ").strip().lower()
        except (EOFError, KeyboardInterrupt):
            print()
            return
        if answer in ("y", "yes", "j", "ja"):
            sys.stdout.flush()
            os.execv(menu, [menu, "menu"])

    def chown(self, p, owner):
        if self.test:
            return
        user, _, group = owner.partition(":")
        shutil.chown(p, user=user, group=group or user)

    # Steps ---------------------------------------------------------------------------------------------

    def preflight(self):
        if not self.test and os.geteuid() != 0:
            sys.exit("Run the installer with sudo.")
        release = {}
        try:
            for line in open("/etc/os-release"):
                k, _, v = line.strip().partition("=")
                release[k] = v.strip('"')
        except OSError:
            pass
        machine = os.uname().machine
        model = ""
        try:
            model = open("/proc/device-tree/model").read().strip("\0 \n")
            self.model = model
        except OSError:
            pass
        print(f"  {release.get('PRETTY_NAME', 'unknown system')}, {machine}, {model or ('a PC' if machine == 'x86_64' else 'board unknown')}")
        if release.get("VERSION_CODENAME") != "trixie" and not self.test:
            self.warn_or_stop("Bothy is made for Debian 13 (trixie).")
        # A PC has no device tree: no I2C battery board, GPIO buttons or boot configuration to set up.
        self.pc = machine == "x86_64"
        if machine not in ("aarch64", "x86_64") and not self.test:
            self.warn_or_stop("Bothy needs a 64-bit system: a Raspberry Pi (aarch64) or a PC (x86-64).")
        if self.pc:
            if not self.test and not os.path.exists(self.path("/etc/bothy/bothy.conf")):  # first install only
                self.notes.append("On a PC, Bothy finds a laptop battery by itself; the battery boards, GPIO buttons "
                                  "and trackpad in docs/hardware.md are for the Raspberry Pi.")
        elif not re.search(r"Raspberry Pi [45]", model) and not self.test:
            self.notes.append("This board hasn't been tested with Bothy; the hardware features may not work.")
        self.kiosk = (not self.test and not self.args.no_kiosk
                      and (model.startswith("Raspberry Pi ") or self.pc))
        other = self.other_display_manager() if self.kiosk and self.pc else None
        if other:
            # The PC already has a desktop that logs in with another display manager: keep it. Bothy still runs,
            # in that desktop's browser.
            self.kiosk = False
            self.notes.append(f"This PC logs in with {other}, so the kiosk wasn't set up: "
                              "open http://localhost/ in a browser.")
        if self.kiosk and self.args.no_packages and not self.has_kiosk_desktop():
            # Without packages nothing can add the desktop later: stop now, before anything is changed.
            sys.exit(f"The kiosk needs {self.kiosk_desktop()}. "
                     "Rerun without --no-packages, or use --no-kiosk.")
        mem_kb = 0
        for line in open("/proc/meminfo"):
            if line.startswith("MemTotal:"):
                mem_kb = int(line.split()[1])
        self.mem_kb = mem_kb
        if self.args.profile:  # a typo should stop the install now, not halfway through
            import bothy_profiles
            try:
                profile = bothy_profiles.read(REPO, self.args.profile)
            except bothy_profiles.ProfileError as exc:
                sys.exit(f"{exc} Profiles: " + ", ".join(n for n, _ in bothy_profiles.available(REPO)))
            print(f"  profile {profile['name']}: {profile['about']}")

    def warn_or_stop(self, msg):
        if self.args.force:
            self.notes.append(msg + " (continued because of --force)")
        else:
            sys.exit(msg + " Use --force to install anyway.")

    def settings(self):
        conf = self.path("/etc/bothy/bothy.conf")
        first = not os.path.exists(conf)
        if first:
            user = self.args.user or os.environ.get("SUDO_USER") or ""
            if not user or user == "root":
                sys.exit("Tell the installer which desktop user the kiosk runs as: --user NAME")
            text = open(os.path.join(REPO, "services/common/config/bothy.conf")).read()
            text = re.sub(r"^BOTHY_USER=.*$", f"BOTHY_USER={user}", text, flags=re.M)
            text = re.sub(r"^BOTHY_CONTENT=.*$", f"BOTHY_CONTENT={self.args.content}", text, flags=re.M)
            import bothy_apps
            if 0 < getattr(self, "mem_kb", 0) < bothy_apps.LOW_MEMORY_KB:
                self.notes.append("With this little memory, Ask AI and Translate may run slowly. "
                                  "Settings can switch either app off.")
            os.makedirs(os.path.dirname(conf), exist_ok=True)
            with open(conf, "w") as fh:
                fh.write(text)
            os.chmod(conf, 0o644)
            print(f"  created {conf}")
        else:
            print(f"  keeping {conf}")
        if self.args.profile:
            import bothy_profiles
            report = bothy_profiles.apply(REPO, self.args.profile, self.root)
            print(f"  profile {self.args.profile}: " + ", ".join(f"{k}={v}" for k, v in report["settings"].items()))
            for overlay in report["overlays_added"]:
                print(f"    added the overlay file {overlay[len(self.root.rstrip('/')):]}")
            for line in report["boot_added"]:
                print(f"    added to {bothy_profiles.BOOT_CONFIG}: {line}")
            for line, why in report["boot_skipped"]:
                self.notes.append(f"Profile line not added: {line} ({why}).")
            if report["reboot"]:
                self.notes.append(f"The profile changed {bothy_profiles.BOOT_CONFIG}; restart the device for it to take effect.")
        if first:
            self.enable_i2c()
        os.environ["BOTHY_CONF"] = conf
        import bothy_conf
        self.user, self.content = bothy_conf.USER, bothy_conf.CONTENT
        self.home = bothy_conf.HOME
        if self.test and not os.environ.get("BOTHY_HOME"):
            self.home = f"/home/{self.user}"
        self.values = {"BOTHY_CONTENT": self.content, "BOTHY_USER": self.user, "BOTHY_HOME": self.home}
        print(f"  desktop user {self.user} ({self.home}), content in {self.content}")
        if (self.content + "/").startswith(self.home.rstrip("/") + "/"):
            self.notes.append(f"The content folder is inside {self.home}: Library, Maps and Ask AI run as the "
                              f"{SERVICE_USER} user and can only read it if {self.home} lets others through "
                              f"(chmod o+x {self.home}). /data or a drive of its own avoids this.")

    def enable_i2c(self):
        """A first install switches I2C on: battery boards (and the deck's trackpad) talk over it, and Bothy can only
        find them once it is on. Updates leave an existing device's boot configuration as it is."""
        import bothy_profiles
        boot = self.path(bothy_profiles.BOOT_CONFIG)
        if not os.path.isfile(boot):
            return  # no boot configuration on this board (or a test install without one)
        current = open(boot, encoding="utf-8").read()
        add, _ = bothy_profiles.boot_missing(current, ["dtparam=i2c_arm=on"], "")
        if add:
            shutil.copy2(boot, f"{boot}.before-bothy-i2c")
            with open(boot, "a", encoding="utf-8") as fh:
                fh.write(("" if current.endswith("\n") or not current else "\n")
                         + "\n# I2C for battery boards and the trackpad (added by the Bothy installer)\n[all]\ndtparam=i2c_arm=on\n")
            print(f"  switched on I2C in {bothy_profiles.BOOT_CONFIG} (battery boards are found after the restart)")
            note = f"I2C was switched on in {bothy_profiles.BOOT_CONFIG}; restart the device for it to take effect."
            if not any(bothy_profiles.BOOT_CONFIG in n and "restart" in n for n in self.notes):
                self.notes.append(note)
        modules = self.path("/etc/modules-load.d/bothy-i2c.conf")
        if not os.path.exists(modules):
            os.makedirs(os.path.dirname(modules), exist_ok=True)
            with open(modules, "w", encoding="utf-8") as fh:
                fh.write("# /dev/i2c-* for the battery board reader (added by the Bothy installer)\ni2c-dev\n")
            os.chmod(modules, 0o644)

    def choose_profile(self):
        """First install on a supported board, with someone at the keyboard: which device this is. A profile turns on what the
        hardware needs at boot (I2C for a battery board, a trackpad overlay), and Bothy can't find that hardware
        before it's on. Later installs and updates never ask; sudo bothy profile NAME changes it."""
        if self.args.profile:
            print(f"  {self.args.profile} (from --profile)")
            return
        first = not os.path.exists(self.path("/etc/bothy/bothy.conf"))
        if self.test or not first or not sys.stdin.isatty() or not getattr(self, "model", "").startswith("Raspberry Pi"):
            print("  no profile" + ("" if first else " (this device keeps its settings)"))
            return
        import bothy_profiles
        # The common cases first, then the rest by name. pi-hdmi only differs from Automatic in never looking for a
        # battery, so it isn't offered here; sudo bothy profile pi-hdmi and --profile pi-hdmi still apply it.
        common = ("bothy-deck",)
        hidden = ("pi-hdmi",)
        profiles = sorted((item for item in bothy_profiles.available(REPO) if item[0] not in hidden),
                          key=lambda item: (common.index(item[0]) if item[0] in common else len(common), item[0]))
        names = [name for name, _ in profiles]
        # A profile's first comment line reads "Title: details"; both are wrapped to the window, never cut.
        titles = {name: (about.partition(": ")[0] if ": " in about else name) for name, about in profiles}
        width = max(min(shutil.get_terminal_size().columns, 100) - 8, 30)
        num = lambda n: self.style(n.rjust(2), "1;" + bothy_cli.BLUE)  # noqa: E731

        def choice(number, title, detail):
            print(f"  {num(number)}  {self.style(title, '1;' + bothy_cli.WHITE)}")
            for line in textwrap.wrap(detail, width):
                print(f"      {self.style(line, bothy_cli.DIM)}")

        intro = ("Bothy finds the screen, a USB radio and most batteries by itself, so most devices need nothing "
                 "here. Pick a profile only if yours has one of the parts below: they have to be switched on at "
                 "boot before Bothy can see them. You can change it later with "
                 "sudo_bothy_profile_NAME.")  # one word while wrapping, so the command stays on one line
        for line in textwrap.wrap(intro, width + 4):
            print(f"  {self.style(line.replace('sudo_bothy_profile_NAME', 'sudo bothy profile NAME'), bothy_cli.DIM)}")
        print()
        choice("0", "Automatic (most devices)",
               "Nothing extra is switched on. Bothy finds the screen, a USB radio and any battery Linux knows about.")
        print(f"\n  {self.style('Only for these parts:', bothy_cli.DIM)}")
        for number, (name, about) in enumerate(profiles, 1):
            detail = about.partition(": ")[2] if ": " in about else about
            choice(str(number), titles[name], detail[:1].upper() + detail[1:])
        tick = self.style("OK", bothy_cli.BLUE) + "  " if self.pretty else ""
        while True:
            answer = input(f"\n  {self.style(f'Choose 0-{len(names)}', bothy_cli.DIM)} "
                           f"{self.style('[0]', bothy_cli.DIM)} {self.style('>', bothy_cli.BLUE)} ").strip().lower() or "0"
            if answer in ("0", "none"):
                print(f"  {tick}Automatic: no profile")
                return
            if answer.isdigit() and 1 <= int(answer) <= len(names):
                answer = names[int(answer) - 1]
            if answer in names:
                self.args.profile = answer
                print(f"  {tick}{titles[answer]} ({answer})")
                return
            print(f"  Choose a number from 0 to {len(names)}.")

    def choose_edition(self):
        """Light: the Bothy apps. Full: also the game emulators and every Translate language, downloaded at the end.
        Asked now, with the PIN, so nobody has to wait at the keyboard; a reinstall or update keeps the last choice."""
        previous = self.previous_edition = self.load_state().get("edition")
        self.edition = self.args.edition
        if not self.edition and not self.test and sys.stdin.isatty():
            default = "2" if previous == "full" else "1"
            num = lambda n: self.style(n, "1;" + bothy_cli.BLUE)  # noqa: E731
            print(f"  {num('1')}  {self.style('Light', '1')}   the Bothy apps; add emulators and languages later if you want")
            print(f"  {num('2')}  {self.style('Full', '1')}    also the game emulators (RetroArch) and all 20 Translate")
            print(self.style("             language directions, downloaded at the end (needs internet, about 2 GB)", "2"))
            while not self.edition:
                answer = input(f"\n  Edition {self.style(f'[{default}]', '2')} > ").strip().lower() or default
                self.edition = {"1": "light", "2": "full", "light": "light", "full": "full"}.get(answer)
                if not self.edition:
                    print("  Choose 1 or 2.")
        self.edition = self.edition or previous or "light"
        print(f"  {self.style('OK', bothy_cli.BLUE) + '  ' if self.pretty else ''}{self.edition.title()} edition")

    def choose_design(self):
        """BOTHY_INSTALL_DESIGN_V1: how Bothy looks on the screen, Classic, Rugged, Ranger, Signal or Hearth, kept in bothy.conf
        (BOTHY_DESIGN).
        Every browser starts with it until it picks its own look; Enable services writes the pages' copy. A reinstall
        or update keeps the device's design, and its theme with it. sudo bothy look design NAME changes it later."""
        import bothy_look
        conf = self.path("/etc/bothy/bothy.conf")
        current = bothy_look.setting(conf)
        names = list(bothy_look.DESIGNS)
        self.design = self.args.design
        if not self.design and not self.test and sys.stdin.isatty():
            default = str(names.index(current["design"]) + 1)
            num = lambda n: self.style(n, "1;" + bothy_cli.BLUE)  # noqa: E731
            print("  How Bothy looks on the screen. Colours and text size are set later in Settings.")
            print(f"  {num('1')}  {self.style('Classic', '1')}   calm and rounded, the look Bothy has today")
            print(f"  {num('2')}  {self.style('Rugged', '1')}    angular panels, stencil type and a live status strip;")
            print(self.style("               high contrast, easier to read outdoors", "2"))
            print(f"  {num('3')}  {self.style('Ranger', '1')}    like a trail map: forest greens and a blaze orange;")
            print(self.style("               the day's light and a compass on Home when a GPS receiver is fitted", "2"))
            print(f"  {num('4')}  {self.style('Signal', '1')}    like a radio's front panel: one colour on black, in amber,")
            print(self.style("               green or red; a big clock and meters on Home", "2"))
            print(f"  {num('5')}  {self.style('Hearth', '1')}    like a warm hut by lamplight: round shapes and wool colours,")
            print(self.style("               the apps in a sidebar, a greeting and the state of the device on Home", "2"))
            print(self.style("  Switch any time in Settings > Appearance, or: sudo bothy look design rugged", "2"))
            while not self.design:
                answer = input(f"\n  Design {self.style(f'[{default}]', '2')} > ").strip().lower() or default
                self.design = (names[int(answer) - 1] if answer.isdigit() and 1 <= int(answer) <= len(names)
                               else answer if answer in names else None)
                if not self.design:
                    print(f"  Choose a number from 1 to {len(names)}.")
        self.design = self.design or current["design"]
        # The same design keeps the device's theme; another design starts with its first theme.
        # An update from before designs adds the lines; otherwise the file is only touched when the design changes
        # (a typo in it stays for bothy doctor to point out).
        try:
            text = open(conf, encoding="utf-8").read()
        except OSError:
            text = ""
        missing = not all(re.search(rf"^{key}=", text, re.M) for key in (bothy_look.DESIGN_KEY, bothy_look.THEME_KEY))
        if missing or self.design != current["design"]:
            bothy_look.save(self.design, current["theme"] if self.design == current["design"] else "", conf)
        print(f"  {self.style('OK', bothy_cli.BLUE) + '  ' if self.pretty else ''}"
              f"{bothy_look.DESIGNS[self.design][0]} design")

    def choose_ai(self):
        """BOTHY_INSTALL_ASK_AI_V1: Ask AI answers with Ollama, a local model server, and a small model (about 2 GB,
        downloaded at the end). Without it, starting Ollama on the Ask AI or Settings page has nothing to start.
        Asked now, with the edition, so nobody has to wait at the keyboard; a reinstall keeps the last answer."""
        previous = self.load_state().get("askAi")
        ok = f"{self.style('OK', bothy_cli.BLUE)}  " if self.pretty else ""
        if os.path.exists(self.path("/usr/local/bin/ollama")):
            self.ai = "installed"
            print(f"  {ok}Ollama is already installed")
            return
        self.ai = None if self.args.ask_ai is None else ("yes" if self.args.ask_ai else "no")
        if self.ai is None and not self.test and sys.stdin.isatty():
            default = "y" if previous == "yes" else "n"
            print("  Ask AI answers questions from your Library with a small model that runs on this device.")
            print(self.style("  It needs Ollama and the model tinyllama, downloaded at the end (needs internet, about 2 GB).", "2"))
            print(self.style("  You can also add it later: sudo bothy content ai", "2"))
            while self.ai is None:
                prompt = "Y/n" if default == "y" else "y/N"
                answer = input(f"\n  Install Ask AI {self.style(f'[{prompt}]', '2')} > ").strip().lower() or default
                self.ai = {"y": "yes", "yes": "yes", "j": "yes", "ja": "yes", "n": "no", "no": "no", "nein": "no"}.get(answer)
                if not self.ai:
                    print("  Answer y or n.")
        self.ai = self.ai or previous or "no"
        print(f"  {ok}" + ("Ask AI: Ollama and a small model, downloaded at the end" if self.ai == "yes"
                           else "Ask AI without a model server (add it later: sudo bothy content ai)"))

    def choose_pin(self):
        """Ask for the Settings PIN now, before the long steps, so nobody has to wait at the keyboard."""
        if self.args.image:
            print("  none in an image: each device makes its own on its first start")
            return
        if os.path.exists(self.path("/etc/bothy-settings/security.json")):
            if self.args.pin_file:
                self.notes.append("--pin-file was ignored: this device already has a Settings PIN (change it in Settings).")
            print("  keeping the existing Settings PIN")
            return
        if self.args.pin_file:
            try:
                with open(self.args.pin_file, encoding="utf-8") as fh:
                    pin = fh.readline().strip()
            except OSError as exc:
                sys.exit(f"Can't read the PIN file: {exc}")
            if not PIN_RULE.match(pin):
                sys.exit("The PIN in the file must be 4-16 digits (the Settings page only takes digits).")
            self.pin = pin
            print(f"  from {self.args.pin_file}")
            if os.stat(self.args.pin_file).st_mode & 0o077:
                self.notes.append(f"{self.args.pin_file} can be read by other users; delete it now that the PIN is set.")
            return
        if self.test:
            print("  skipped for test install")
            return
        if self.args.generate_pin or not sys.stdin.isatty():
            print("  a random PIN will be generated and shown at the end")
            return
        print("  The PIN unlocks Settings and the Knowledge editor from other devices; the Bothy screen itself\n"
              "  needs none. Use 4-16 digits, or press Enter to have one generated.")
        while True:
            try:
                first = getpass.getpass("  Settings PIN: ").strip()
                again = getpass.getpass("  Repeat it: ").strip() if PIN_RULE.match(first) else ""
            except EOFError:  # no more input: generate one
                first = ""
            if not first:
                print("  a random PIN will be generated and shown at the end")
                return
            if not PIN_RULE.match(first):
                print("  Use 4-16 digits (the Settings page only takes digits).")
                continue
            if again != first:
                print("  The two didn't match. Try again.")
                continue
            self.pin = first
            print("  PIN set")
            return

    def has_pi_desktop(self):
        sessions = "/usr/share/wayland-sessions"
        return os.path.isfile("/etc/init.d/lightdm") and any(
            os.path.isfile(os.path.join(sessions, name + ".desktop"))
            for name in ("rpd-labwc", "LXDE-pi-labwc")
        )

    def has_kiosk_desktop(self):
        """What the kiosk session runs on is there: the Pi's own Wayland desktop, or on a PC LightDM and labwc."""
        if not self.pc:
            return self.has_pi_desktop()
        return os.path.isfile("/usr/sbin/lightdm") and bool(shutil.which("labwc"))

    def kiosk_desktop(self):
        return "LightDM and labwc (packages marked pc in install/packages.txt)" if self.pc \
            else "the rpd-wayland-core Wayland desktop"

    def other_display_manager(self):
        """The name of a display manager other than LightDM that this system starts, or None."""
        try:
            unit = os.path.basename(os.path.realpath(self.path(DISPLAY_MANAGER)))
        except OSError:
            return None
        if not os.path.lexists(self.path(DISPLAY_MANAGER)) or unit in ("lightdm.service", "display-manager.service"):
            return None
        return {"gdm3.service": "GDM", "gdm.service": "GDM", "sddm.service": "SDDM"}.get(unit, unit.removesuffix(".service"))

    def wanted_packages(self):
        """install/packages.txt for this machine. A second word limits a line: pi (a Raspberry Pi only) or pc
        (a PC's kiosk desktop, only when Bothy sets up the kiosk; a Pi's comes with rpd-wayland-core)."""
        wanted = []
        for line in open(os.path.join(REPO, "install/packages.txt")):
            parts = line.split("#", 1)[0].split()
            if not parts:
                continue
            only = parts[1] if len(parts) > 1 else ""
            if only == "pi" and self.pc or only == "pc" and not (self.pc and self.kiosk):
                continue
            wanted.append(parts[0])
        return wanted

    def packages(self):
        if self.args.no_packages or self.test:
            print("  skipped")
            return
        wanted = self.wanted_packages()
        print("  Updating the package lists", flush=True)
        self.run("apt-get", "update")
        if self.kiosk and not self.pc and not self.has_pi_desktop():
            print("  Installing the Wayland desktop components for the kiosk", flush=True)
            self.run("apt-get", "install", "-y", *APT_KEEP_CONFIGS, "rpd-wayland-core",
                     env={**os.environ, "DEBIAN_FRONTEND": "noninteractive"})
        # Install what the package sources offer; one missing package mustn't stop the whole install.
        missing = []
        for p in wanted:
            policy = self.run("apt-cache", "policy", p, capture_output=True).stdout
            if not policy.strip() or "Candidate: (none)" in policy:
                missing.append(p)
        if missing:
            self.notes.append("Not available from this system's package sources, skipped: " + ", ".join(missing))
        install = [p for p in wanted if p not in missing]
        print(f"  Installing {len(install)} packages and what they need (the long part)", flush=True)
        self.run("apt-get", "install", "-y", "--no-install-recommends", *APT_KEEP_CONFIGS, *install,
                 env={**os.environ, "DEBIAN_FRONTEND": "noninteractive"})

    def boot_screen(self):
        if self.test or not getattr(self, "model", "").startswith("Raspberry Pi"):
            print("  skipped (no real Raspberry Pi)")
            return
        import bothy_boot
        note = bothy_boot.locked(lambda: bothy_boot.install(self.run))
        if note:
            self.notes.append(note)
            print("  " + note)

    def users(self):
        for name in SYSTEM_USERS:
            if self.test:
                print(f"  [test] skip: system user {name}")
                continue
            try:
                pwd.getpwnam(name)
            except KeyError:
                home = "/var/lib/bothy-vault" if name == "bothy-vault" else "/nonexistent"
                self.run("adduser", "--system", "--group", "--home", home, "--no-create-home", name)
        for name in SYSTEM_GROUPS:
            if self.test:
                print(f"  [test] skip: system group {name}")
                continue
            try:
                grp.getgrnam(name)
            except KeyError:
                self.run("addgroup", "--system", name)
        if not self.test:
            try:
                pwd.getpwnam(self.user)
            except KeyError:
                sys.exit(f"The desktop user {self.user} doesn't exist. Create it first or pass --user.")
            for group in DESKTOP_GROUPS:
                try:
                    grp.getgrnam(group)
                except KeyError:
                    continue
                self.run("usermod", "-a", "-G", group, self.user)

    def release(self):
        self.rows = []
        for line in open(os.path.join(REPO, "install/files.tsv")):
            if line.startswith("#") or not line.strip():
                continue
            repo_path, install_path, mode, owner, _ = line.rstrip("\n").split("\t")
            if install_path == "-":
                continue
            self.rows.append((repo_path, self.fill(install_path), int(mode, 8), self.fill_owner(owner)))
        rel = self.path(f"/opt/bothy/releases/{self.version}")
        staging = rel + ".new"
        shutil.rmtree(staging, ignore_errors=True)
        extra = ["VERSION", "install/files.tsv", "install/links.tsv", "install/units.txt", "install/dirs.txt",
                 "install/render.py",
                 "services/common/bothy_conf.py",
                 # the boot splash, so a later change of design can redraw it (bothy-boot-look.service)
                 "install/bothy_boot.py",
                 # the first start of a device made from an image, which makes its secrets with the installer's code
                 "install/bothy_first_start.py", "install/bothy_to_disk.py", "install/bothy_stick.py", "install/bothy-install.py",
                 *sorted(os.path.join("install/boot-screen", d, f)
                         for d in ("", "rugged", "rugged-red", "ranger", "ranger-red", "signal", "signal-green", "signal-red",
                                   "hearth", "hearth-red")
                         for f in os.listdir(os.path.join(REPO, "install/boot-screen", d))
                         if os.path.isfile(os.path.join(REPO, "install/boot-screen", d, f))),
                 *sorted(os.path.join("profiles", f) for f in os.listdir(os.path.join(REPO, "profiles"))),
                 # overlay files profiles bring along, so `bothy profile NAME` finds them later too
                 *sorted(os.path.join("install/hardware", f) for f in os.listdir(os.path.join(REPO, "install/hardware")))]
        for repo_path in [r[0] for r in self.rows] + extra:
            src, dst = os.path.join(REPO, repo_path), os.path.join(staging, repo_path)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copyfile(src, dst)
            text = self.read_text(dst)
            if text is not None and PLACEHOLDER.search(text) and repo_path != "install/render.py":
                with open(dst, "w", encoding="utf-8", newline="") as fh:
                    fh.write(PLACEHOLDER.sub(lambda m: self.values[m.group(1)], text))
        for repo_path, _, mode, _ in self.rows:
            os.chmod(os.path.join(staging, repo_path), mode & 0o755)
        if os.path.exists(rel):
            shutil.rmtree(rel)
        os.rename(staging, rel)
        print(f"  {len(self.rows)} files in {rel}")
        self.switch(rel)

    def switch(self, rel):
        current = self.path("/opt/bothy/current")
        self.previous = os.path.realpath(current) if os.path.islink(current) else None
        tmp = current + ".new"
        if os.path.lexists(tmp):
            os.remove(tmp)
        os.symlink(os.path.relpath(rel, os.path.dirname(current)), tmp)
        os.replace(tmp, current)
        print(f"  {current} -> {os.readlink(current)}")

    def fill(self, text):
        return PLACEHOLDER.sub(lambda m: self.values[m.group(1)], text)

    def fill_owner(self, owner):
        return ":".join(self.user if part == "user" else part for part in owner.split(":"))

    @staticmethod
    def read_text(p):
        try:
            with open(p, "rb") as fh:
                data = fh.read()
            return None if b"\0" in data else data.decode("utf-8")
        except (OSError, UnicodeDecodeError):
            return None

    def is_settings_file(self, install_path):
        if install_path.startswith(self.home + "/.config/labwc/"):
            return True
        return install_path.startswith("/etc/") and not install_path.startswith(("/etc/systemd/", "/etc/nginx/"))

    def place(self):
        state = self.load_state()
        linked, copied, kept, displaced = 0, 0, 0, 0
        placed = []
        for repo_path, install_path, mode, owner in self.rows:
            target = self.path(install_path)
            os.makedirs(os.path.dirname(target), exist_ok=True)
            if self.is_settings_file(install_path):
                if os.path.lexists(target):
                    kept += 1
                    continue
                shutil.copyfile(os.path.join(self.path("/opt/bothy/current"), repo_path), target)
                os.chmod(target, mode)
                self.chown(target, owner)
                copied += 1
                continue
            link = os.path.join("/opt/bothy/current", repo_path)
            if os.path.islink(target) and os.readlink(target) == link:
                placed.append(install_path)
                continue
            if os.path.lexists(target):
                backup = self.path("/var/lib/bothy/displaced" + install_path)
                os.makedirs(os.path.dirname(backup), exist_ok=True)
                os.replace(target, backup)
                displaced += 1
            os.symlink(link, target)
            placed.append(install_path)
            linked += 1
        # Links from an earlier release whose files are gone now.
        removed = 0
        for old in set(state.get("links", [])) - set(placed) - {KIOSK_LIGHTDM}:
            target = self.path(old)
            if os.path.islink(target) and os.readlink(target).startswith("/opt/bothy/current/"):
                os.remove(target)
                removed += 1
        # In the web root, also links an older installer never recorded whose file is gone, and the folders
        # that leaves empty.
        web_root = self.path("/var/www/html")
        for folder, dirs, files in os.walk(web_root, topdown=False):
            for name in files + dirs:
                entry = os.path.join(folder, name)
                # The link's target is a device path: look for it inside the install root (--root for tests).
                if (os.path.islink(entry) and os.readlink(entry).startswith("/opt/bothy/current/")
                        and not os.path.exists(self.path(os.readlink(entry)))):
                    os.remove(entry)
                    removed += 1
            if folder != web_root and not os.listdir(folder):
                os.rmdir(folder)
        for repo_link, deck_path, link_target in self.read_tsv("install/links.tsv"):
            target = self.path("/var/www/html/" + repo_link[len("web/"):]) if repo_link.startswith("web/") else None
            if target and not os.path.lexists(target):
                os.makedirs(os.path.dirname(target), exist_ok=True)
                os.symlink(self.content + link_target[len("/data"):] if link_target.startswith("/data/")
                           else link_target, target)
        self.links = sorted(placed)
        if self.pretty:  # only what happened, on one line that fits
            unchanged = len(placed) - linked
            parts = [f"{linked} new" if linked and unchanged else "", f"{unchanged} unchanged" if unchanged else "",
                     f"settings: {copied} created" if copied else "", f"{kept} kept" if kept else "",
                     f"{displaced} moved aside" if displaced else "", f"{removed} old removed" if removed else ""]
            details = "  /  ".join(p for p in parts if p)
            print(f"  {len(placed)} files" + (": " + self.style(details, "2") if details else ""))
            if displaced:
                print(self.style("  (files that were in the way are kept in /var/lib/bothy/displaced)", "2"))
            return
        print(f"  {linked} new links, {len(placed) - linked} unchanged, {copied} settings files created, "
              f"{kept} kept as they are, {displaced} existing files moved to /var/lib/bothy/displaced, "
              f"{removed} old links removed")

    def read_tsv(self, name):
        for line in open(os.path.join(REPO, name)):
            if not line.startswith("#") and line.strip():
                yield line.rstrip("\n").split("\t")

    def secret_file(self, path, content, mode, owner, created):
        target = self.path(path)
        if os.path.exists(target):
            return
        os.makedirs(os.path.dirname(target), exist_ok=True)
        fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, mode)
        with os.fdopen(fd, "w") as fh:
            fh.write(content)
        self.chown(target, owner)
        created.append(path)

    def make_secrets(self, pin=True):
        """This device's own keys and tokens. pin=False leaves the Settings PIN out (bothy_first_start.py)."""
        if self.args.image:
            print("  none in an image: each device makes its own on its first start")
            return
        created = []
        settings_dir = self.path("/etc/bothy-settings")
        os.makedirs(settings_dir, exist_ok=True)
        os.chmod(settings_dir, 0o750)
        self.chown(settings_dir, "root:bothy-settings")
        self.secret_file("/etc/bothy-settings/audit.key", secrets.token_hex(32) + "\n", 0o640,
                         "root:bothy-settings", created)
        # One token per service behind the Settings gateway. A token missing from an older install (a service added
        # in a later release) is added; existing tokens are kept.
        upstreams = "/etc/bothy-api-gateway/upstreams.json"
        payload = {"marker": "BOTHY_RELEASE2A_UPSTREAM_SECRETS_V1", "version": 1, "tokens": {}}
        if os.path.exists(self.path(upstreams)):
            payload = json.load(open(self.path(upstreams)))
        tokens = payload.setdefault("tokens", {})
        new = [name for name, _ in UPSTREAM_TOKENS if name not in tokens]
        for name in new:
            tokens[name] = secrets.token_urlsafe(32)
        if new:
            if os.path.exists(self.path(upstreams)):
                os.remove(self.path(upstreams))
            self.secret_file(upstreams, json.dumps(payload, indent=2) + "\n", 0o640, "root:bothy-settings", created)
        for name, env in UPSTREAM_TOKENS:
            path = f"/etc/bothy-api-gateway/{env}.env"
            if name in new and os.path.exists(self.path(path)):
                os.remove(self.path(path))  # stale token from an older install: replace with the new one
            self.secret_file(path, f"BOTHY_GATEWAY_TOKEN={tokens[name]}\n", 0o600, "root:root", created)
        owner = f"{self.user}:{self.user}"
        self.secret_file("/etc/bothy-native-webbrowser/token", secrets.token_hex(32) + "\n", 0o600, owner, created)
        config_js = "/var/www/html/assets/bothy-webbrowser/config.js"
        if not os.path.exists(self.path(config_js)):
            token = open(self.path("/etc/bothy-native-webbrowser/token")).read().strip()
            body = ("/* BOTHY_NATIVE_WEBBROWSER_CONFIG */\nwindow.BOTHY_NATIVE_WEBBROWSER_CONFIG=Object.freeze("
                    + json.dumps({"api": "http://127.0.0.1:18790", "token": token}, separators=(",", ":")) + ");\n")
            self.secret_file(config_js, body, 0o644, "root:root", created)
        if pin and not os.path.exists(self.path("/etc/bothy-settings/security.json")):
            if self.test:
                print("  [test] skip: Settings PIN")
            else:
                if self.pin:  # given on standard input, so it never shows up in the process list
                    self.run("/usr/local/sbin/bothy-settings-set-pin", "--pin-stdin", "--no-restart", "--json",
                             input=self.pin + "\n", capture_output=True)
                    self.notes.append("Settings PIN: the one you chose (change it in Settings)")
                else:
                    result = self.run("/usr/local/sbin/bothy-settings-set-pin", "--generate", "--no-restart", "--json",
                                      capture_output=True)
                    pin = json.loads(result.stdout).get("pin", "")
                    self.notes.append(f"Settings PIN: {pin}  (write it down; change it in Settings)")
                created.append("/etc/bothy-settings/security.json")
        # BOTHY_TLS_V1: the https:// certificate other devices reach the Bothy with (services/common/bothy_tls.py).
        # nginx listens on 443 with it, so it must exist before nginx is reloaded.
        import bothy_tls
        if bothy_tls.ensure(self.root)[0]:
            created.append(bothy_tls.TLS_DIR + "/server.crt")
        if self.pretty:
            print(f"  {len(created)} keys and tokens created for this device" if created
                  else "  all keys and tokens already present")
            return
        print("  created: " + (", ".join(created) if created else "nothing, all present"))

    def state_dirs(self):
        import bothy_conf
        count = 0
        for line in open(os.path.join(REPO, "install/dirs.txt")):
            parts = line.split("#", 1)[0].split()
            if len(parts) != 3:
                continue
            path, mode, owner = parts
            target = self.path(path)
            os.makedirs(target, exist_ok=True)
            if not bothy_conf.keeps_owners(target):  # on the drive of a Bothy USB stick (bothy_stick.py)
                continue
            os.chmod(target, int(mode, 8))
            self.chown(target, self.fill_owner(owner))
            if int(mode, 8) & 0o2000:  # setgid: files inside share the folder's group (also after it changed)
                self.regroup(target, self.fill_owner(owner).partition(":")[2], 0)
            count += 1
        print(f"  {count} folders")

    def regroup(self, top, group, add_mode):
        """Give everything below top the group (owners stay) and add_mode's group bits; folders get setgid."""
        if self.test:
            return
        gid = grp.getgrnam(group).gr_gid
        for folder, dirs, files in os.walk(top):
            for name in [*dirs, *files]:
                p = os.path.join(folder, name)
                st = os.lstat(p)
                if stat.S_ISLNK(st.st_mode):
                    continue
                if st.st_gid != gid:
                    os.chown(p, -1, gid)
                is_dir = stat.S_ISDIR(st.st_mode)
                mode = stat.S_IMODE(st.st_mode) | (add_mode | (0o2010 if add_mode else 0) if is_dir else add_mode)
                if mode != stat.S_IMODE(st.st_mode):
                    os.chmod(p, mode)

    def content_dirs(self):
        os.makedirs(self.path(self.content), exist_ok=True)
        import bothy_conf
        self.owned_content = bothy_conf.keeps_owners(self.path(self.content))
        if not self.owned_content:
            for sub in CONTENT_DIRS:
                os.makedirs(self.path(os.path.join(self.content, sub)), exist_ok=True)
            print(f"  {len(CONTENT_DIRS)} folders under {self.content}, on a drive that keeps no owners")
            import bothy_stick
            self.notes += bothy_stick.share(self.path, self.run, live=not (self.test or self.args.image))
            self.starter_packs()
            self.browser_version()
            return
        for sub in CONTENT_DIRS:
            p = self.path(os.path.join(self.content, sub))
            os.makedirs(p, exist_ok=True)
            # Every level below the content folder belongs to the desktop user (gaming/, media/, ...).
            parts = sub.split("/")
            for depth in range(1, len(parts) + 1):
                self.chown(self.path(os.path.join(self.content, *parts[:depth])), f"{self.user}:{self.user}")
        for sub in SHARED_CONTENT:
            p = self.path(os.path.join(self.content, sub))
            self.chown(p, f"{self.user}:{SERVICE_USER}")
            os.chmod(p, 0o2775)
            self.regroup(p, SERVICE_USER, 0o060)  # files: group read/write; folders also get x and setgid
        print(f"  {len(CONTENT_DIRS)} folders under {self.content}"
              f" ({', '.join(SHARED_CONTENT)} shared with the {SERVICE_USER} service user)")
        self.starter_packs()

    def browser_version(self):
        """On a Bothy USB stick: Bothy for the browser of a Windows or Linux PC, on the drive beside the content."""
        drive = self.path("/mnt/bothy")
        if os.path.isdir(os.path.join(drive, "Bothy")):
            self.run(sys.executable, "-B", os.path.join(REPO, "tools/portable/make-portable.py"), drive, "--fetch")

    def starter_packs(self):
        """The Medical protocols and medication library that come with Bothy (content/packs in the repo).

        Each is copied into the device's packs the first time a release has it; a pack the user deleted
        afterwards stays deleted. A newer version of a pack replaces the device's copy only if that copy is
        still exactly as it came (its fingerprint, recorded when it was placed); one the user edited is left
        alone."""
        shipped = os.path.join(REPO, "content/packs")
        if not os.path.isdir(shipped):
            return
        state = self.load_state()
        self.placed_packs = list(state.get("starterPacks") or [])
        self.pack_hashes = dict(state.get("starterPackHashes") or {})
        packs = self.path(os.path.join(self.content, "knowledge/packs"))
        added, updated, kept = [], [], []
        for pack_id in sorted(os.listdir(shipped)):
            source = os.path.join(shipped, pack_id)
            if not os.path.isfile(os.path.join(source, "pack.json")):
                continue
            target = os.path.join(packs, pack_id)
            if pack_id not in self.placed_packs:
                if not os.path.exists(target):
                    self.copy_pack(source, target)
                    added.append(pack_id)
                self.placed_packs.append(pack_id)
            elif os.path.isfile(os.path.join(target, "pack.json")):
                mine = self.read_json(os.path.join(target, "pack.json"))
                if not (mine.get("origin") or {}).get("bundled"):
                    continue  # a pack of the user's own with that name
                theirs = self.read_json(os.path.join(source, "pack.json"))
                if pack_version(mine.get("version")) >= pack_version(theirs.get("version")):
                    if pack_id not in self.pack_hashes and pack_hash(target) == pack_hash(source):
                        self.pack_hashes[pack_id] = pack_hash(source)
                    continue
                recorded = self.pack_hashes.get(pack_id)
                if not recorded or pack_hash(target) != recorded:
                    kept.append(pack_id)  # edited on this device (or not known as it came): left as it is
                    continue
                shutil.rmtree(target)
                self.copy_pack(source, target)
                updated.append(pack_id)
            else:
                continue  # deleted by the user: stays deleted
            self.pack_hashes[pack_id] = pack_hash(source)
        packs_dir = os.path.join(self.content, 'knowledge/packs')
        if added:
            print(f"  added {', '.join(added)} to {packs_dir}")
        if updated:
            print(f"  updated {', '.join(updated)} in {packs_dir}")
        if kept:
            print(f"  kept your edited {', '.join(kept)}; a newer version comes with this release")

    @staticmethod
    def read_json(path):
        try:
            return json.load(open(path, encoding="utf-8"))
        except (OSError, ValueError):
            return {}

    def copy_pack(self, source, target):
        shutil.copytree(source, target)
        for folder, dirs, files in os.walk(target) if self.owned_content else ():
            self.chown(folder, f"{self.user}:{self.user}")
            for name in files:
                self.chown(os.path.join(folder, name), f"{self.user}:{self.user}")

    def venvs(self):
        if self.args.no_packages or self.test:
            print("  skipped")
            return
        for venv, requirements in VENVS:
            if not os.path.exists(os.path.join(venv, "bin/python")):
                self.run("python3", "-m", "venv", venv)
            print(f"  Installing {os.path.basename(requirements)}...", flush=True)
            env = os.environ.copy()
            env.setdefault("PIP_TIMEOUT", "60")
            env.setdefault("PIP_RETRIES", "8")
            env.setdefault("PIP_RESUME_RETRIES", "8")
            pip = (os.path.join(venv, "bin/pip"), "install", "-r", os.path.join(REPO, requirements))
            if self.pretty:  # pip's own lines become the live line; its output goes to the log
                self.run(*pip, env=env)
                continue
            try:
                self.run(*pip, "--quiet", stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env)
            except subprocess.CalledProcessError as exc:
                if exc.stdout:
                    print(exc.stdout.rstrip(), file=sys.stderr)
                raise

    def services(self):
        import bothy_apps
        apps_off = bothy_apps.off(self.path("/etc/bothy/bothy.conf"))
        off_units = {u for a in apps_off for u in bothy_apps.APPS[a][2]}
        enable, disable = [], []
        overlays = ""
        try:
            overlays = open(self.path("/boot/firmware/config.txt")).read()
        except OSError:
            pass
        trackpad_enabled = bool(re.search(r"^\s*dtoverlay\s*=\s*iqs550(?=\s|,|#|$)", overlays, re.M))
        for line in open(os.path.join(REPO, "install/units.txt")):
            parts = line.split("#", 1)[0].split()
            if not parts:
                continue
            if len(parts) > 1 and parts[1] == "iqs550" and not trackpad_enabled:
                continue
            (disable if parts[0] in off_units else enable).append(parts[0])
        nginx_site = self.path("/etc/nginx/sites-enabled/bothy-main.conf")
        if not os.path.lexists(nginx_site):
            os.makedirs(os.path.dirname(nginx_site), exist_ok=True)
            os.symlink("/etc/nginx/sites-available/bothy-main.conf", nginx_site)
        default_site = self.path("/etc/nginx/sites-enabled/default")
        if os.path.islink(default_site):
            os.remove(default_site)
        # Debian's nginx package leaves its own welcome page in the web root; Bothy's pages replace it.
        placeholder = self.path("/var/www/html/index.nginx-debian.html")
        if os.path.isfile(placeholder) and not os.path.islink(placeholder) \
                and "Welcome to nginx!" in (self.read_text(placeholder) or ""):
            os.remove(placeholder)
        # The audio helper is a user unit: enable it in the desktop user's own systemd folder.
        user_units = self.path(self.home + "/.config/systemd/user")
        wants = os.path.join(user_units, "default.target.wants", "bothy-audio-output.service")
        if os.path.lexists(os.path.join(user_units, "bothy-audio-output.service")) and not os.path.lexists(wants):
            os.makedirs(os.path.dirname(wants), exist_ok=True)
            os.symlink("../bothy-audio-output.service", wants)
        self.own_home_dirs()
        self.run("systemctl", "daemon-reload")
        # USB serial radios belong to dialout (99-bothy-serial-radios.rules): apply it to ports already there.
        self.run("udevadm", "control", "--reload-rules", check=False)
        self.run("udevadm", "trigger", "--subsystem-match=tty", "--action=change", check=False)
        self.run("systemctl", "enable", *enable)
        if disable:  # apps switched off in bothy.conf (bothy apps) keep their services off
            for unit in disable:
                bothy_apps.unboot(unit, self.root)  # not `systemctl disable`: it deletes linked unit files
            self.run("systemctl", "stop", *disable, check=False)
        bothy_apps.write_page_data(apps_off, self.path(bothy_apps.PAGE_DATA))
        # The design and theme a browser starts with until it picks its own look (BOTHY_DESIGN, bothy look).
        import bothy_look
        look = bothy_look.setting(self.path("/etc/bothy/bothy.conf"))
        for problem in look["problems"]:
            self.notes.append(f"{problem}; using {look['design']} / {look['theme']} instead (bothy look lists them).")
        bothy_look.write_page_data(look["design"], look["theme"], self.path(bothy_look.PAGE_DATA))
        # Whether the arrow keys move between buttons (GPIO buttons, BOTHY_BUTTONS). config.txt itself only
        # changes through bothy buttons apply or a profile.
        import bothy_buttons
        buttons = bothy_buttons.setting(self.path("/etc/bothy/bothy.conf"))
        if buttons["problems"]:
            self.notes.append("BOTHY_BUTTONS can't be used: " + "; ".join(buttons["problems"]) + ".")
        bothy_buttons.write_page_data({} if buttons["problems"] else buttons["buttons"],
                                      self.path(bothy_buttons.PAGE_DATA))
        # GPS receiver (BOTHY_GPS): gpsd's and chrony's files follow the setting on every install, so gpsd never
        # runs with its own defaults (which take every USB serial port, the Meshtastic radio's too). config.txt
        # itself only changes through bothy gps apply.
        import bothy_gps
        gps = bothy_gps.setting(self.path("/etc/bothy/bothy.conf"))
        if gps["problems"]:
            self.notes.append("BOTHY_GPS can't be used: " + "; ".join(gps["problems"]) + ".")
        gps_done = bothy_gps.services(self.root, self.path("/etc/bothy/bothy.conf"))
        if not self.test:
            bothy_gps.restart(gps_done["changed"], gps_done["device"])
        if gps["mode"] == "gpio" and not self.test:
            status = bothy_gps.status()
            if status["written"] != status["wanted"]:
                self.notes.append("BOTHY_GPS=on: the serial port isn't in config.txt yet. Run: sudo bothy gps apply, "
                                  "then restart.")
        # The Library page reads a catalogue of the ZIM files; on a fresh install that's an empty one.
        if not os.path.exists(self.path("/var/www/html/kiwix/assets/library-live.json")):
            self.run("/usr/local/bin/bothy-refresh-kiwix-index", "--allow-empty", "--no-restart", check=False)
        if self.kiosk:
            if not self.has_kiosk_desktop():
                sys.exit(f"The kiosk needs {self.kiosk_desktop()}. Install it, "
                         "or rerun without --no-packages.")
            state = os.path.join(self.home, ".local", "state")
            os.makedirs(state, exist_ok=True)
            self.chown(os.path.dirname(state), self.user)
            self.chown(state, self.user)
            print(f"  Configuring direct kiosk login for {self.user}")
            self.configure_kiosk()
        elif os.path.islink(self.path(KIOSK_LIGHTDM)) and os.readlink(self.path(KIOSK_LIGHTDM)) == KIOSK_LIGHTDM_TARGET:
            self.links.append(KIOSK_LIGHTDM)  # an update (--no-kiosk) keeps the kiosk login it found
        if self.args.image:  # nothing runs while an image is built, and nginx has no certificate yet
            os.makedirs(self.path("/var/lib/bothy"), exist_ok=True)
            with open(self.path(FIRST_START), "w") as fh:
                fh.write("bothy-first-start.service makes this device's keys, PIN and password, then removes this file.\n")
            self.run("systemctl", "enable", "bothy-first-start.service")
            print(f"  {len(enable)} units enabled, and the first start")
            return
        self.run("nginx", "-t")
        self.run("systemctl", "reload-or-restart", "nginx")
        self.run("systemctl", "start", *[u for u in enable if u.endswith((".timer", ".socket", ".path"))], check=False)
        restart = [u for u in enable if u.endswith(".service")]
        if "iqs550-boot-rebind.service" in restart and not os.path.isdir("/sys/bus/i2c/devices/1-0074"):
            restart.remove("iqs550-boot-rebind.service")  # The overlay takes effect on the next boot.
        if restart:
            self.run("systemctl", "restart", *restart, check=False)
        print(f"  {len(enable)} units enabled" + (f"; switched off: {' '.join(apps_off)}" if apps_off else ""))

    def configure_kiosk(self):
        destination = KIOSK_LIGHTDM
        target = self.path(destination)
        template = KIOSK_LIGHTDM_TARGET
        if os.path.lexists(target) and (not os.path.islink(target) or os.readlink(target) != template):
            sys.exit(f"Move the existing {destination} aside before configuring the Bothy kiosk.")
        os.makedirs(os.path.dirname(target), exist_ok=True)
        if not os.path.lexists(target):
            os.symlink(template, target)
        self.links.append(destination)
        self.run("systemctl", "enable", "lightdm.service")
        self.run("systemctl", "set-default", "graphical.target")

    def own_home_dirs(self):
        """Folders the installer created in the home folder must belong to the desktop user."""
        home = self.path(self.home)
        for repo_path, install_path, _, _ in self.rows:
            if not install_path.startswith(self.home + "/"):
                continue
            d = os.path.dirname(self.path(install_path))
            while d.startswith(home + "/"):
                self.chown(d, f"{self.user}:{self.user}")
                d = os.path.dirname(d)
        for extra in (".config/systemd/user/default.target.wants",):
            p = os.path.join(home, extra)
            if os.path.isdir(p):
                self.chown(p, f"{self.user}:{self.user}")

    def edition_extras(self):
        """The downloads, after the install is recorded: the Full edition's emulators and languages, Ask AI's
        model server when it was chosen, and the Radio app's driver when an RTL-SDR stick is plugged in. A failed download doesn't undo the install; it becomes a note with the
        command that tries again."""
        extras = []
        if self.edition == "full":
            extras += [("gaming", "Game emulators", ["/usr/local/bin/bothy-gaming-install-emulators", "--yes", "--no-update"],
                        "sudo bothy-gaming-install-emulators"),
                       ("translate", "Translate languages", ["/usr/local/bin/bothy", "content", "translate", "all"],
                        "sudo bothy content translate all")]
        if getattr(self, "ai", None) == "yes":
            extras.append(("ask", "Ask AI: Ollama and a small model", ["/usr/local/bin/bothy", "content", "ai"],
                           "sudo bothy content ai"))
        if sdr_stick() and not self.args.image:  # a stick in the PC that builds an image says nothing about its users
            extras.append(("radio", "Radio: driver for the RTL-SDR stick", ["/usr/local/bin/bothy-sdr-setup"], "sudo bothy-sdr-setup"))
        if not extras:
            print("  nothing to download (Light edition, no Ask AI model server)")
            return
        if self.test or self.args.no_packages:
            print("  skipped (--no-packages)" if self.args.no_packages else "  skipped (test install)")
            if self.args.no_packages and (self.previous_edition != "full" or getattr(self, "ai", None) == "yes"):
                self.notes.append("The downloads (emulators and Translate languages for Full, Ask AI's model server) "
                                  "were skipped because of --no-packages. Run the installer again without it, or the "
                                  "commands in docs/install.md.")
            return
        import bothy_apps
        apps_off = bothy_apps.off(self.path("/etc/bothy/bothy.conf"))
        for app, title, command, retry in extras:
            if app in apps_off:
                print(f"  {title}: skipped, the app is switched off")
                continue
            print(f"  {title}", flush=True)
            if self.run(*command, check=False, env={**os.environ, "DEBIAN_FRONTEND": "noninteractive"}).returncode:
                self.notes.append(f"{title} didn't finish (see above). Bothy itself is installed; to try again: {retry}")

    def save_state(self):
        from pathlib import Path
        root = Path(self.path(f"/opt/bothy/releases/{self.version}"))
        state = {"releaseHashes": release_hashes(root), "version": self.version, "installed": datetime.datetime.now().isoformat(timespec="seconds"),
                 "previous": self.previous, "links": self.links, "edition": self.edition,
                 "design": getattr(self, "design", None) or self.load_state().get("design"),
                 "profile": self.args.profile or self.load_state().get("profile"),
                 "askAi": getattr(self, "ai", None) or self.load_state().get("askAi"),
                 "starterPacks": getattr(self, "placed_packs", None) or self.load_state().get("starterPacks") or [],
                 "starterPackHashes": getattr(self, "pack_hashes", None) or self.load_state().get("starterPackHashes") or {}}
        p = self.path("/var/lib/bothy/install.json")
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w") as fh:
            json.dump(state, fh, indent=2)

    def load_state(self):
        try:
            return json.load(open(self.path("/var/lib/bothy/install.json")))
        except (OSError, ValueError):
            return {}

    def main(self):
        steps = (
            ("Checking the system", self.preflight),
            ("Device", self.choose_profile),
            ("Device settings", self.settings),
            ("Settings PIN", self.choose_pin),
            ("Edition", self.choose_edition),
            ("Design", self.choose_design),
            ("Ask AI", self.choose_ai),
            ("System packages", self.packages),
            ("System accounts", self.users),
            ("Stage release", self.release),
            ("Place files", self.place),
            ("Device secrets", self.make_secrets),
            ("State folders", self.state_dirs),
            ("Content folders", self.content_dirs),
            ("Python environments", self.venvs),
            ("Enable services", self.services),
            ("Boot screen", self.boot_screen),
            ("Record installation", self.save_state),
            ("Downloads", self.edition_extras),
        )
        self.banner()
        for number, (title, action) in enumerate(steps, 1):
            self.step(number, len(steps), title)
            try:
                action()
            except (OSError, subprocess.CalledProcessError) as exc:
                if self.pretty:
                    print(f"\n  {self.style('x', '1;' + bothy_cli.DANGER)}  "
                          f"{self.style(f'Installation stopped at {title}.', '1')}")
                    print(f"     {exc}")
                    print("     Nothing is lost: fix the cause and run the installer again.")
                    raise SystemExit(1) from None
                raise SystemExit(f"\nInstallation stopped at {title}.\n{exc}") from None
            except (KeyboardInterrupt, EOFError):  # Ctrl-C, or Ctrl-D at a question
                raise SystemExit(f"\n\nInstallation stopped at {title}. Run the installer again to finish it.") from None
        self.finish()


def main():
    parser = argparse.ArgumentParser(description="Install or update Bothy.")
    parser.add_argument("--user", help="desktop user the kiosk runs as (default: the user who ran sudo)")
    parser.add_argument("--content", default="/data", help="content folder (default: /data)")
    parser.add_argument("--no-packages", action="store_true", help="skip apt packages and Python environments")
    parser.add_argument("--no-kiosk", action="store_true", help="don't turn on desktop autologin for the kiosk")
    parser.add_argument("--force", action="store_true", help="install on an untested system")
    parser.add_argument("--profile", help="apply a device profile from profiles/ (bothy profile lists them)")
    parser.add_argument("--plain", action="store_true", help="use plain-text output")
    parser.add_argument("--edition", choices=("light", "full"),
                        help="light: the Bothy apps; full: also game emulators and all Translate languages "
                             "(default: ask, or the last choice, or light)")
    parser.add_argument("--design", choices=("classic", "rugged", "ranger", "signal", "hearth"),
                        help="how Bothy looks: classic, rugged (angular, high contrast), ranger (trail map), "
                             "signal (radio panel, one colour on black) or hearth (warm, lamp-lit hut); "
                             "default: ask, or the device's design, or classic")
    ai = parser.add_mutually_exclusive_group()
    ai.add_argument("--ask-ai", dest="ask_ai", action="store_true", default=None,
                    help="install Ollama and a small model for Ask AI at the end (about 2 GB; default: ask)")
    ai.add_argument("--no-ask-ai", dest="ask_ai", action="store_false",
                    help="don't install Ask AI's model server (add it later: sudo bothy content ai)")
    pin = parser.add_mutually_exclusive_group()
    pin.add_argument("--pin-file", help="first install: read the Settings PIN (4-16 digits) from this file")
    pin.add_argument("--generate-pin", action="store_true", help="first install: generate the Settings PIN, don't ask")
    parser.add_argument("--image", action="store_true",
                        help="for tools/image/ only: install into a disk image. No keys or PIN are made; each device "
                             "makes its own on its first start")
    parser.add_argument("--root", help="install into this folder instead of / (tests only)")
    try:
        Installer(parser.parse_args()).main()
    except KeyboardInterrupt:
        sys.exit("\nInstallation cancelled. Run the installer again to continue.")


if __name__ == "__main__":
    main()
