"""URL handling and desktop detection, shared by the launcher and browser."""
from pathlib import Path
import ipaddress
import json
import os
import re
import math
from urllib.parse import quote, quote_plus, urlsplit

DEFAULT_URL = 'https://duckduckgo.com/'

APPEARANCE_VALUES = {
    'theme': ['mint','amber','arctic','red','violet','mono'],
    'background': ['aurora','clean','grid','scanlines'], 'depth': ['standard','black'],
    'density': ['comfortable','compact'], 'text': ['90','100','110','120'],
    'corners': ['rounded','compact','tactical'], 'motion': ['full','reduced','off'],
    'shadows': ['soft','off'], 'header': ['glass','solid'], 'contrast': ['standard','high'],
}
# Keep in step with DESIGNS, THEMES and ACCENTS in web/assets/cabin/look-v1.js. "nav" (the menu at the side) is left
# out on purpose: this browser's own bar is a band above the web page and stays there.
CABIN_VALUES = {
    'design': ['classic', 'rugged', 'ranger', 'signal', 'hearth'],
    'theme': ['stone', 'peat', 'night', 'snow', 'field', 'signal', 'whiteout', 'redlight',
              'forest', 'daylight', 'starlight', 'amber', 'green', 'red',
              'lamplight', 'birch', 'ember'],
    'accent': ['blue', 'teal', 'moss', 'amber', 'rust', 'plum', 'slate',
               'hazard', 'cyan', 'lime', 'magenta', 'bone', 'ember',
               'blaze', 'sun', 'lake', 'fern', 'birch', 'berry', 'glow',
               'lamp', 'madder', 'ochre', 'sage', 'heather', 'loch', 'custom'],
    'text': ['90', '95', '100', '105', '110', '115', '120', '125', '130'],
    'density': ['comfortable', 'compact'], 'corners': ['rounded', 'small', 'square'],
    'background': ['plain', 'grid', 'lines'], 'dark': ['peat', 'black'],
    'motion': ['full', 'reduced', 'off'], 'contrast': ['standard', 'strong'],
}
DEFAULT_PALETTE = dict(bg='#111516', panel='#1a2022', raised='#222a2d', line='#354044',
                       muted='#aebbbd', text='#edf2ef', accent='#68e5c5', soft='#233835', header='#171d1f')


def validate_appearance(value):
    """Only transfer appearance fields, never arbitrary browser storage or code."""
    if value is None:
        return None
    if not isinstance(value, dict):
        raise ValueError('Invalid browser appearance.')
    settings = value.get('settings', {})
    palette = value.get('palette', {})
    if not isinstance(settings, dict) or not isinstance(palette, dict):
        raise ValueError('Invalid browser appearance.')
    clean = {}
    for name, choices in APPEARANCE_VALUES.items():
        if name in settings:
            if settings[name] not in choices:
                raise ValueError('Invalid browser appearance setting.')
            clean[name] = settings[name]
    accent = settings.get('customAccent', '')
    if not isinstance(accent, str) or (accent and not re.fullmatch(r'#[0-9a-fA-F]{6}', accent)):
        raise ValueError('Invalid browser accent.')
    clean['customAccent'] = accent
    colors = {}
    for name in DEFAULT_PALETTE:
        if name in palette:
            color = palette[name]
            if not isinstance(color, str) or not re.fullmatch(r'#[0-9a-fA-F]{6}', color):
                raise ValueError('Invalid browser color.')
            colors[name] = color.lower()
    language = value.get('language', 'en')
    if language not in {'en','de'}:
        raise ValueError('Invalid browser language.')
    result = dict(settings=clean, palette=colors, language=language)
    look = value.get('look')
    if look is not None:
        if not isinstance(look, dict):
            raise ValueError('Invalid Cabin appearance.')
        cabin = {}
        for name, choices in CABIN_VALUES.items():
            if name in look:
                if look[name] not in choices:
                    raise ValueError('Invalid Cabin appearance setting.')
                cabin[name] = look[name]
        custom = look.get('custom', '')
        if not isinstance(custom, str) or (custom and not re.fullmatch(r'#[0-9a-fA-F]{6}', custom)):
            raise ValueError('Invalid Cabin accent.')
        cabin['custom'] = custom
        result['look'] = cabin
    return result


def validate_saved(value):
    """The websites saved on the kiosk's Browser page, handed to the window once: up to 24 names and http(s) addresses."""
    if value is None:
        return None
    if not isinstance(value, list) or len(value) > 24:
        raise ValueError('Invalid saved websites.')
    clean = []
    for item in value:
        if not isinstance(item, dict) or not isinstance(item.get('name'), str) or not isinstance(item.get('url'), str):
            raise ValueError('Invalid saved website.')
        name = item['name'].strip()[:40]
        url = item['url'].strip()
        if not name or not re.match(r'^https?://', url, re.I):
            raise ValueError('Invalid saved website.')
        clean.append({'name': name, 'url': normalize_target(url)})
    return clean


def validate_display_scale(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError('Invalid browser display scale.')
    if not math.isfinite(value) or not .25 <= value <= 4:
        raise ValueError('Invalid browser display scale.')
    return float(value)


def logical_zoom(display_scale, device_ratio):
    """Translate kiosk physical pixels per CSS pixel to Qt logical pixels."""
    return max(.25, min(5.0, display_scale / max(.25, device_ratio)))


def kiosk_scale(uid, proc_root=Path('/proc'), fallback=1.0):
    """Use the running kiosk's scale; do not change global desktop scaling."""
    for process in sorted(Path(proc_root).glob('[0-9]*')):
        try:
            if process.stat().st_uid != uid:
                continue
            if (process/'comm').read_text().strip() not in {'chromium','chromium-browse','chrome'}:
                continue
            arguments=(process/'cmdline').read_bytes().decode(errors='replace').split('\0')
            if '--kiosk' not in arguments or any(a.startswith('--type=') for a in arguments):
                continue
            for index, argument in enumerate(arguments):
                if argument.startswith('--force-device-scale-factor='):
                    value=float(argument.split('=',1)[1])
                elif argument=='--force-device-scale-factor' and index+1<len(arguments):
                    value=float(arguments[index+1])
                else:
                    continue
                if math.isfinite(value) and .5<=value<=2:
                    return value
        except (OSError,ValueError):
            continue
    return fallback


def normalize_target(value):
    if not isinstance(value, str):
        raise ValueError('Enter a website address or search text.')
    raw = value.strip()
    if not raw:
        return DEFAULT_URL
    if len(raw) > 4096 or any(ord(c) < 32 or ord(c) == 127 for c in raw):
        raise ValueError('The address is too long or contains control characters.')
    if raw == 'about:blank':
        return raw
    if re.match(r'^https?://', raw, re.I):
        parsed = urlsplit(raw)
        if not parsed.hostname or re.search(r'\s|[\\\\]', parsed.hostname) or parsed.username or parsed.password:
            raise ValueError('Enter a valid website address without login details.')
        try:
            parsed.port
        except ValueError as error:
            raise ValueError('The port number is invalid.') from error
        return quote(raw, safe=':/?#[]@!$&\'()*+,;=%_-~')
    # A hostname followed by a port is an address, not a URL scheme.
    host_like = bool(re.match(r'^(localhost|[\w-]+(?:\.[\w-]+)+|\[[0-9a-fA-F:]+\])(?::\d+)?(?:[/?#].*)?$', raw)) and not re.search(r'\s', raw)
    if host_like:
        host = urlsplit('//'+raw).hostname or ''
        local = host.lower() in {'localhost', 'localhost.localdomain'}
        try:
            local = local or ipaddress.ip_address(host).is_private
        except ValueError:
            local = local or host.endswith('.local')
        return normalize_target(('http://' if local else 'https://')+raw)
    if re.match(r'^[a-zA-Z][a-zA-Z0-9+.-]*:', raw):
        raise ValueError('Use an http:// or https:// website address.')
    return 'https://duckduckgo.com/?q='+quote_plus(raw)


def read_web_config(root):
    text = (Path(root)/'assets/bothy-webbrowser/config.js').read_text(encoding='utf-8')
    match = re.search(r'Object\.freeze\((\{.*?\})\)', text, re.S)
    if not match:
        raise ValueError('Browser configuration is missing. Reinstall the browser update.')
    config = json.loads(match.group(1))
    if not isinstance(config.get('token'), str) or not config['token']:
        raise ValueError('Browser launch token is missing.')
    return config


def desktop_environment(home, uid, proc_root=Path('/proc'), runtime_base=Path('/run/user'), x_base=Path('/tmp/.X11-unix')):
    home = Path(home)
    runtime = Path(runtime_base)/str(uid)
    env = os.environ.copy()
    username = env.get('USER') or home.name
    env.update(HOME=str(home), USER=username, LOGNAME=username, XDG_RUNTIME_DIR=str(runtime))
    names = {'DISPLAY','WAYLAND_DISPLAY','XAUTHORITY','DBUS_SESSION_BUS_ADDRESS','XDG_SESSION_TYPE'}
    # Read only display-related values from this user's graphical processes.
    if Path(proc_root).exists():
        for process in sorted(Path(proc_root).glob('[0-9]*')):
            try:
                if process.stat().st_uid != uid:
                    continue
                comm = (process/'comm').read_text().strip()
                if comm not in {'chromium','chromium-browse','labwc','wayfire','Xwayland','gnome-shell','kwin_wayland'}:
                    continue
                values = dict(s.decode(errors='replace').split('=',1) for s in (process/'environ').read_bytes().split(b'\0') if b'=' in s)
                env.update({k:values[k] for k in names if k in values})
                if env.get('WAYLAND_DISPLAY'):
                    break
            except (OSError, ValueError):
                continue
    wayland = env.get('WAYLAND_DISPLAY','')
    if not re.fullmatch(r'wayland-[\w-]+',wayland) or not (runtime/wayland).is_socket():
        wayland = next((p.name for p in sorted(runtime.glob('wayland-*')) if p.is_socket()), '')
    if wayland:
        env.update(WAYLAND_DISPLAY=wayland, XDG_SESSION_TYPE='wayland', QT_QPA_PLATFORM='wayland')
        ready = True
    else:
        env.pop('WAYLAND_DISPLAY',None)
        display = env.get('DISPLAY',':0')
        if not re.fullmatch(r':\d+(?:\.\d+)?',display):
            display = ':0'
        env.update(DISPLAY=display, QT_QPA_PLATFORM='xcb')
        if not env.get('XAUTHORITY') and (home/'.Xauthority').exists():
            env['XAUTHORITY'] = str(home/'.Xauthority')
        ready = (Path(x_base)/('X'+display[1:].split('.')[0])).is_socket()
    if (runtime/'bus').exists():
        env.setdefault('DBUS_SESSION_BUS_ADDRESS','unix:path='+str(runtime/'bus'))
    env.setdefault('QTWEBENGINE_CHROMIUM_FLAGS','--disable-dev-shm-usage')
    env['BOTHY_KIOSK_SCALE']=str(kiosk_scale(uid,proc_root))
    return env, ready
