"""Deck-specific settings, shared by every Cyberdeck service and tool.

Values come from the environment first, then /etc/cyberdeck/cyberdeck.conf (KEY=value lines),
then the defaults below. The defaults match the original deck, so a missing file changes nothing.

    sys.path.insert(0, "/usr/local/lib/cyberdeck")
    import cyberdeck_conf
    media = cyberdeck_conf.content("media")      # /data/media
"""
import os
import pwd

CONF_FILE = os.environ.get("CYBERDECK_CONF", "/etc/cyberdeck/cyberdeck.conf")
DEFAULTS = {
    "CYBERDECK_CONTENT": "/data",   # where ZIMs, maps, media, games and backups live
    "CYBERDECK_USER": "user",       # the desktop user the kiosk runs as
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
    except KeyError:
        return "/home/" + user


CONTENT = get("CYBERDECK_CONTENT").rstrip("/") or "/"
USER = get("CYBERDECK_USER")
HOME = get("CYBERDECK_HOME") or _home_of(USER)


def content(*parts):
    """A path under the content folder, e.g. content("gaming", "roms")."""
    return os.path.join(CONTENT, *parts)


def home(*parts):
    """A path under the desktop user's home folder."""
    return os.path.join(HOME, *parts)
