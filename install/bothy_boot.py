"""Configure the Bothy Plymouth splash independently of the desktop.

The splash follows the design the device's screen shows (bothy_look.shown() in services/common/bothy_look.py:
the kiosk's own look when it has reported one, else the device's): Classic shows the Bothy wordmark with
Plymouth's own spinner, Rugged the hexagon mark with a turning hexagon (tools/release/make-boot-screens.py), red
on black under the Red light theme. The pictures go into the boot image (initramfs), so a change of design
rebuilds it: `bothy_boot.py look`, which bothy-boot-look.service runs whenever /var/lib/bothy/look.js or
screen-look.json changes, does that, and nothing when the splash already matches.

Debian's Plymouth hook copies its own logo over the watermark.png of every two-step theme it puts in the boot
image; Bothy's hook (boot-screen/initramfs-hook, run after it) puts Bothy's back, and install() checks the
picture in the finished image before it uses it.
"""
import configparser
from pathlib import Path
import fcntl
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile

THEMES = Path("/usr/share/plymouth/themes")
FIRMWARE = Path("/boot/firmware")
CONF = Path("/etc/plymouth/plymouthd.conf")
ART = Path(__file__).with_name("boot-screen")
HOOK = Path("/etc/initramfs-tools/hooks/bothy-splash")
LOCK = Path("/run/bothy-boot.lock")
KEEP_BACKUPS = 3

# variant: (pictures folder in boot-screen/, background colour); the same colours as web/boot/.
VARIANTS = {
    "classic": ("", "0x151816"),
    "rugged": ("rugged", "0x0D0F0B"),
    "rugged-red": ("rugged-red", "0x000000"),
    "ranger": ("ranger", "0x142019"),
    "ranger-red": ("ranger-red", "0x000000"),
    "signal": ("signal", "0x000000"),
    "signal-green": ("signal-green", "0x000000"),
    "signal-red": ("signal-red", "0x000000"),
    "hearth": ("hearth", "0x1F1712"),
    "hearth-red": ("hearth-red", "0x000000"),
}


def variant(design, theme):
    """Which splash a look gets (as web/boot/ and bothy-kiosk pick it)."""
    if design == "rugged":
        return "rugged-red" if theme == "redlight" else "rugged"
    if design == "ranger":
        return "ranger-red" if theme == "starlight" else "ranger"
    if design == "signal":
        return {"green": "signal-green", "red": "signal-red"}.get(theme, "signal")
    if design == "hearth":
        return "hearth-red" if theme == "ember" else "hearth"
    return "classic"


def device_variant():
    here = Path(__file__).resolve().parent
    for folder in (here.parent / "services/common", Path("/usr/local/lib/bothy")):
        if (folder / "bothy_look.py").is_file():
            sys.path.insert(0, str(folder))
            break
    import bothy_look
    look = bothy_look.shown()
    return variant(look["design"], look["theme"])


def splash_cmdline(text):
    words = text.split()
    for word in ("quiet", "splash", "plymouth.ignore-serial-consoles"):
        if word not in words:
            words.append(word)
    return " ".join(words) + "\n"


def theme_config(name="classic"):
    background = VARIANTS[name][1]
    config = configparser.ConfigParser(interpolation=None)
    config.optionxform = str
    config.read(THEMES / "spinner/spinner.plymouth")
    config["Plymouth Theme"] = {
        "Name": "Bothy", "Description": "Bothy boot screen", "ModuleName": "two-step"
    }
    config["two-step"].update({
        "ImageDir": str(THEMES / "bothy"),
        "WatermarkHorizontalAlignment": ".5", "WatermarkVerticalAlignment": ".46",
        "VerticalAlignment": ".66", "BackgroundStartColor": background,
        "BackgroundEndColor": background, "ProgressBarForegroundColor": "0x7899DC",
    })
    return config


def hook_text():
    return (ART / "initramfs-hook").read_text()


def prune_backups():
    """Keep the newest few backups of earlier boot screens; each holds two boot images."""
    backups = sorted(Path("/var/backups").glob("bothy-boot-*"), key=lambda p: p.stat().st_mtime)
    for old in backups[:-KEEP_BACKUPS]:
        shutil.rmtree(old, ignore_errors=True)


def install(run, name=None):
    cmdline = FIRMWARE / "cmdline.txt"
    config_path = FIRMWARE / "config.txt"
    if not FIRMWARE.is_mount() or not cmdline.is_file() or not config_path.is_file():
        return "No standard Raspberry Pi firmware partition; skipped boot screen."
    if not all(shutil.which(cmd) for cmd in ("plymouth-set-default-theme", "mkinitramfs", "lsinitramfs", "unmkinitramfs")):
        return "Plymouth or initramfs tools unavailable; skipped boot screen."
    if not (THEMES / "spinner/spinner.plymouth").exists():
        return "Plymouth spinner theme unavailable; skipped boot screen."
    config = config_path.read_text()
    if re.search(r"(?m)^\s*initramfs\s+\S+", config):
        return "Custom initramfs configured; skipped automatic boot screen."
    kernel = os.uname().release
    match = re.search(r"-rpi-(2712|v8)$", kernel)
    if not match:
        return "Unsupported Raspberry Pi kernel; skipped boot screen."
    name = name or device_variant()
    folder = ART / VARIANTS[name][0]
    # Firmware loads the newest installed kernel of its flavour, which may
    # already have been upgraded by apt during this installation.
    versions = [p.name for p in Path("/lib/modules").glob("*-rpi-" + match[1])]
    if versions:
        kernel = run("sort", "-V", input="\n".join(versions) + "\n",
                     capture_output=True).stdout.splitlines()[-1]
    boot = FIRMWARE / ("initramfs_2712" if match[1] == "2712" else "initramfs8")
    image = Path("/boot/initrd.img-" + kernel)
    theme = THEMES / "bothy"
    prune_backups()
    backup = Path(tempfile.mkdtemp(prefix="bothy-boot-", dir="/var/backups"))
    paths = [CONF, cmdline, config_path, image, boot, HOOK]
    saved = {}
    for i, path in enumerate(paths):
        if path.exists():
            saved[path] = backup / str(i)
            shutil.copy2(path, saved[path])
    if theme.exists():
        shutil.copytree(theme, backup / "theme")
    (backup / "paths.txt").write_text("".join(f"{copy.name}\t{path}\n" for path, copy in saved.items()))
    print("  Previous boot screen saved in", backup, flush=True)

    def replace(source, target):
        fd, tmp_name = tempfile.mkstemp(prefix=".bothy-boot-", dir=target.parent)
        os.close(fd)
        tmp = Path(tmp_name)
        try:
            shutil.copyfile(source, tmp)
            if target.exists() and target.parent != FIRMWARE:
                shutil.copymode(target, tmp)
            with tmp.open("rb") as stream:
                os.fsync(stream.fileno())
            os.replace(tmp, target)
        finally:
            tmp.unlink(missing_ok=True)

    changed = []
    try:
        theme.mkdir(exist_ok=True)
        for png in (THEMES / "spinner").glob("*.png"):
            shutil.copyfile(png, theme / png.name)
        # The variant's own pictures: the mark, and for the other designs its spinner (throbber-*.png).
        for png in folder.glob("*.png"):
            if png.name != "spinner.png":
                shutil.copyfile(png, theme / png.name)
        # The theme's "variant" note names the splash once the boot image has its pictures; until then it says
        # "building", which matches no splash, so after an interrupted build the next `look` builds again.
        (theme / "variant").write_text("building\n")
        with (theme / "bothy.plymouth").open("w") as out:
            theme_config(name).write(out, space_around_delimiters=False)
        HOOK.parent.mkdir(parents=True, exist_ok=True)
        changed.append(HOOK)
        HOOK.write_text(hook_text())
        HOOK.chmod(0o755)
        changed.append(CONF)
        run("plymouth-set-default-theme", "bothy")
        with tempfile.TemporaryDirectory(prefix="bothy-initramfs-", dir="/var/tmp") as work:
            staged = Path(work) / "initrd"
            run("/usr/sbin/mkinitramfs", "-o", str(staged), kernel)
            listing = run("lsinitramfs", str(staged), capture_output=True).stdout.splitlines()
            for wanted in ("init", "etc/plymouth/plymouthd.conf",
                           "usr/share/plymouth/themes/bothy/bothy.plymouth",
                           "usr/share/plymouth/themes/bothy/watermark.png",
                           "usr/share/plymouth/themes/bothy/throbber-0001.png"):
                if wanted not in listing:
                    raise OSError("Boot image missing " + wanted)
            # The picture in the image must be Bothy's, not the one Debian's hook puts there.
            unpacked = Path(work) / "unpacked"
            run("unmkinitramfs", str(staged), str(unpacked))
            pictures = list(unpacked.glob("**/usr/share/plymouth/themes/bothy/watermark.png"))
            if not pictures or any(p.read_bytes() != (theme / "watermark.png").read_bytes() for p in pictures):
                raise OSError("Boot image has another picture than Bothy's watermark.png")
            for dst in (image, boot):
                changed.append(dst)
                replace(staged, dst)
            for dst, value in ((cmdline, splash_cmdline(cmdline.read_text())),
                               (config_path, config if re.search(r"(?m)^\s*auto_initramfs\s*=\s*1\s*$", config) and not re.search(r"(?m)^\s*auto_initramfs\s*=\s*0\s*$", config)
                                else config.rstrip() + "\n\n[all]\nauto_initramfs=1\n")):
                if dst.read_text() == value:
                    continue
                staged = Path(work) / dst.name
                staged.write_text(value)
                changed.append(dst)
                replace(staged, dst)
            run("sync", "-f", str(FIRMWARE))
            run("sync", "-f", str(image))
        (theme / "variant").write_text(name + "\n")
    except BaseException:
        for dst in reversed(changed):
            if dst in saved:
                replace(saved[dst], dst)
            else:
                dst.unlink(missing_ok=True)
        if (backup / "theme").exists():
            shutil.copytree(backup / "theme", theme, dirs_exist_ok=True)
            if not (backup / "theme" / "variant").exists():
                (theme / "variant").unlink(missing_ok=True)
        else:
            shutil.rmtree(theme)
        raise
    print(f"  Bothy boot screen ({name}) installed and verified.")
    return None


def installed_variant():
    try:
        return (THEMES / "bothy" / "variant").read_text().strip() or "classic"
    except FileNotFoundError:
        return "classic"


def set_up():
    """Whether the installer has made Bothy's splash the device's (it skips devices it can't do it on)."""
    try:
        return (THEMES / "bothy/bothy.plymouth").is_file() and \
            re.search(r"(?m)^\s*Theme\s*=\s*bothy\s*$", CONF.read_text()) is not None
    except OSError:
        return False


def run_command(*args, input=None, capture_output=False):
    return subprocess.run(args, input=input, capture_output=capture_output, text=True, check=True)


def look():
    """Bring the splash in line with the device's design; nothing when it already is (or isn't set up)."""
    if not set_up():
        print("The Bothy boot screen isn't set up on this device; nothing to change.")
        return 0
    # Again after each build: a change of design during one (systemd folds a start request for this running
    # service into the running one) is built next, so the splash always ends with the last design chosen.
    built = set()
    while True:
        wanted = device_variant()
        if installed_variant() == wanted:
            print(f"The boot screen shows the {wanted} splash.")
            return 0
        if wanted in built:  # built, yet not shown: install() stopped with a note; don't go round again
            return 0
        print(f"Changing the boot screen to the {wanted} splash.", flush=True)
        note = install(run_command, wanted)
        built.add(wanted)
        if note:
            print(note)


def locked(action):
    """One boot image build at a time (the installer and bothy-boot-look.service can both start one)."""
    with open(LOCK, "w") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        return action()


if __name__ == "__main__":
    if sys.argv[1:] != ["look"]:
        sys.exit("usage: bothy_boot.py look")
    if os.geteuid() != 0:
        sys.exit("Run as root.")
    # A build that has started is finished, also when the device shuts down meanwhile (systemd stops this
    # service then and waits for it, bothy-boot-look.service): half a boot image is never left behind. The
    # commands it runs inherit this, so they finish too.
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    sys.exit(locked(look))
