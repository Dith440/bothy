#!/usr/bin/env python3
"""What hardware this device has, read from Linux's own interfaces.

Only reads: nothing here writes to a device or probes an I2C address. `bothy hw` prints the
result, the UPS monitor uses it to find a battery, and the kiosk uses it for the screen scale.

Settings in /etc/bothy/bothy.conf (see docs/hardware.md):
    BOTHY_POWER=auto            auto | mcuzone-rp15 | linux-battery | none
    BOTHY_DISPLAY_SCALE=auto    auto | a number such as 0.8
    BOTHY_MESH=auto             auto | serial | serial:/dev/... | tcp:host[:port] | ble | ble:ADDRESS-or-NAME
                                | demo | none

    bothy_hardware.py scale     prints the kiosk's screen scale
"""
import glob
import os
import re
import sys

sys.path.insert(0, "/usr/local/lib/bothy")
sys.path.insert(1, os.path.dirname(os.path.realpath(__file__)))
import bothy_conf  # noqa: E402

POWER_DRIVERS = ("auto", "mcuzone-rp15", "linux-battery", "none")
# Pages are laid out for 1280 CSS px. A narrower screen is scaled to fit, a wider one isn't enlarged.
LAYOUT_WIDTH = 1280
MIN_SCALE = 0.5


def sys_root():
    """/sys, or a stand-in folder for the checks."""
    return os.environ.get("BOTHY_SYS_ROOT", "/sys")


def proc_root():
    return os.environ.get("BOTHY_PROC_ROOT", "/proc")


def dev_root():
    return os.environ.get("BOTHY_DEV_ROOT", "/dev")


def read_text(path):
    try:
        with open(path, encoding="utf-8", errors="replace") as handle:
            return handle.read().strip()
    except OSError:
        return None


def read_number(path):
    text = read_text(path)
    try:
        return float(text) if text not in (None, "") else None
    except ValueError:
        return None


def power_setting():
    value = str(bothy_conf.get("BOTHY_POWER", "auto")).strip().lower()
    return value if value in POWER_DRIVERS else "auto"


# ---- Battery -------------------------------------------------------------------------------

def battery_folders():
    """System batteries in /sys/class/power_supply. A wireless mouse's battery isn't one."""
    found = []
    for path in sorted(glob.glob(os.path.join(sys_root(), "class/power_supply/*"))):
        if (read_text(os.path.join(path, "type")) or "").lower() != "battery":
            continue
        if (read_text(os.path.join(path, "scope")) or "").lower() == "device":
            continue
        if read_text(os.path.join(path, "present")) == "0":
            continue
        found.append(path)
    return found


def mains_online():
    """True or False when a mains or USB supply reports its state, None when none does."""
    state = None
    for path in glob.glob(os.path.join(sys_root(), "class/power_supply/*")):
        if (read_text(os.path.join(path, "type")) or "").lower() == "battery":
            continue
        online = read_text(os.path.join(path, "online"))
        if online in ("0", "1"):
            state = bool(state) or online == "1"
    return state


def read_battery(path):
    """One battery in plain units, or None when it reports no charge level.

    Linux reports microvolts, microamps, microwatts and micro-Wh or micro-Ah. Which of these
    exist depends on the driver, and so does the sign of the current, so the direction comes
    from the status text.
    """
    def value(name, scale=1e-6):
        number = read_number(os.path.join(path, name))
        return None if number is None else number * scale

    voltage = value("voltage_now")
    design_voltage = value("voltage_min_design")
    energy_now, energy_full = value("energy_now"), value("energy_full")
    charge_now, charge_full = value("charge_now"), value("charge_full")

    percent = read_number(os.path.join(path, "capacity"))
    if percent is None and energy_now is not None and energy_full:
        percent = 100.0 * energy_now / energy_full
    if percent is None and charge_now is not None and charge_full:
        percent = 100.0 * charge_now / charge_full
    if percent is None:
        return None
    percent = max(0.0, min(100.0, percent))

    reference_voltage = voltage or design_voltage
    if energy_full is None and charge_full is not None and reference_voltage:
        energy_full = charge_full * reference_voltage

    status = (read_text(os.path.join(path, "status")) or "Unknown").lower()
    current = value("current_now")
    power = value("power_now")
    if power is None and current is not None and reference_voltage:
        power = abs(current) * reference_voltage
    direction = -1 if status == "charging" else 1
    return {
        "name": os.path.basename(path),
        "model": read_text(os.path.join(path, "model_name")) or os.path.basename(path),
        "status": status,
        "percent": percent,
        "voltage_v": voltage or design_voltage,
        "net_current_a": None if current is None else direction * abs(current),
        "net_power_w": None if power is None else direction * abs(power),
        "full_energy_wh": energy_full,
        "seconds_to_empty": read_number(os.path.join(path, "time_to_empty_now")),
    }


# ---- Screen --------------------------------------------------------------------------------

def displays():
    """Connected screens as (connector, width, height), using each one's preferred mode."""
    found = []
    for status in sorted(glob.glob(os.path.join(sys_root(), "class/drm/card*-*/status"))):
        if read_text(status) != "connected":
            continue
        folder = os.path.dirname(status)
        modes = (read_text(os.path.join(folder, "modes")) or "").splitlines()
        size = modes[0].split("x") if modes else []
        try:
            width, height = int(size[0]), int(size[1].rstrip("ip"))
        except (IndexError, ValueError):
            continue
        found.append((os.path.basename(folder).split("-", 1)[-1], width, height))
    return found


def scale_for(width):
    return round(max(MIN_SCALE, min(1.0, width / LAYOUT_WIDTH)), 2)


def display_scale():
    """The kiosk's scale: the setting, or what fits the first connected screen."""
    setting = str(bothy_conf.get("BOTHY_DISPLAY_SCALE", "auto")).strip().lower()
    if setting != "auto":
        try:
            number = float(setting)
            if 0.25 <= number <= 4:
                return number
        except ValueError:
            pass
    screens = displays()
    return scale_for(screens[0][1]) if screens else 1.0


def serial_access_problem(path):
    """Why the Mesh bridge (account bothy, groups bothy and dialout) can't open a serial port, or "" if it can."""
    import grp, stat
    try:
        st = os.stat(path)
    except OSError as error:
        return f"{path}: {error.strerror}"
    mode = stat.S_IMODE(st.st_mode)
    try:
        group = grp.getgrgid(st.st_gid).gr_name
    except KeyError:
        group = str(st.st_gid)
    if mode & 0o006 == 0o006 or (group in ("dialout", "bothy") and mode & 0o060 == 0o060):
        return ""
    return (f"belongs to group {group}, so the Mesh bridge (group dialout) can't open it: "
            "sudo udevadm trigger --subsystem-match=tty, or unplug and replug the radio")


# ---- Mesh radio ----------------------------------------------------------------------------

MESH_TCP_PORT = 4403  # Meshtastic's own TCP port
_BLE_ADDRESS = re.compile(r"[0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5}\Z")
_BLE_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9 _.-]{0,39}\Z")
_HOST = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?\Z|\[[0-9A-Fa-f:]{2,45}\]\Z")


def mesh_setting(value=None):
    """BOTHY_MESH as a dict: kind (auto, serial, tcp, ble, demo or none), path, host, port, address, label.

    auto keeps the old behaviour: a USB serial radio, found by itself (or MESH_PORT in
    /etc/default/bothy-meshtastic-demo). A value that can't be read counts as auto, and
    `problem` says why, so a typo never leaves the mesh dead without a word.
    """
    raw = str(bothy_conf.get("BOTHY_MESH", "auto") if value is None else value).strip() or "auto"
    kind, _, rest = raw.partition(":")
    kind = kind.lower()
    result = {"kind": "auto", "path": "", "host": "", "port": 0, "address": "", "label": "auto", "problem": ""}
    if kind in ("auto", "demo", "none") and not rest:
        result.update(kind=kind, label=kind)
    elif kind == "serial":
        if not rest:
            result.update(kind="serial", label="serial (found by itself)")
        elif rest.startswith("/dev/") and ".." not in rest:
            result.update(kind="serial", path=rest, label=rest)
        else:
            result["problem"] = f"BOTHY_MESH={raw}: a serial port starts with /dev/"
    elif kind == "tcp":
        host, port = rest, MESH_TCP_PORT
        match = re.fullmatch(r"(.+):([0-9]{1,5})", rest)
        if match and not rest.startswith("[") or (match and rest.startswith("[") and match.group(1).endswith("]")):
            host, port = match.group(1), int(match.group(2))
        if host and _HOST.match(host) and 0 < port < 65536:
            result.update(kind="tcp", host=host.strip("[]"), port=port, label=f"{host}:{port}")
        else:
            result["problem"] = f"BOTHY_MESH={raw}: expected tcp:host or tcp:host:port"
    elif kind == "ble":
        # Bluetooth: the radio's address (AA:BB:CC:DD:EE:FF) or the name it advertises; nothing means
        # the only Meshtastic radio in range. It has to be paired once first (docs/hardware.md).
        if not rest:
            result.update(kind="ble", label="Bluetooth (the only radio in range)")
        elif _BLE_ADDRESS.match(rest) or _BLE_NAME.match(rest):
            result.update(kind="ble", address=rest.upper() if _BLE_ADDRESS.match(rest) else rest,
                          label=f"Bluetooth {rest.upper() if _BLE_ADDRESS.match(rest) else rest}")
        else:
            result["problem"] = f"BOTHY_MESH={raw}: expected ble, ble:AA:BB:CC:DD:EE:FF or ble:the radio's name"
    else:
        result["problem"] = f"BOTHY_MESH={raw}: unknown value, using auto"
    return result


def bluetooth_adapters():
    """The device's Bluetooth adapters (hci0, ...)."""
    return sorted(os.path.basename(p) for p in glob.glob(os.path.join(sys_root(), "class/bluetooth/hci*")))


# ---- Other devices -------------------------------------------------------------------------

def serial_radios():
    """USB serial devices a Meshtastic radio could be on, the stable names first."""
    stable = sorted(glob.glob(os.path.join(dev_root(), "serial/by-id/*")))
    if stable:
        return stable
    return sorted(glob.glob(os.path.join(dev_root(), "ttyACM*")) + glob.glob(os.path.join(dev_root(), "ttyUSB*")))


def i2c_buses():
    return sorted(glob.glob(os.path.join(dev_root(), "i2c-*")))


def input_devices():
    """Names of pointers, touch screens and gamepads. Plain keyboards aren't listed."""
    text = read_text(os.path.join(proc_root(), "bus/input/devices")) or ""
    found = []
    for block in text.split("\n\n"):
        name, handlers = "", ""
        for line in block.splitlines():
            if line.startswith("N: Name="):
                name = line.split("=", 1)[1].strip().strip('"')
            elif line.startswith("H: Handlers="):
                handlers = line.split("=", 1)[1]
        if name and ("mouse" in handlers or "js" in handlers):
            found.append(name)
    return found


def has_device_tree():
    """A board such as the Raspberry Pi describes itself in a device tree; a PC doesn't. Only a board with one can
    carry an I2C battery board, GPIO buttons or the trackpad."""
    return os.path.isdir(os.path.join(proc_root(), "device-tree"))


def pc_model():
    """A PC's maker and model from its firmware (DMI), such as "LENOVO ThinkPad T480", or None."""
    vendor = read_text(os.path.join(sys_root(), "class/dmi/id/sys_vendor")) or ""
    product = read_text(os.path.join(sys_root(), "class/dmi/id/product_version")) or ""
    name = read_text(os.path.join(sys_root(), "class/dmi/id/product_name")) or ""
    # Lenovo puts the model people know in product_version; makers fill unset fields with placeholders.
    filler = re.compile(r"^(to be filled|default string|system product name|system version|not applicable|none|0+)",
                        re.I)
    model = product if vendor.upper().startswith("LENOVO") and product and not filler.match(product) else name
    words = [w for w in (vendor, model) if w and not filler.match(w)]
    return " ".join(words) or None


def board():
    model = (read_text(os.path.join(proc_root(), "device-tree/model"))
             or (None if has_device_tree() else pc_model()) or "unknown board")
    meminfo = read_text(os.path.join(proc_root(), "meminfo")) or ""
    memory = next((int(line.split()[1]) // 1024 for line in meminfo.splitlines() if line.startswith("MemTotal:")), None)
    return model.rstrip("\x00"), memory


if __name__ == "__main__":
    if sys.argv[1:] == ["scale"]:
        print(display_scale())
    else:
        print(__doc__.strip())
