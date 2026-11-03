#!/usr/bin/env python3
"""Fills the @BOTHY_*@ placeholders in unit files, configs and the nginx site.

    render.py FILE...            print each rendered file to stdout
    render.py --out DIR FILE...  write rendered copies under DIR, keeping the relative paths

Values come from services/common/bothy_conf.py (environment, then /etc/bothy/bothy.conf, then the
original deck's defaults). A placeholder without a value is an error, so nothing half-rendered gets installed.
"""
import argparse
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "services", "common"))
import bothy_conf  # noqa: E402

PLACEHOLDER = re.compile(r"@(BOTHY_[A-Z_]+)@")


def values():
    return {
        "BOTHY_CONTENT": bothy_conf.CONTENT,
        "BOTHY_USER": bothy_conf.USER,
        "BOTHY_HOME": bothy_conf.HOME,
    }


def render(text, vals):
    def fill(match):
        key = match.group(1)
        if key not in vals:
            raise KeyError(f"no value for placeholder @{key}@")
        return vals[key]
    return PLACEHOLDER.sub(fill, text)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", help="write rendered copies under this folder")
    parser.add_argument("files", nargs="+")
    args = parser.parse_args()
    vals = values()
    for path in args.files:
        with open(path, encoding="utf-8", newline="") as fh:
            text = render(fh.read(), vals)
        if not args.out:
            sys.stdout.write(text)
            continue
        target = os.path.join(args.out, os.path.relpath(path))
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, "w", encoding="utf-8", newline="") as fh:
            fh.write(text)


if __name__ == "__main__":
    main()
