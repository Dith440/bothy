#!/usr/bin/env python3
"""Keeps the ?v= tags on the pages' scripts and styles equal to the files' contents.

Pages load their files as /assets/x.js?v=TAG. nginx lets browsers keep a tagged file for a day
(nginx/bothy-perf.conf), so a file that changed under the same tag can stay old on a deck for a day
after an update. The tag is the first 10 hex digits of the file's SHA-256.

    tools/release/stamp-assets.py          list the tags that don't match (exit 1 if there are any)
    tools/release/stamp-assets.py --write  set them

It looks at href= and src= in web/**/*.html and in services/ask/ask-web.py (which serves its own
page). Links to files that aren't in web/ are left alone.
"""
import hashlib
import pathlib
import re
import sys

REPO = pathlib.Path(__file__).resolve().parents[2]
WEB = REPO / "web"
LINK = re.compile(r'((?:href|src)=")([^"?#:]+)\?v=([^"&#]*)(")')
LIMIT = 10  # rounds: a page can link a page that links a file, and so on


def tag(path, cache):
    if path not in cache:
        cache[path] = hashlib.sha256(path.read_bytes()).hexdigest()[:10]
    return cache[path]


def pages():
    found = sorted(WEB.rglob("*.html"))
    ask = REPO / "services/ask/ask-web.py"
    if ask.is_file():
        found.append(ask)
    return found


def target(page, link):
    if link.startswith("//"):
        return None
    if link.startswith("/"):
        path = WEB / link.lstrip("/")
    elif page.is_relative_to(WEB):
        path = page.parent / link
    else:
        return None
    path = path.resolve()
    return path if path.is_relative_to(WEB) and path.is_file() else None


def stamp(write):
    wrong = []
    for _round in range(LIMIT):
        cache, changed = {}, False
        wrong = []
        for page in pages():
            text = page.read_bytes().decode("utf-8")  # bytes: line endings stay as they are

            def fix(match):
                path = target(page, match.group(2))
                if path is None:
                    return match.group(0)
                want = tag(path, cache)
                if match.group(3) == want:
                    return match.group(0)
                wrong.append((page.relative_to(REPO).as_posix(), match.group(2), match.group(3), want))
                return f"{match.group(1)}{match.group(2)}?v={want}{match.group(4)}"

            new = LINK.sub(fix, text)
            if write and new != text:
                page.write_bytes(new.encode("utf-8"))
                changed = True
        if not write or not changed:
            break
    return wrong


def main():
    write = "--write" in sys.argv[1:]
    wrong = stamp(write)
    if write:
        left = stamp(False)
        print(f"stamped; {len(left)} tags still differ" if left else "all tags match their files")
        return 1 if left else 0
    for page, link, old, new in wrong:
        print(f"{page}: {link}?v={old} should be ?v={new}")
    print(f"{len(wrong)} tags don't match their files" + (" (tools/release/stamp-assets.py --write sets them)" if wrong else ""))
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
