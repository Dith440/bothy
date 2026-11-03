#!/usr/bin/env python3
"""Re-stamp ?v= cache versions with content hashes (first 10 hex of sha256).

Run as the last step of every release: assets are cached for a day, so a
changed file must get a new URL. Checks pages in the web root plus the Ask AI
template; writes the pages whose tags change into OUT_DIR, mirroring their
absolute paths, or lists them with --dry.

    stamp-versions.py --dry
    stamp-versions.py OUT_DIR

OUT_DIR may already hold a release payload: files there take the place of
their live versions, both as pages to stamp and as assets to hash.
"""
import hashlib, os, pathlib, re, shutil, sys
from urllib.parse import parse_qs, urlsplit

WEB = pathlib.Path('/var/www/html')
EXTRA = [pathlib.Path('/usr/local/lib/bothy-ask/ask-web.py')]
ASSET = {'.css', '.js', '.json', '.png', '.svg', '.webp', '.jpg', '.jpeg', '.ico', '.webmanifest'}
TAG = re.compile(r'<(?:link|script|img|source)\b[^>]*>', re.I)
ATTR = re.compile(r'((?:href|src)=")([^"]+)(")')


OVERLAY = None  # release payload directory, if any


def current(p):
    """The file as it will be after the release: payload copy first, live file otherwise."""
    if OVERLAY is not None:
        staged = OVERLAY / str(p).lstrip('/')
        if staged.is_file(): return staged
    return p


def h10(p):
    return hashlib.sha256(current(p).read_bytes()).hexdigest()[:10]


def stamp(text, base):
    count = 0

    def fix(m):
        nonlocal count
        url = m.group(2); parts = urlsplit(url)
        if parts.scheme or parts.netloc or not parts.path or 'v' not in parse_qs(parts.query, keep_blank_values=True):
            return m.group(0)
        target = (WEB / parts.path.lstrip('/')) if parts.path.startswith('/') else (base / parts.path)
        # Normalise ".." without following links: install.sh places web files as links into /opt/bothy/current.
        target = pathlib.Path(os.path.normpath(target))
        if not target.is_relative_to(WEB):
            return m.group(0)
        if not current(target).is_file() or target.suffix.lower() not in ASSET:
            return m.group(0)
        query = re.sub(r'(^|&)v=[^&]*', lambda q: q.group(1) + 'v=' + h10(target), parts.query, count=1)
        if query != parts.query: count += 1
        return m.group(1) + parts.path + '?' + query + ('#' + parts.fragment if parts.fragment else '') + m.group(3)

    return TAG.sub(lambda t: ATTR.sub(fix, t.group(0)), text), count


def main():
    global OVERLAY
    dry = len(sys.argv) > 1 and sys.argv[1] == '--dry'
    out = None if dry else pathlib.Path(sys.argv[1])
    OVERLAY = out
    pages = [p for p in WEB.rglob('*.html') if 'bothy-staging' not in p.parts and '.bak' not in p.name] + EXTRA
    total = 0
    for p in pages:
        text = current(p).read_text(encoding='utf-8')
        new, n = stamp(text, p.parent if p.is_relative_to(WEB) else WEB)
        if not n: continue
        total += n; print(f'{n:3}  {p}')
        if out:
            dest = out / str(p).lstrip('/'); dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(new, encoding='utf-8'); shutil.copymode(p, dest)
    print(f'{total} tags re-stamped')


if __name__ == '__main__':
    main()
