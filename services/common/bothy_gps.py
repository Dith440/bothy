"""GPS receiver: the device's position on the map and in Tools, its clock from the satellites, and the fix in the
status line.

BOTHY_GPS in /etc/bothy/bothy.conf says where the receiver is:

    BOTHY_GPS=off            no receiver (the default)
    BOTHY_GPS=on             a receiver board (such as a GT-U7 or another u-blox NEO-6M/7M) on the GPIO serial port:
                             its TX to pin 10 (GPIO 15, RXD), its RX to pin 8 (GPIO 14, TXD), VCC and GND to the
                             board's power pins
    BOTHY_GPS=/dev/ttyUSB0   a USB receiver on that port (nothing changes in config.txt)

`sudo bothy gps on` (or `apply` after editing the file) writes it where it is used:
  - /boot/firmware/config.txt, backed up first: the serial port on GPIO 14/15 (uart0-pi5 on a Pi 5; enable_uart on
    older boards, whose cmdline.txt then also loses the serial console, so the receiver isn't sent boot messages);
    a restart makes the port appear
  - /etc/default/gpsd: gpsd reads that port and nothing else (no USB auto-detection, which would take the
    Meshtastic radio's port), and keeps reading without a client so the clock has the time
  - /etc/chrony/conf.d/bothy-gps.conf: chrony takes the time from gpsd (refid GPS), so the clock is set without a
    network; with a network it weighs the GPS time against the time servers

bothy-gps.service (services/gps/bothy-gps-api.py) passes on what gpsd hears: a summary without coordinates for the
status line (/api/status), and the position only through the Settings gateway, so only the device's own screen
and browsers unlocked with the Settings PIN see where it is.
"""
import os
import re
import shutil
import subprocess
import time

CONF_FILE = os.environ.get("BOTHY_CONF", "/etc/bothy/bothy.conf")
BOOT_CONFIG = "/boot/firmware/config.txt"
BOOT_CMDLINE = "/boot/firmware/cmdline.txt"
GPSD_DEFAULTS = "/etc/default/gpsd"
CHRONY_CONF = "/etc/chrony/conf.d/bothy-gps.conf"
KEY = "BOTHY_GPS"
PINS = (14, 15)

_HEADER = "# Bothy GPS receiver (BOTHY_GPS; sudo bothy gps apply)"
_END = "# end of Bothy GPS receiver"
_CONSOLE = re.compile(r"(?:^|\s)console=(?:serial0|ttyS0|ttyAMA0),\d+(?=\s|$)")

GPSD_TEXT = """# Written by Bothy (BOTHY_GPS in /etc/bothy/bothy.conf; sudo bothy gps apply). Changes here are replaced.
# The receiver's port only: no USB auto-detection, which would take the Meshtastic radio's port.
DEVICES="{device}"
# -n: keep reading without a client, so chrony always has the time.
GPSD_OPTIONS="-n"
USBAUTO="false"
"""

CHRONY_TEXT = """# Written by Bothy (BOTHY_GPS in /etc/bothy/bothy.conf; sudo bothy gps apply). Changes here are replaced.
# The time from the GPS receiver, as gpsd passes it on (shared memory segment 0). The serial sentences arrive a
# little after the second they name, hence the offset; with a network chrony weighs them against the time servers.
refclock SHM 0 refid GPS precision 1e-1 offset 0.15 delay 0.2
"""


class GpsError(ValueError):
    pass


def parse(value):
    """(mode, device, problems): mode is off, gpio or usb; device is the port gpsd reads ('' when off)."""
    value = (value or "").strip()
    word = value.lower()
    if word in ("", "off", "no", "false", "0", "none"):
        return "off", "", []
    if word in ("on", "yes", "true", "1", "gpio"):
        return "gpio", "", []
    if re.fullmatch(r"/dev/[A-Za-z0-9._/-]+", value) and ".." not in value:
        return "usb", value, []
    return "off", "", [f"\"{value}\": expected off, on, or a receiver's port such as /dev/ttyUSB0"]


def _conf_value(path=None):
    try:
        with open(path or CONF_FILE, encoding="utf-8") as fh:
            for line in fh:
                key, sep, value = line.strip().partition("=")
                if sep and key.strip() == KEY:
                    return value.strip().strip("\"'")
    except OSError:
        pass
    return ""


def setting(path=None):
    """{'value', 'mode', 'device', 'problems'} from bothy.conf; device is '' for the GPIO port until board() is known."""
    value = _conf_value(path)
    mode, device, problems = parse(value)
    return {"value": value, "mode": mode, "device": device, "problems": problems}


def board(root="/"):
    """'pi5' for a Raspberry Pi 5 (or a board built on it), 'pi' for an older Raspberry Pi, None otherwise."""
    try:
        with open(os.path.join(root, "proc/device-tree/model"), encoding="utf-8", errors="replace") as fh:
            model = fh.read().strip("\0\n ")
    except OSError:
        return None
    if not model.startswith("Raspberry Pi"):
        return None
    return "pi5" if re.search(r"Raspberry Pi (5|500)|Compute Module 5", model) else "pi"


def gpio_device(kind):
    """The port the GPIO pins 14/15 give: UART0 on a Pi 5, the primary serial port (serial0) on older boards."""
    return "/dev/ttyAMA0" if kind == "pi5" else "/dev/serial0"


def device_for(current, kind):
    if current["mode"] == "gpio":
        return gpio_device(kind)
    return current["device"]


def boot_lines(kind):
    """The config.txt lines that put a serial port on GPIO 14/15."""
    return ["dtoverlay=uart0-pi5"] if kind == "pi5" else ["enable_uart=1"]


def block(config_text):
    """Bothy's GPS lines in config.txt now (without the header, [all] and end marker)."""
    found, inside = [], False
    for line in config_text.splitlines():
        if line.strip() == _HEADER:
            inside = True
            continue
        if inside and line.strip() == _END:
            break
        if inside and line.strip() and line.strip() != "[all]":
            found.append(line.strip())
    return found


def config_with(config_text, lines):
    """config.txt's text with Bothy's GPS block replaced by one with these lines (none: no block). Other lines stay.

    The block starts with [all], so it counts on every board even when config.txt ends in a conditional section."""
    kept, inside = [], False
    for line in config_text.splitlines():
        if line.strip() == _HEADER:
            inside = True
            continue
        if inside:
            if line.strip() == _END:
                inside = False
            continue
        kept.append(line)
    while kept and not kept[-1].strip():
        kept.pop()
    text = "\n".join(kept) + ("\n" if kept else "")
    if lines:
        text += ("\n" if kept else "") + _HEADER + "\n[all]\n" + "\n".join(lines) + "\n" + _END + "\n"
    return text


def cmdline_without_console(text):
    """cmdline.txt without a kernel console on the serial port the receiver uses (older boards only)."""
    return re.sub(r"\s+", " ", _CONSOLE.sub("", text)).strip() + "\n"


def pin_conflicts(config_text):
    """[(pin, what else uses it)] for GPIO 14/15 in config.txt's other overlays."""
    import bothy_buttons
    used = bothy_buttons.pins_in_use(config_text)
    return [(pin, used[pin]) for pin in PINS if pin in used]


def gpsd_text(device):
    return GPSD_TEXT.format(device=device)


def _read(path):
    try:
        with open(path, encoding="utf-8") as fh:
            return fh.read()
    except OSError:
        return None


def _write(path, text, backup_suffix=None):
    """Write text to path (atomically); a backup of the old file first when backup_suffix is given.
    Returns the backup's path, or None."""
    backup = None
    if backup_suffix and os.path.exists(path):
        backup = stem = f"{path}.{backup_suffix}-{time.strftime('%Y%m%d-%H%M%S')}"
        n = 1
        while os.path.exists(backup):  # two changes in one second keep both backups
            n += 1
            backup = f"{stem}-{n}"
        shutil.copy2(path, backup)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.tmp-{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(text)
    if os.path.exists(path):
        shutil.copymode(path, tmp)
    else:
        os.chmod(tmp, 0o644)
    os.replace(tmp, path)
    return backup


def _conf_path(root):
    return CONF_FILE if root == "/" else os.path.join(root, "etc/bothy/bothy.conf")


def services(root="/", conf=None):
    """Write gpsd's and chrony's files for the setting (no restart needed for the port: no config.txt here).

    Returns {'device', 'changed': [paths]}; the installer runs this on every install, so gpsd never starts with
    its own defaults (which look at every USB serial port)."""
    current = setting(conf or _conf_path(root))
    device = "" if current["problems"] else device_for(current, board(root))
    changed = []
    gpsd = os.path.join(root, GPSD_DEFAULTS.lstrip("/"))
    if _read(gpsd) != gpsd_text(device):
        _write(gpsd, gpsd_text(device))
        changed.append(GPSD_DEFAULTS)
    chrony = os.path.join(root, CHRONY_CONF.lstrip("/"))
    if os.path.isdir(os.path.dirname(os.path.dirname(chrony))):  # chrony is installed (/etc/chrony)
        if device and _read(chrony) != CHRONY_TEXT:
            _write(chrony, CHRONY_TEXT)
            changed.append(CHRONY_CONF)
        elif not device and os.path.exists(chrony):
            os.remove(chrony)
            changed.append(CHRONY_CONF)
    return {"device": device, "changed": changed}


def restart(changed, device, run=None):
    """Restart gpsd and chrony when their files changed (on the real system only)."""
    run = run or (lambda *a: subprocess.run(a, check=False, capture_output=True))
    if not shutil.which("systemctl"):
        return
    if GPSD_DEFAULTS in changed and os.path.exists("/lib/systemd/system/gpsd.service"):
        if device:
            run("systemctl", "enable", "gpsd.socket", "gpsd.service")
        run("systemctl", "restart", "gpsd.service")
    if CHRONY_CONF in changed and os.path.exists("/lib/systemd/system/chrony.service"):
        run("systemctl", "restart", "chrony.service")


def apply(root="/", conf=None, run=None):
    """Write BOTHY_GPS into config.txt (and cmdline.txt on boards older than the Pi 5), gpsd's and chrony's files.

    Returns {'mode', 'device', 'lines', 'changed', 'backup', 'reboot', 'console'}; raises GpsError when the setting
    can't be used, before anything is changed."""
    current = setting(conf or _conf_path(root))
    if current["problems"]:
        raise GpsError("BOTHY_GPS can't be used: " + "; ".join(current["problems"]))
    kind = board(root)
    boot = os.path.join(root, BOOT_CONFIG.lstrip("/"))
    report = {"mode": current["mode"], "device": device_for(current, kind), "lines": [], "changed": False,
              "backup": None, "reboot": False, "console": False}
    if current["mode"] == "gpio":
        if kind is None or not os.path.isfile(boot):
            raise GpsError(f"BOTHY_GPS=on needs a Raspberry Pi with {BOOT_CONFIG}. For a USB receiver, set its "
                           "port instead, such as BOTHY_GPS=/dev/ttyUSB0.")
        report["lines"] = boot_lines(kind)
    if os.path.isfile(boot):
        text = open(boot, encoding="utf-8").read()
        if report["lines"]:
            clashes = pin_conflicts(text)
            if clashes:
                raise GpsError("; ".join(f"GPIO {pin} is used by {other}" for pin, other in clashes)
                               + ". The GPS receiver needs GPIO 14 and 15.")
        new = config_with(text, report["lines"])
        if new != text:
            report["backup"] = _write(boot, new, "before-gps")
            report["changed"] = report["reboot"] = True
    cmdline = os.path.join(root, BOOT_CMDLINE.lstrip("/"))
    if report["lines"] and kind == "pi" and os.path.isfile(cmdline):
        text = open(cmdline, encoding="utf-8").read()
        new = cmdline_without_console(text)
        if new.split() != text.split():
            _write(cmdline, new, "before-gps")
            report["changed"] = report["reboot"] = report["console"] = True
    done = services(root, conf)
    if done["changed"]:
        report["changed"] = True
        if root == "/":
            restart(done["changed"], done["device"], run)
    return report


def save(value, path=None):
    """Set BOTHY_GPS in bothy.conf (the line is added when it's missing)."""
    path = path or CONF_FILE
    text = _read(path) or ""
    line = f"{KEY}={value}"
    if re.search(rf"^{KEY}=.*$", text, flags=re.M):
        text = re.sub(rf"^{KEY}=.*$", line, text, count=1, flags=re.M)
    else:
        tail = "" if text.endswith("\n") or not text else "\n"
        text += (f"{tail}\n# GPS receiver: off, on (a board on the GPIO serial port) or a USB receiver's port.\n"
                 f"# Change it with `sudo bothy gps on` / `sudo bothy gps off`.\n{line}\n")
    _write(path, text)


def status(root="/"):
    """{'setting', 'board', 'device', 'written': Bothy's config.txt lines now, 'wanted': the lines the setting asks
    for, 'gpsd': the device gpsd is set to read, 'port': whether the device exists}."""
    current = setting(_conf_path(root))
    kind = board(root)
    device = "" if current["problems"] else device_for(current, kind)
    wanted = boot_lines(kind) if current["mode"] == "gpio" and kind else []
    written = block(_read(os.path.join(root, BOOT_CONFIG.lstrip("/"))) or "")
    gpsd = ""
    match = re.search(r'^DEVICES="([^"]*)"', _read(os.path.join(root, GPSD_DEFAULTS.lstrip("/"))) or "", flags=re.M)
    if match:
        gpsd = match.group(1).strip()
    return {"setting": current, "board": kind, "device": device, "written": written, "wanted": wanted,
            "gpsd": gpsd, "port": bool(device) and os.path.exists(os.path.join(root, device.lstrip("/")))}
