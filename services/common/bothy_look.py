"""The device's design and theme: the look every browser starts with until it picks its own.

BOTHY_DESIGN in /etc/bothy/bothy.conf is classic (the default), rugged, ranger, signal or hearth; BOTHY_THEME is one of
that design's themes, or empty for the design's first one. A browser that has applied a look of its own in Settings ›
Appearance keeps it; every other browser (the kiosk before its first Apply, a new phone) starts with this one.

    bothy look                       the device's design and theme
    sudo bothy look design rugged    Rugged for every browser that hasn't picked its own look
    sudo bothy look theme signal     one of the design's themes (bothy look lists them)

The pages learn it from /bothy/look.js (nginx serves /var/lib/bothy/look.js), written here. The installer asks
for the design (its Design step, or --design) and Settings › Appearance can make a look the device's default.

The device's own screen (the kiosk) may show a look of its own; it tells the device which (the loading page at
every start, and Settings › Appearance on Apply, through the settings API), and that goes into
/var/lib/bothy/screen-look.json. The boot splash and the kiosk's loading picture follow shown(): the screen's
own look when it has told one, else the device's.
"""
import json
import os
import re

CONF_FILE = os.environ.get("BOTHY_CONF", "/etc/bothy/bothy.conf")
PAGE_DATA = os.environ.get("BOTHY_LOOK_JS", "/var/lib/bothy/look.js")
SCREEN_FILE = os.environ.get("BOTHY_SCREEN_LOOK", "/var/lib/bothy/screen-look.json")
DESIGN_KEY, THEME_KEY = "BOTHY_DESIGN", "BOTHY_THEME"

# design: (English name, German name, {theme: (English name, German name)}); the first theme is the default.
# Keep in step with DESIGNS in web/assets/cabin/look-v1.js.
DESIGNS = {
    "classic": ("Classic", "Klassisch", {
        "peat": ("Peat", "Torf"), "stone": ("Stone", "Stein"), "night": ("Night", "Nacht"), "snow": ("Snow", "Schnee"),
    }),
    "rugged": ("Rugged", "Rugged", {
        "field": ("Field kit", "Feldausrüstung"), "signal": ("Night signal", "Nachtsignal"),
        "whiteout": ("Whiteout", "Whiteout"), "redlight": ("Red light", "Rotlicht"),
    }),
    "ranger": ("Ranger", "Ranger", {
        "forest": ("Forest", "Wald"), "daylight": ("Daylight", "Tageslicht"), "starlight": ("Starlight", "Sternenlicht"),
    }),
    "signal": ("Signal", "Signal", {
        "amber": ("Amber", "Bernstein"), "green": ("Green", "Grün"), "red": ("Red", "Rot"),
    }),
    "hearth": ("Hearth", "Hearth", {
        "lamplight": ("Lamplight", "Lampenlicht"), "birch": ("Birch", "Birke"), "ember": ("Ember", "Glut"),
    }),
}
DEFAULT_DESIGN = "classic"


def first_theme(design):
    return next(iter(DESIGNS[design][2]))


def clean(design, theme=""):
    """(design, theme) with anything unknown replaced: an unknown design is Classic, an unknown or empty
    theme is the design's first one."""
    design = str(design or "").strip().lower()
    design = design if design in DESIGNS else DEFAULT_DESIGN
    theme = str(theme or "").strip().lower()
    return design, theme if theme in DESIGNS[design][2] else first_theme(design)


def _conf_values(path=None):
    values = {}
    try:
        with open(path or CONF_FILE, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                for key in (DESIGN_KEY, THEME_KEY):
                    if line.startswith(key + "="):
                        values[key] = line.split("=", 1)[1].strip().strip("\"'")
    except OSError:
        pass
    return values


def setting(path=None):
    """The device's look: {"design", "theme", "problems"}. Problems are words in the setting that aren't
    designs or themes (typos), for bothy doctor; the look then falls back as clean() does."""
    values = _conf_values(path)
    design = os.environ.get(DESIGN_KEY) or values.get(DESIGN_KEY, "")
    theme = os.environ.get(THEME_KEY) or values.get(THEME_KEY, "")
    problems = []
    if design and design.strip().lower() not in DESIGNS:
        problems.append(f'{DESIGN_KEY} is "{design}", which isn\'t a design ({", ".join(DESIGNS)})')
    good_design, good_theme = clean(design, theme)
    if theme and theme.strip().lower() not in DESIGNS[good_design][2]:
        problems.append(f'{THEME_KEY} is "{theme}", which isn\'t a theme of {DESIGNS[good_design][0]} '
                        f'({", ".join(DESIGNS[good_design][2])})')
    return {"design": good_design, "theme": good_theme, "problems": problems}


def conf_text_with(text, design, theme):
    """The conf file's text with BOTHY_DESIGN and BOTHY_THEME set; lines that are missing are added."""
    design, theme = clean(design, theme)
    for key, value in ((DESIGN_KEY, design), (THEME_KEY, theme)):
        line = f"{key}={value}"
        if re.search(rf"^{key}=.*$", text, flags=re.M):
            text = re.sub(rf"^{key}=.*$", line, text, count=1, flags=re.M)
            continue
        tail = "" if text.endswith("\n") or not text else "\n"
        note = ("# Design every browser starts with until it picks its own look in Settings > Appearance: classic,\n"
                "# rugged, ranger, signal or hearth. Change it with `sudo bothy look design rugged`; `bothy look` lists the themes.\n"
                if key == DESIGN_KEY else "# One of the design's themes; empty is the design's first one.\n")
        text = f"{text}{tail}{note}{line}\n"
    return text


def _write(path, text):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    tmp = f"{path}.tmp-{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(text)
    os.chmod(tmp, 0o644)
    os.replace(tmp, path)


def save(design, theme="", path=None):
    path = path or CONF_FILE
    try:
        text = open(path, encoding="utf-8").read()
    except FileNotFoundError:
        text = ""
    _write(path, conf_text_with(text, design, theme))


def page_data(design, theme=""):
    design, theme = clean(design, theme)
    return ("/* Written by bothy look (services/common/bothy_look.py): the look a browser starts with until it\n"
            "   picks its own in Settings > Appearance. */\n"
            f"window.BOTHY_DEVICE_LOOK = {json.dumps({'design': design, 'theme': theme})};\n")


def write_page_data(design, theme="", path=None):
    _write(path or PAGE_DATA, page_data(design, theme))


def apply(design, theme="", conf=None, page=None):
    """Save the device's look and write the pages' copy: what `sudo bothy look`, the installer and
    Settings › Appearance all do. Returns the cleaned (design, theme)."""
    design, theme = clean(design, theme)
    save(design, theme, conf)
    write_page_data(design, theme, page)
    return design, theme


def screen(path=None):
    """The look the device's own screen last said it shows: {"design", "theme"}, or None when it hasn't."""
    try:
        with open(path or SCREEN_FILE, encoding="utf-8") as fh:
            given = json.load(fh)
    except (OSError, ValueError):
        return None
    if not isinstance(given, dict) or given.get("design") not in DESIGNS:
        return None
    design, theme = clean(given["design"], given.get("theme", ""))
    return {"design": design, "theme": theme}


def write_screen(design, theme="", path=None):
    """Record the look the device's own screen shows; an empty design: it shows the device's look (the kiosk
    has none of its own). Returns (design, theme, changed); an unchanged look isn't written again, so what
    watches the file (bothy-boot-look.path) only wakes for a real change."""
    if not design:
        if screen(path) is None:
            return "", "", False
        _write(path or SCREEN_FILE, "{}\n")  # written, not removed: a write surely wakes bothy-boot-look.path
        return "", "", True
    design, theme = clean(design, theme)
    if screen(path) == {"design": design, "theme": theme}:
        return design, theme, False
    _write(path or SCREEN_FILE, json.dumps({"design": design, "theme": theme}) + "\n")
    return design, theme, True


def shown(conf=None, screen_path=None):
    """The look the device's screen shows: its own when it has told one, else the device's."""
    own = screen(screen_path)
    if own:
        return own
    device = setting(conf)
    return {"design": device["design"], "theme": device["theme"]}
