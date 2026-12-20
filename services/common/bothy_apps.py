"""Apps that can be switched off: which ones there are, which services each one runs, and the setting.

BOTHY_APPS_OFF in /etc/bothy/bothy.conf lists the apps that are off, separated by spaces, such as
"ask translate". An app that is off disappears from the top bar, the Apps menu and Home (except Ask AI
and Translate, which stay visible so they can be found again), its page says that it is off, and its
background services are stopped and don't start at boot. Nothing is
deleted: switching it on again brings it back as it was.

    bothy apps                     what is on and off
    sudo bothy apps off ask        switch Ask AI off
    sudo bothy apps on ask         and on again

The pages learn the list from /bothy/apps.js (nginx serves /var/lib/bothy/apps.js), written here.
"""
import json
import os
import re
import subprocess

CONF_FILE = os.environ.get("BOTHY_CONF", "/etc/bothy/bothy.conf")
PAGE_DATA = os.environ.get("BOTHY_APPS_JS", "/var/lib/bothy/apps.js")
KEY = "BOTHY_APPS_OFF"

# id: (English name, German name, services it runs). The id is the Home tile's name (data-home-id).
# Apps without services of their own (Notes, Tools…) are only hidden. Knowledge keeps its services
# running when off, because Medical uses the same pack builder and editor.
APPS = {
    "medical": ("Medical", "Medizin", []),
    "maps": ("Maps", "Karten", ["bothy-maps.service"]),
    "knowledge": ("Knowledge", "Wissen", []),
    "library": ("Library", "Bibliothek", ["bothy-kiwix.service", "bothy-kiwix-delayed-start.timer",
                                          "bothy-library.service", "bothy-library-index.path"]),
    "ask": ("Ask AI", "KI fragen", ["bothy-ask.service", "ollama.service"]),
    "mesh": ("Mesh", "Mesh", ["bothy-meshtastic-demo.service", "bothy-mesh-settings.service"]),
    "notes": ("Notes", "Notizen", []),
    "tools": ("Field tools", "Feldwerkzeuge", []),
    "translate": ("Translate", "Übersetzer", ["bothy-translator-api.service"]),
    "transfer": ("File exchange", "Dateiaustausch", ["bothy-transfer.service"]),
    "vault": ("Vault", "Tresor", ["bothy-vault.socket", "bothy-vault.service"]),
    "webbrowser": ("Web Browser", "Webbrowser", ["bothy-native-webbrowser.service"]),
    "media": ("Media", "Medien", ["bothy-media-api.service"]),
    "gaming": ("Gaming", "Gaming", ["bothy-gaming.service", "bothy-gaming-helper.socket"]),
    "radio": ("Radio", "Radio", ["bothy-sdr.service"]),
    "terminal": ("Terminal", "Terminal", ["bothy-terminal.service"]),
}

# On a device with less memory than this (a 2 GB board; a 4 GB one reports about 3.8 million kB), a first install
# notes that Ask AI and Translate may be slow: together they need about 2.3 GB while both are in use.
LOW_MEMORY_KB = 3_500_000


def parse(value):
    """(known app ids in APPS order, unknown words) from a BOTHY_APPS_OFF value."""
    words = [w for w in re.split(r"[\s,]+", (value or "").strip().lower()) if w]
    return [a for a in APPS if a in words], [w for w in words if w not in APPS]


def _conf_value(path=None):
    try:
        with open(path or CONF_FILE, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if line.startswith(KEY + "="):
                    return line.split("=", 1)[1].strip().strip("\"'")
    except OSError:
        pass
    return ""


def off(path=None):
    """The apps that are off, from the environment or the conf file."""
    return parse(os.environ.get(KEY) or _conf_value(path))[0]


def unknown(path=None):
    """Words in the setting that aren't apps (typos), for bothy doctor."""
    return parse(os.environ.get(KEY) or _conf_value(path))[1]


def conf_text_with(text, ids):
    """The conf file's text with BOTHY_APPS_OFF set to ids; the line is added when it's missing."""
    line = f"{KEY}={' '.join(a for a in APPS if a in ids)}"
    if re.search(rf"^{KEY}=.*$", text, flags=re.M):
        return re.sub(rf"^{KEY}=.*$", line, text, count=1, flags=re.M)
    tail = "" if text.endswith("\n") or not text else "\n"
    return (f"{text}{tail}# Apps that are switched off, such as \"ask translate\" (`bothy apps` lists them).\n{line}\n")


def save(ids, path=None):
    path = path or CONF_FILE
    try:
        text = open(path, encoding="utf-8").read()
    except FileNotFoundError:
        text = ""
    tmp = f"{path}.tmp-{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(conf_text_with(text, ids))
    os.chmod(tmp, 0o644)
    os.replace(tmp, path)


def page_data(ids):
    return ("/* Written by bothy apps (services/common/bothy_apps.py); the apps that are switched off. */\n"
            f"window.BOTHY_APPS_OFF = {json.dumps([a for a in APPS if a in ids])};\n")


def write_page_data(ids, path=None):
    path = path or PAGE_DATA
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.tmp-{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(page_data(ids))
    os.chmod(tmp, 0o644)
    os.replace(tmp, path)


def _systemctl(*args):
    try:
        return subprocess.run(["systemctl", *args], capture_output=True, text=True, timeout=90)
    except (OSError, subprocess.TimeoutExpired) as exc:
        return subprocess.CompletedProcess(args, 1, "", str(exc))


def installed(unit):
    r = _systemctl("show", "-p", "LoadState", "--value", unit)
    return r.returncode == 0 and r.stdout.strip() not in ("", "not-found")


UNIT_DIR = "/etc/systemd/system"


def unboot(unit, root="/"):
    """Keep a unit from starting at boot without `systemctl disable`.

    Bothy's unit files are links into the release (/etc/systemd/system/x.service -> /opt/bothy/current/...),
    and systemd treats those as linked units: `disable` deletes the link itself, so the unit would be gone
    until the installer runs again. This removes only the start-at-boot links in *.wants/ and *.requires/."""
    removed = 0
    base = os.path.join(root, UNIT_DIR.lstrip("/"))
    try:
        folders = [d for d in os.listdir(base) if d.endswith((".wants", ".requires"))]
    except OSError:
        return 0
    for folder in folders:
        link = os.path.join(base, folder, unit)
        if os.path.islink(link):
            os.remove(link)
            removed += 1
    return removed


def apply(ids, enabled_units, only=None):
    """Stop and disable the services of apps that are off; enable and start those of apps that are on.

    enabled_units: the units a normal install enables (units.txt), so switching an app on only starts what
    the installer would have started; on-demand units (sockets started by others) are left alone.
    only: the apps being switched. The others stay as they are, such as Ask AI when a power profile stopped it.
    Returns (unit, action, ok, message) rows."""
    rows = []
    for app, (_, _, units) in APPS.items():
        if only is not None and app not in only:
            continue
        for unit in units:
            if not installed(unit):
                continue
            if app in ids:
                unboot(unit)
                r = _systemctl("stop", unit)
                rows.append((unit, "stopped", r.returncode == 0, (r.stderr or r.stdout).strip()))
            elif unit in enabled_units:
                r = _systemctl("enable", "--now", unit)
                rows.append((unit, "started", r.returncode == 0, (r.stderr or r.stdout).strip()))
    _systemctl("daemon-reload")  # systemd forgets the removed start-at-boot links
    return rows


def memory_kb():
    try:
        for line in open("/proc/meminfo"):
            if line.startswith("MemTotal:"):
                return int(line.split()[1])
    except (OSError, ValueError):
        pass
    return 0
