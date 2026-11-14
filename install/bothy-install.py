#!/usr/bin/env python3
"""Installs or updates Bothy on Raspberry Pi OS (Debian 13, 64-bit). Run through ../install.sh.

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
import datetime
import getpass
import grp
import json
import os
import pwd
import re
import secrets
import shutil
import stat
import subprocess
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, "services/common"))
import bothy_cli  # noqa: E402

PLACEHOLDER = re.compile(r"@(BOTHY_[A-Z_]+)@")
# bothy runs the services that read outside data (ZIM files, map downloads, the mesh radio, Ask AI), so a
# fault in one of them can't reach the desktop user's home folder, keys or browser profile.
SERVICE_USER = "bothy"
SYSTEM_USERS = ("bothy-settings", "bothy-vault", SERVICE_USER)
# Content folders those services write to (Library downloads ZIMs, Maps downloads maps) and the desktop user
# fills too: the folder's group is bothy, setgid, and group-writable, so either side can add and remove files.
SHARED_CONTENT = ("kiwix", "maps/pmtiles")
# Services behind the Settings gateway: token name in upstreams.json, and the .env file the service reads it from.
UPSTREAM_TOKENS = (("media", "media"), ("mesh_bridge", "mesh-bridge"), ("mesh_settings", "mesh-settings"),
                   ("translator", "translator"), ("knowledge_editor", "knowledge-editor"), ("maps", "maps"), ("library", "library"))
SYSTEM_GROUPS = ("bothy-gaming",)  # lets the Games service talk to its root helper's socket
PIN_RULE = re.compile(r"^[0-9]{4,16}$")  # the same rule as the Settings page's PIN fields
DESKTOP_GROUPS = ("dialout", "i2c", "gpio", "input", "video", "render", "audio", "plugdev", "netdev", "bluetooth",
                  SERVICE_USER)  # so the desktop user can manage the files the bothy services write
CONTENT_DIRS = ("kiwix", "maps/pmtiles", "media/movies", "media/series", "media/music", "media/photos",
                "media/recordings", "gaming/roms", "gaming/bios", "library", "knowledge/pdfs", "knowledge/images",
                "knowledge/media", "knowledge/packs", "backups", "bothy-transfer", "bothy-imports")
VENVS = (("/opt/bothy-meshtastic-demo/venv", "install/requirements-mesh.txt"),
         ("/opt/bothy-translator-v2", "install/requirements-translator.txt"))


class Installer:
    def __init__(self, args):
        self.args = args
        self.root = os.path.abspath(args.root) if args.root else "/"
        self.test = bool(args.root)
        self.version = open(os.path.join(REPO, "VERSION")).read().strip()
        self.notes = []
        self.pin = None  # chosen Settings PIN; None means generate one
        self.pretty = not args.plain and bothy_cli.color_enabled() and shutil.get_terminal_size().columns >= 52
        if self.pretty:
            try:
                "─━◆✓".encode(sys.stdout.encoding or "ascii")
            except UnicodeEncodeError:
                self.pretty = False

    # Paths and commands --------------------------------------------------------------------------------

    def path(self, p):
        """A device path inside the install root."""
        return os.path.join(self.root, p.lstrip("/"))

    def run(self, *cmd, check=True, **kw):
        if self.test:
            print("  [test] skip:", " ".join(cmd))
            return subprocess.CompletedProcess(cmd, 0, "", "")
        return subprocess.run(cmd, check=check, text=True, **kw)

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
            progress = self.style("━" * (number - 1) + "◆", "36") + "─" * (total - number)
            print(f"\n  {self.style(label, '36')}  {progress}  {self.style(title, '1')}", flush=True)
        else:
            print(f"\n== {label} {title}", flush=True)

    def finish(self):
        message = (f"Test install complete in {self.root}" if self.test
                   else f"Bothy {self.version} is installed.")
        if self.pretty:
            print("\n" + self.style("  " + "─" * 46, "36"))
            print(f"  {self.style('✓', '1;32')}  {self.style(message, '1')}")
        else:
            print(f"\n{message}")
        for note in self.notes:
            print(f"  {self.style('Note', '1;33')}  {note}")
        if not self.test:
            if not self.args.no_kiosk:
                print("  Restart the device to start the kiosk.")
            print(f"  Open the device menu with {self.style('bothy menu', '1')}.")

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
        except OSError:
            pass
        print(f"  {release.get('PRETTY_NAME', 'unknown system')}, {machine}, {model or 'not a Raspberry Pi'}")
        if release.get("VERSION_CODENAME") != "trixie" and not self.test:
            self.warn_or_stop("Bothy is made for Raspberry Pi OS / Debian 13 (trixie).")
        if machine != "aarch64" and not self.test:
            self.warn_or_stop("Bothy needs a 64-bit system (aarch64).")
        if not re.search(r"Raspberry Pi [45]", model) and not self.test:
            self.notes.append("This isn't a Raspberry Pi 4 or 5; hardware features may not work.")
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
        if not os.path.exists(conf):
            user = self.args.user or os.environ.get("SUDO_USER") or ""
            if not user or user == "root":
                sys.exit("Tell the installer which desktop user the kiosk runs as: --user NAME")
            text = open(os.path.join(REPO, "services/common/config/bothy.conf")).read()
            text = re.sub(r"^BOTHY_USER=.*$", f"BOTHY_USER={user}", text, flags=re.M)
            text = re.sub(r"^BOTHY_CONTENT=.*$", f"BOTHY_CONTENT={self.args.content}", text, flags=re.M)
            import bothy_apps
            if 0 < getattr(self, "mem_kb", 0) < bothy_apps.LOW_MEMORY_KB:
                # Ask AI and Translate need about 2.3 GB between them: on a 2 GB Pi they start switched off.
                text = bothy_apps.conf_text_with(text, bothy_apps.LOW_MEMORY_OFF)
                self.notes.append(f"{self.mem_kb // 1024} MB of memory, so Ask AI and Translate start switched off. "
                                  "To use them anyway: sudo bothy apps on ask translate")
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
            for line in report["boot_added"]:
                print(f"    added to {bothy_profiles.BOOT_CONFIG}: {line}")
            for line, why in report["boot_skipped"]:
                self.notes.append(f"Profile line not added: {line} ({why}).")
            if report["reboot"]:
                self.notes.append(f"The profile changed {bothy_profiles.BOOT_CONFIG}; restart the device for it to take effect.")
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

    def choose_pin(self):
        """Ask for the Settings PIN now, before the long steps, so nobody has to wait at the keyboard."""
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

    def packages(self):
        if self.args.no_packages or self.test:
            print("  skipped")
            return
        wanted = []
        for line in open(os.path.join(REPO, "install/packages.txt")):
            line = line.split("#", 1)[0].strip()
            if line:
                wanted.append(line)
        self.run("apt-get", "update")
        # Install what the package sources offer; one missing package mustn't stop the whole install.
        missing = []
        for p in wanted:
            policy = self.run("apt-cache", "policy", p, capture_output=True).stdout
            if not policy.strip() or "Candidate: (none)" in policy:
                missing.append(p)
        if missing:
            self.notes.append("Not available from this system's package sources, skipped: " + ", ".join(missing))
        self.run("apt-get", "install", "-y", "--no-install-recommends", *[p for p in wanted if p not in missing],
                 env={**os.environ, "DEBIAN_FRONTEND": "noninteractive"})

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
                 *sorted(os.path.join("profiles", f) for f in os.listdir(os.path.join(REPO, "profiles")))]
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
        for old in set(state.get("links", [])) - set(placed):
            target = self.path(old)
            if os.path.islink(target) and os.readlink(target).startswith("/opt/bothy/current/"):
                os.remove(target)
                removed += 1
        for repo_link, deck_path, link_target in self.read_tsv("install/links.tsv"):
            target = self.path("/var/www/html/" + repo_link[len("web/"):]) if repo_link.startswith("web/") else None
            if target and not os.path.lexists(target):
                os.makedirs(os.path.dirname(target), exist_ok=True)
                os.symlink(self.content + link_target[len("/data"):] if link_target.startswith("/data/")
                           else link_target, target)
        self.links = sorted(placed)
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

    def make_secrets(self):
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
        self.secret_file("/etc/bothy-webbrowser/token", secrets.token_hex(32) + "\n", 0o600, owner, created)
        self.secret_file("/etc/bothy-native-webbrowser/token", secrets.token_hex(32) + "\n", 0o600, owner, created)
        config_js = "/var/www/html/assets/bothy-webbrowser/config.js"
        if not os.path.exists(self.path(config_js)):
            token = open(self.path("/etc/bothy-native-webbrowser/token")).read().strip()
            body = ("/* BOTHY_NATIVE_WEBBROWSER_CONFIG */\nwindow.BOTHY_NATIVE_WEBBROWSER_CONFIG=Object.freeze("
                    + json.dumps({"api": "http://127.0.0.1:18790", "token": token}, separators=(",", ":")) + ");\n")
            self.secret_file(config_js, body, 0o644, "root:root", created)
        if not os.path.exists(self.path("/etc/bothy-settings/security.json")):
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
        print("  created: " + (", ".join(created) if created else "nothing, all present"))

    def state_dirs(self):
        count = 0
        for line in open(os.path.join(REPO, "install/dirs.txt")):
            parts = line.split("#", 1)[0].split()
            if len(parts) != 3:
                continue
            path, mode, owner = parts
            target = self.path(path)
            os.makedirs(target, exist_ok=True)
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

    def venvs(self):
        if self.args.no_packages or self.test:
            print("  skipped")
            return
        for venv, requirements in VENVS:
            if not os.path.exists(os.path.join(venv, "bin/python")):
                self.run("python3", "-m", "venv", venv)
            print(f"  Installing {os.path.basename(requirements)}...", flush=True)
            try:
                self.run(os.path.join(venv, "bin/pip"), "install", "--quiet", "-r", os.path.join(REPO, requirements),
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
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
            overlays = open("/boot/firmware/config.txt").read()
        except OSError:
            pass
        for line in open(os.path.join(REPO, "install/units.txt")):
            parts = line.split("#", 1)[0].split()
            if not parts:
                continue
            if len(parts) > 1 and parts[1] == "iqs550" and "dtoverlay=iqs550" not in overlays:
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
        self.run("systemctl", "enable", *enable)
        if disable:  # apps switched off in bothy.conf (bothy apps) keep their services off
            for unit in disable:
                bothy_apps.unboot(unit, self.root)  # not `systemctl disable`: it deletes linked unit files
            self.run("systemctl", "stop", *disable, check=False)
        bothy_apps.write_page_data(apps_off, self.path(bothy_apps.PAGE_DATA))
        # Whether the arrow keys move between buttons (GPIO buttons, BOTHY_BUTTONS). config.txt itself only
        # changes through bothy buttons apply or a profile.
        import bothy_buttons
        buttons = bothy_buttons.setting(self.path("/etc/bothy/bothy.conf"))
        if buttons["problems"]:
            self.notes.append("BOTHY_BUTTONS can't be used: " + "; ".join(buttons["problems"]) + ".")
        bothy_buttons.write_page_data({} if buttons["problems"] else buttons["buttons"],
                                      self.path(bothy_buttons.PAGE_DATA))
        # The Library page reads a catalogue of the ZIM files; on a fresh install that's an empty one.
        if not os.path.exists(self.path("/var/www/html/kiwix/assets/library-live.json")):
            self.run("/usr/local/bin/bothy-refresh-kiwix-index", "--allow-empty", "--no-restart", check=False)
        if not self.args.no_kiosk and shutil.which("raspi-config"):
            # Desktop autologin for the desktop user; the labwc autostart then opens the kiosk.
            self.run("raspi-config", "nonint", "do_boot_behaviour", "B4", check=False)
        self.run("nginx", "-t")
        self.run("systemctl", "reload-or-restart", "nginx")
        self.run("systemctl", "start", *[u for u in enable if u.endswith((".timer", ".socket", ".path"))], check=False)
        self.run("systemctl", "restart", *[u for u in enable if u.endswith(".service")], check=False)
        print(f"  {len(enable)} units enabled" + (f"; switched off: {' '.join(apps_off)}" if apps_off else ""))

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

    def save_state(self):
        state = {"version": self.version, "installed": datetime.datetime.now().isoformat(timespec="seconds"),
                 "previous": self.previous, "links": self.links}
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
            ("Device settings", self.settings),
            ("Settings PIN", self.choose_pin),
            ("System packages", self.packages),
            ("System accounts", self.users),
            ("Stage release", self.release),
            ("Place files", self.place),
            ("Device secrets", self.make_secrets),
            ("State folders", self.state_dirs),
            ("Content folders", self.content_dirs),
            ("Python environments", self.venvs),
            ("Enable services", self.services),
            ("Record installation", self.save_state),
        )
        self.banner()
        for number, (title, action) in enumerate(steps, 1):
            self.step(number, len(steps), title)
            try:
                action()
            except (OSError, subprocess.CalledProcessError) as exc:
                raise SystemExit(f"\nInstallation stopped at {title}.\n{exc}") from None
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
    pin = parser.add_mutually_exclusive_group()
    pin.add_argument("--pin-file", help="first install: read the Settings PIN (4-16 digits) from this file")
    pin.add_argument("--generate-pin", action="store_true", help="first install: generate the Settings PIN, don't ask")
    parser.add_argument("--root", help="install into this folder instead of / (tests only)")
    try:
        Installer(parser.parse_args()).main()
    except KeyboardInterrupt:
        sys.exit("\nInstallation cancelled. Run the installer again to continue.")


if __name__ == "__main__":
    main()
