"""GPIO buttons: push buttons wired to the board's GPIO pins, for moving around the pages without a pointer.

BOTHY_BUTTONS in /etc/bothy/bothy.conf names each button and its GPIO number (BCM numbering, as on
pinout.xyz), separated by spaces:

    BOTHY_BUTTONS=up:17 down:27 left:22 right:23 select:24 back:25

Each button connects its pin to ground; the board's own pull-up keeps the pin high otherwise. Its
gpio-key overlay turns a press into a key, so nothing has to run for the buttons to work:

    up down left right   the arrow keys     select   Enter     back   Escape

`sudo bothy buttons apply` writes one dtoverlay line per button into /boot/firmware/config.txt (backed up
first; a restart makes them work) and tells the pages, through /bothy/input.json, that the arrow keys
should move between buttons and links. Without buttons, the arrow keys scroll as they always did.
"""
import json
import os
import re
import shutil
import time

CONF_FILE = os.environ.get("BOTHY_CONF", "/etc/bothy/bothy.conf")
PAGE_DATA = os.environ.get("BOTHY_INPUT_JSON", "/var/lib/bothy/input.json")
BOOT_CONFIG = "/boot/firmware/config.txt"
KEY = "BOTHY_BUTTONS"

# action: (Linux key code, the key the pages see)
ACTIONS = {
    "up": (103, "ArrowUp"),
    "down": (108, "ArrowDown"),
    "left": (105, "ArrowLeft"),
    "right": (106, "ArrowRight"),
    "select": (28, "Enter"),
    "back": (1, "Escape"),
}
# Pins with another job on most Pis: I2C (battery boards, sensors), the serial console, and ID EEPROM pins.
RESERVED = {0: "the HAT ID EEPROM", 1: "the HAT ID EEPROM", 2: "I2C (SDA)", 3: "I2C (SCL)",
            14: "the serial console (TX)", 15: "the serial console (RX)"}
# The marker in a dtoverlay line's label, so Bothy finds and replaces only its own lines.
LABEL = "bothy-"
_HEADER = "# Bothy GPIO buttons (BOTHY_BUTTONS; sudo bothy buttons apply)"
_LINE = re.compile(r"^\s*dtoverlay=gpio-key,(?P<args>[^#\s]*)")


class ButtonsError(ValueError):
    pass


def parse(value):
    """({action: pin}, [problems]) from a BOTHY_BUTTONS value. Empty means no buttons."""
    buttons, problems = {}, []
    for word in re.split(r"[\s,]+", (value or "").strip().lower()):
        if not word:
            continue
        action, sep, pin = word.partition(":")
        if not sep or action not in ACTIONS:
            problems.append(f"\"{word}\": expected ACTION:PIN, with ACTION one of {' '.join(ACTIONS)}")
            continue
        if not re.fullmatch(r"\d{1,2}", pin) or not 0 <= int(pin) <= 27:
            problems.append(f"\"{word}\": the pin is a GPIO number from 0 to 27")
            continue
        if action in buttons:
            problems.append(f"\"{word}\": {action} is named twice")
            continue
        if int(pin) in buttons.values():
            problems.append(f"\"{word}\": GPIO {pin} is already {_action_of(buttons, int(pin))}")
            continue
        buttons[action] = int(pin)
    return buttons, problems


def _action_of(buttons, pin):
    return next(a for a, p in buttons.items() if p == pin)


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
    """{'buttons': {action: pin}, 'problems': [...], 'value': the raw text} from bothy.conf."""
    value = _conf_value(path)
    buttons, problems = parse(value)
    return {"value": value, "buttons": buttons, "problems": problems}


def boot_lines(buttons):
    """The config.txt lines for these buttons, in ACTIONS order."""
    return [f"dtoverlay=gpio-key,gpio={buttons[a]},keycode={ACTIONS[a][0]},label={LABEL}{a}"
            for a in ACTIONS if a in buttons]


def bothy_lines(config_text):
    """The gpio-key lines Bothy wrote earlier (label bothy-...), as they are in config.txt."""
    found = []
    for line in config_text.splitlines():
        match = _LINE.match(line)
        if match and f"label={LABEL}" in match.group("args"):
            found.append(line.strip())
    return found


def pins_in_use(config_text):
    """{pin: what uses it} for GPIO numbers other dtoverlay/dtparam lines in config.txt name (gpio=, reset=...),
    leaving out Bothy's own buttons."""
    used = {}
    for line in config_text.splitlines():
        line = line.split("#", 1)[0].strip()
        if not line.startswith("dtoverlay=") or f"label={LABEL}" in line:
            continue
        name, _, args = line[len("dtoverlay="):].partition(",")
        for arg in args.split(","):
            key, sep, value = arg.partition("=")
            if sep and re.fullmatch(r"(gpio|gpiopin|pin|reset|irq|int|interrupt|[a-z_]*_gpio|gpio_[a-z]+)", key) \
                    and re.fullmatch(r"\d{1,2}", value):
                used.setdefault(int(value), f"the {name} overlay")
    if re.search(r"^\s*dtparam=i2c_arm=on", config_text, flags=re.M):
        used.setdefault(2, "I2C (SDA)")
        used.setdefault(3, "I2C (SCL)")
    return used


def conflicts(buttons, config_text=""):
    """[(action, pin, what else uses it)] for buttons on pins that have another job."""
    used = pins_in_use(config_text)
    found = []
    for action, pin in buttons.items():
        other = used.get(pin) or RESERVED.get(pin)
        if other:
            found.append((action, pin, other))
    return found


def config_with(config_text, buttons):
    """config.txt's text with Bothy's button lines replaced by the ones for these buttons. Other lines stay.

    The block starts with [all], so the lines count on every board even when config.txt ends in a
    conditional section such as [pi4]."""
    kept, skip_all = [], False
    for line in config_text.splitlines():
        if line.strip() == _HEADER:
            skip_all = True
            continue
        if skip_all and line.strip() == "[all]":
            skip_all = False
            continue
        skip_all = False
        if _LINE.match(line) and f"label={LABEL}" in line:
            continue
        kept.append(line)
    while kept and not kept[-1].strip():
        kept.pop()
    lines = boot_lines(buttons)
    text = "\n".join(kept) + ("\n" if kept else "")
    if lines:
        text += ("\n" if kept else "") + _HEADER + "\n[all]\n" + "\n".join(lines) + "\n"
    return text


def page_data(buttons):
    return json.dumps({"buttons": [a for a in ACTIONS if a in buttons]}) + "\n"


def write_page_data(buttons, path=None):
    path = path or PAGE_DATA
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.tmp-{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(page_data(buttons))
    os.chmod(tmp, 0o644)
    os.replace(tmp, path)


def _conf_path(root):
    """bothy.conf: the real one (or BOTHY_CONF), or the one inside a test root."""
    return CONF_FILE if root == "/" else os.path.join(root, "etc/bothy/bothy.conf")


def apply(root="/", conf=None):
    """Write the buttons from bothy.conf into config.txt and the pages' input.json.

    Returns {'buttons', 'lines', 'changed', 'backup', 'conflicts', 'reboot'}; raises ButtonsError when the
    setting can't be read, so nothing half-applied is left behind."""
    current = setting(conf or _conf_path(root))
    if current["problems"]:
        raise ButtonsError("BOTHY_BUTTONS can't be used: " + "; ".join(current["problems"]))
    buttons = current["buttons"]
    report = {"buttons": buttons, "lines": boot_lines(buttons), "changed": False, "backup": None,
              "conflicts": [], "reboot": False}
    boot = os.path.join(root, BOOT_CONFIG.lstrip("/"))
    if os.path.isfile(boot):
        text = open(boot, encoding="utf-8").read()
        report["conflicts"] = conflicts(buttons, text)
        if report["conflicts"]:
            raise ButtonsError("; ".join(f"{a} is on GPIO {p}, which {other} uses" for a, p, other in report["conflicts"])
                               + ". Choose other pins in BOTHY_BUTTONS.")
        new = config_with(text, buttons)
        if new != text:
            report["backup"] = f"{boot}.before-buttons-{time.strftime('%Y%m%d-%H%M%S')}"
            shutil.copy2(boot, report["backup"])
            tmp = f"{boot}.tmp-{os.getpid()}"
            with open(tmp, "w", encoding="utf-8") as fh:
                fh.write(new)
            os.replace(tmp, boot)
            report["changed"] = report["reboot"] = True
    elif buttons:
        raise ButtonsError(f"No {BOOT_CONFIG}: GPIO buttons need a board with GPIO pins and that boot configuration.")
    write_page_data(buttons, os.path.join(root, PAGE_DATA.lstrip("/")))
    return report


def status(root="/"):
    """(buttons from the setting, Bothy's lines in config.txt now, the lines the setting asks for)."""
    buttons = setting(_conf_path(root))["buttons"]
    try:
        text = open(os.path.join(root, BOOT_CONFIG.lstrip("/")), encoding="utf-8").read()
    except OSError:
        text = ""
    return buttons, bothy_lines(text), boot_lines(buttons)
