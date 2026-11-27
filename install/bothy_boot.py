"""Configure the Bothy Plymouth splash independently of the desktop."""
import configparser
from pathlib import Path
import os
import re
import shutil
import tempfile

THEMES = Path("/usr/share/plymouth/themes")
FIRMWARE = Path("/boot/firmware")
CONF = Path("/etc/plymouth/plymouthd.conf")
ART = Path(__file__).with_name("boot-screen") / "watermark.png"


def splash_cmdline(text):
    words = text.split()
    for word in ("quiet", "splash", "plymouth.ignore-serial-consoles"):
        if word not in words:
            words.append(word)
    return " ".join(words) + "\n"


def theme_config():
    config = configparser.ConfigParser(interpolation=None)
    config.optionxform = str
    config.read(THEMES / "spinner/spinner.plymouth")
    config["Plymouth Theme"] = {
        "Name": "Bothy", "Description": "Bothy boot screen", "ModuleName": "two-step"
    }
    config["two-step"].update({
        "ImageDir": str(THEMES / "bothy"),
        "WatermarkHorizontalAlignment": ".5", "WatermarkVerticalAlignment": ".46",
        "VerticalAlignment": ".66", "BackgroundStartColor": "0x151816",
        "BackgroundEndColor": "0x151816", "ProgressBarForegroundColor": "0x7899DC",
    })
    return config


def install(run):
    cmdline = FIRMWARE / "cmdline.txt"
    config_path = FIRMWARE / "config.txt"
    if not FIRMWARE.is_mount() or not cmdline.is_file() or not config_path.is_file():
        return "No standard Raspberry Pi firmware partition; skipped boot screen."
    if not all(shutil.which(cmd) for cmd in ("plymouth-set-default-theme", "mkinitramfs", "lsinitramfs")):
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
    # Firmware loads the newest installed kernel of its flavour, which may
    # already have been upgraded by apt during this installation.
    versions = [p.name for p in Path("/lib/modules").glob("*-rpi-" + match[1])]
    if versions:
        kernel = run("sort", "-V", input="\n".join(versions) + "\n",
                     capture_output=True).stdout.splitlines()[-1]
    boot = FIRMWARE / ("initramfs_2712" if match[1] == "2712" else "initramfs8")
    image = Path("/boot/initrd.img-" + kernel)
    theme = THEMES / "bothy"
    backup = Path(tempfile.mkdtemp(prefix="bothy-boot-", dir="/var/backups"))
    paths = [CONF, cmdline, config_path, image, boot]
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
        fd, name = tempfile.mkstemp(prefix=".bothy-boot-", dir=target.parent)
        os.close(fd)
        tmp = Path(name)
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
        shutil.copyfile(ART, theme / "watermark.png")
        with (theme / "bothy.plymouth").open("w") as out:
            theme_config().write(out, space_around_delimiters=False)
        changed.append(CONF)
        run("plymouth-set-default-theme", "bothy")
        with tempfile.TemporaryDirectory(prefix="bothy-initramfs-", dir="/var/tmp") as folder:
            staged = Path(folder) / "initrd"
            run("/usr/sbin/mkinitramfs", "-o", str(staged), kernel)
            listing = run("lsinitramfs", str(staged), capture_output=True).stdout.splitlines()
            for name in ("init", "etc/plymouth/plymouthd.conf",
                         "usr/share/plymouth/themes/bothy/bothy.plymouth",
                         "usr/share/plymouth/themes/bothy/watermark.png",
                         "usr/share/plymouth/themes/bothy/throbber-0001.png"):
                if name not in listing:
                    raise OSError("Boot image missing " + name)
            for dst in (image, boot):
                changed.append(dst)
                replace(staged, dst)
            for dst, value in ((cmdline, splash_cmdline(cmdline.read_text())),
                               (config_path, config if re.search(r"(?m)^\s*auto_initramfs\s*=\s*1\s*$", config) and not re.search(r"(?m)^\s*auto_initramfs\s*=\s*0\s*$", config)
                                else config.rstrip() + "\n\n[all]\nauto_initramfs=1\n")):
                if dst.read_text() == value:
                    continue
                staged = Path(folder) / dst.name
                staged.write_text(value)
                changed.append(dst)
                replace(staged, dst)
            run("sync", "-f", str(FIRMWARE))
            run("sync", "-f", str(image))
    except BaseException:
        for dst in reversed(changed):
            if dst in saved:
                replace(saved[dst], dst)
            else:
                dst.unlink(missing_ok=True)
        if (backup / "theme").exists():
            shutil.copytree(backup / "theme", theme, dirs_exist_ok=True)
        else:
            shutil.rmtree(theme)
        raise
    print("  Bothy boot screen installed and verified.")
    return None
