"""Deck-specific settings, shared by every Bothy service and tool.

Values come from the environment first, then /etc/bothy/bothy.conf (KEY=value lines),
then the defaults below. The defaults match the original deck, so a missing file changes nothing.

    sys.path.insert(0, "/usr/local/lib/bothy")
    import bothy_conf
    media = bothy_conf.content("media")      # /data/media
"""
import ipaddress
import os
try:
    import pwd
except ImportError:  # Windows, where Bothy runs from the stick's drive (tools/portable/)
    pwd = None

CONF_FILE = os.environ.get("BOTHY_CONF", "/etc/bothy/bothy.conf")
DEFAULTS = {
    "BOTHY_CONTENT": "/data",   # where ZIMs, maps, media, games and backups live
    "BOTHY_USER": "user",       # the desktop user the kiosk runs as
}


def _read_file(path):
    values = {}
    try:
        with open(path, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, value = line.split("=", 1)
                values[key.strip()] = value.strip().strip("\"'")
    except OSError:
        pass
    return values


_FILE = _read_file(CONF_FILE)


def get(key, default=None):
    """One setting: environment, then the conf file, then DEFAULTS, then `default`."""
    return os.environ.get(key) or _FILE.get(key) or DEFAULTS.get(key) or default


def _home_of(user):
    try:
        return pwd.getpwnam(user).pw_dir
    except (AttributeError, KeyError):
        return "/home/" + user


CONTENT = get("BOTHY_CONTENT").rstrip("/") or "/"
USER = get("BOTHY_USER")
HOME = get("BOTHY_HOME") or _home_of(USER)


NO_OWNER_FILESYSTEMS = ("exfat", "vfat", "msdos", "ntfs", "ntfs3", "fuseblk")


def keeps_owners(folder):
    """False when a folder is on a drive without Linux owners (exFAT, FAT, NTFS), such as a USB stick that Windows
    opens too: everything there belongs to whoever the drive's mount options say, and chown fails."""
    folder = os.path.realpath(folder)
    try:
        with open("/proc/self/mounts", encoding="utf-8") as fh:
            mounts = [line.split() for line in fh]
    except OSError:
        return True
    best = max((m for m in mounts if (folder + "/").startswith(m[1].rstrip("/") + "/")), key=lambda m: len(m[1]), default=None)
    return best is None or best[2] not in NO_OWNER_FILESYSTEMS


def content(*parts):
    """A path under the content folder, e.g. content("gaming", "roms")."""
    return os.path.join(CONTENT, *parts)


def own_name(host):
    """Whether a request's Host can be this Bothy rather than a website: an IP address, a name without a dot
    (localhost, bothy), .local or .localhost. The device's own screen needs no PIN, and a website opened on it can
    make its own name lead to 127.0.0.1; it can't have one of these. nginx has the same rule (bothy-main.conf)."""
    host = (host or "").strip().lower()
    name = host[1:].partition("]")[0] if host.startswith("[") else host.partition(":")[0]
    name = name.removesuffix(".")
    try:
        ipaddress.ip_address(name)
        return True
    except ValueError:
        return bool(name) and ("." not in name or name.endswith((".local", ".localhost")))


def home(*parts):
    """A path under the desktop user's home folder."""
    return os.path.join(HOME, *parts)
