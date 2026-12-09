"""Profiles: a saved set of hardware and app choices for a kind of device.

A profile is a file in profiles/ of the release, NAME.conf:

    # One line that says what the profile is for.
    BOTHY_POWER=mcuzone-rp15
    BOTHY_DISPLAY_SCALE=auto
    BOTHY_BUTTONS=up:5 down:6 select:13 back:19
    boot: dtparam=i2c_arm=on

KEY=value lines are written into /etc/bothy/bothy.conf (only the BOTHY_ settings a profile may set).
"boot:" lines are added to the board's /boot/firmware/config.txt if they aren't there yet; a
dtoverlay line only when its overlay file is installed. Both files are backed up first. Nothing else
in them changes, so a profile can be applied again, or another one applied later. BOTHY_BUTTONS also
writes its gpio-key lines (bothy_buttons.py), replacing the ones an earlier setting wrote, and BOTHY_GPS
sets up the GPS receiver as sudo bothy gps apply does (bothy_gps.py), so a fresh install has it on.

    install.sh --profile bothy-deck          on install
    sudo bothy profile bothy-deck            later (bothy profile lists them)
"""
import os
import re
import shutil
import time

import bothy_apps
import bothy_buttons
import bothy_gps

ALLOWED = ("BOTHY_POWER", "BOTHY_MESH", "BOTHY_DISPLAY_SCALE", "BOTHY_APPS_OFF", "BOTHY_BUTTONS", "BOTHY_GPS")
BOOT_CONFIG = "/boot/firmware/config.txt"
HARDWARE = "install/hardware"  # overlay files for Bothy's own hardware (see bring_overlays)
SLUG_OVERLAY = re.compile(r"^[a-z0-9][a-z0-9_-]{0,40}$")
NAME = re.compile(r"^[a-z0-9][a-z0-9-]{0,40}$")


class ProfileError(ValueError):
    pass


def folder(release):
    return os.path.join(release, "profiles")


def available(release):
    """[(name, one-line description)] of the profiles in a release."""
    found = []
    try:
        names = sorted(f[:-5] for f in os.listdir(folder(release)) if f.endswith(".conf"))
    except OSError:
        return found
    for name in names:
        try:
            found.append((name, read(release, name)["about"]))
        except ProfileError:
            continue
    return found


def read(release, name):
    """{'about', 'settings': {KEY: value}, 'boot': [lines]} for one profile."""
    if not NAME.match(name or ""):
        raise ProfileError(f"Not a profile name: {name!r}")
    path = os.path.join(folder(release), name + ".conf")
    try:
        lines = open(path, encoding="utf-8").read().splitlines()
    except OSError:
        raise ProfileError(f"No profile called {name}. `bothy profile` lists them.") from None
    about, settings, boot = "", {}, []
    for number, raw in enumerate(lines, 1):
        line = raw.strip()
        if not line:
            continue
        if line.startswith("#"):
            about = about or line.lstrip("# ").strip()
            continue
        if line.startswith("boot:"):
            value = line[5:].strip()
            if not re.match(r"^(dtparam|dtoverlay|display_auto_detect|hdmi_[a-z_]+|disable_[a-z_]+)=[\w,.=-]+$", value):
                raise ProfileError(f"{name}.conf line {number}: boot line not allowed: {value}")
            boot.append(value)
            continue
        key, sep, value = line.partition("=")
        if not sep or key.strip() not in ALLOWED:
            raise ProfileError(f"{name}.conf line {number}: only {', '.join(ALLOWED)} and boot: lines")
        settings[key.strip()] = value.strip().strip("\"'")
    unknown = bothy_apps.parse(settings.get("BOTHY_APPS_OFF", ""))[1]
    if unknown:
        raise ProfileError(f"{name}.conf names apps that don't exist: {' '.join(unknown)}")
    problems = bothy_buttons.parse(settings.get("BOTHY_BUTTONS", ""))[1]
    if problems:
        raise ProfileError(f"{name}.conf BOTHY_BUTTONS: {'; '.join(problems)}")
    problems = bothy_gps.parse(settings.get("BOTHY_GPS", ""))[2]
    if problems:
        raise ProfileError(f"{name}.conf BOTHY_GPS: {'; '.join(problems)}")
    return {"name": name, "about": about, "settings": settings, "boot": boot}


def conf_text(text, settings):
    """bothy.conf's text with the profile's settings set (lines replaced in place, missing ones added)."""
    for key, value in settings.items():
        line = f"{key}={value}"
        if re.search(rf"^{key}=.*$", text, flags=re.M):
            text = re.sub(rf"^{key}=.*$", lambda _m: line, text, count=1, flags=re.M)
        else:
            text = (text if text.endswith("\n") or not text else text + "\n") + line + "\n"
    return text


def bring_overlays(release, lines, overlays_dir):
    """Overlay files Bothy brings in install/hardware/, copied for dtoverlay= lines when the system has none.
    The operating system usually ships them already; an existing file is never replaced."""
    added = []
    if not os.path.isdir(overlays_dir):
        return added
    for line in lines:
        if not line.startswith("dtoverlay="):
            continue
        overlay = line.split("=", 1)[1].split(",", 1)[0]
        target = os.path.join(overlays_dir, overlay + ".dtbo")
        bundled = os.path.join(release, HARDWARE, overlay + ".dtbo")
        if SLUG_OVERLAY.match(overlay) and not os.path.lexists(target) and os.path.isfile(bundled):
            shutil.copyfile(bundled, target)
            os.chmod(target, 0o644)
            added.append(target)
    return added


def boot_missing(config_text, lines, overlays_dir):
    """(lines to add, lines skipped with the reason) for config.txt."""
    present = {re.sub(r"\s+", "", l) for l in config_text.splitlines() if l.strip() and not l.lstrip().startswith("#")}
    add, skipped = [], []
    for line in lines:
        if re.sub(r"\s+", "", line) in present:
            continue
        if line.startswith("dtoverlay="):
            overlay = line.split("=", 1)[1].split(",", 1)[0]
            if not os.path.exists(os.path.join(overlays_dir, overlay + ".dtbo")):
                skipped.append((line, f"{overlay}.dtbo isn't installed in {overlays_dir}"))
                continue
        add.append(line)
    return add, skipped


def _backup(path):
    if os.path.exists(path):
        copy = f"{path}.before-profile-{time.strftime('%Y%m%d-%H%M%S')}"
        shutil.copy2(path, copy)
        return copy
    return None


def apply(release, name, root="/"):
    """Write a profile into bothy.conf and config.txt. Returns a report: what changed, backups, notes."""
    profile = read(release, name)
    report = {"profile": name, "settings": profile["settings"], "boot_added": [], "boot_skipped": [],
              "overlays_added": [], "backups": [], "reboot": False}
    conf = os.path.join(root, "etc/bothy/bothy.conf")
    try:
        text = open(conf, encoding="utf-8").read()
    except FileNotFoundError:
        text = ""
    new = conf_text(text, profile["settings"])
    if new != text:
        backup = _backup(conf)
        if backup:
            report["backups"].append(backup)
        os.makedirs(os.path.dirname(conf), exist_ok=True)
        tmp = f"{conf}.tmp-{os.getpid()}"
        with open(tmp, "w", encoding="utf-8") as fh:
            fh.write(new)
        os.chmod(tmp, 0o644)
        os.replace(tmp, conf)
    boot = os.path.join(root, BOOT_CONFIG.lstrip("/"))
    if profile["boot"]:
        if not os.path.isfile(boot):
            report["boot_skipped"] = [(l, f"no {BOOT_CONFIG} on this device") for l in profile["boot"]]
        else:
            current = open(boot, encoding="utf-8").read()
            overlays_dir = os.path.join(os.path.dirname(boot), "overlays")
            report["overlays_added"] = bring_overlays(release, profile["boot"], overlays_dir)
            add, skipped = boot_missing(current, profile["boot"], overlays_dir)
            report["boot_skipped"] = skipped
            if add:
                report["backups"].append(_backup(boot))
                block = (("" if current.endswith("\n") or not current else "\n")
                         + f"\n# Bothy profile {name} (added by bothy profile)\n" + "\n".join(add) + "\n")
                with open(boot, "a", encoding="utf-8") as fh:
                    fh.write(block)
                report["boot_added"] = add
                report["reboot"] = True
    if "BOTHY_BUTTONS" in profile["settings"]:
        try:
            buttons = bothy_buttons.apply(root, conf)
        except bothy_buttons.ButtonsError as exc:
            report["boot_skipped"].append(("BOTHY_BUTTONS=" + profile["settings"]["BOTHY_BUTTONS"], str(exc)))
        else:
            if buttons["changed"]:
                report["boot_added"] += buttons["lines"] or ["(the earlier GPIO button lines removed)"]
                report["backups"].append(buttons["backup"])
                report["reboot"] = True
    if "BOTHY_GPS" in profile["settings"]:
        try:
            gps = bothy_gps.apply(root, conf)
        except bothy_gps.GpsError as exc:
            report["boot_skipped"].append(("BOTHY_GPS=" + profile["settings"]["BOTHY_GPS"], str(exc)))
        else:
            if gps["reboot"]:
                report["boot_added"] += gps["lines"] or ["(the GPS serial port lines removed)"]
                report["backups"] += [gps["backup"]] if gps["backup"] else []
                report["reboot"] = True
    return report
