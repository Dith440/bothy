#!/usr/bin/env python3
"""Looks through a finished image (its system mounted at ROOT) for anything every copy would share but mustn't.

    check-image.py ROOT

build-image.sh runs it before it packs the image; exit status 1 stops the build.
"""
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../install"))
from bothy_first_start import DEVICE_FILES  # noqa: E402

root = sys.argv[1]
problems = []


def path(p):
    return os.path.join(root, p.lstrip("/"))


def must_be_missing(p, why):
    if os.path.lexists(path(p)):
        problems.append(f"{p} is there: {why}")


for name in DEVICE_FILES:
    if os.path.isdir(path(name)):
        if os.listdir(path(name)):
            problems.append(f"{name} isn't empty: {', '.join(sorted(os.listdir(path(name))))}")
    else:
        must_be_missing(name, "each device makes its own")

# Any private key, wherever a package may have put one.
private = re.compile(rb"-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----")
for top in ("/etc", "/var/lib", "/home", "/root"):
    for folder, _, files in os.walk(path(top)):
        for name in files:
            p = os.path.join(folder, name)
            try:
                if os.path.islink(p) or not os.path.isfile(p) or os.path.getsize(p) > 1_000_000:
                    continue
                if private.search(open(p, "rb").read()):
                    problems.append(f"a private key: {p[len(root.rstrip('/')):]}")
            except OSError as exc:
                problems.append(f"can't read {p}: {exc}")

if os.path.getsize(path("/etc/machine-id")):
    problems.append("/etc/machine-id isn't empty")
for line in open(path("/etc/shadow")):
    name, secret = line.split(":")[:2]
    if secret not in ("*", "!", "!!", "!*"):
        problems.append(f"the user {name} has a password")
if not os.path.exists(path("/var/lib/bothy/first-start")):
    problems.append("the first start isn't waiting (/var/lib/bothy/first-start)")
if not os.path.lexists(path("/etc/systemd/system/basic.target.wants/bothy-first-start.service")):
    problems.append("bothy-first-start.service isn't enabled")
if not os.path.lexists(path("/etc/systemd/system/basic.target.wants/bothy-install-to-disk.service")):
    problems.append("bothy-install-to-disk.service isn't enabled: the start menu couldn't install Bothy on a PC")
if any(files for _, _, files in os.walk(path("/etc/NetworkManager/system-connections"))):
    problems.append("a saved network (/etc/NetworkManager/system-connections)")

for problem in problems:
    print("  PROBLEM", problem)
print("  no keys, passwords or saved networks in the image" if not problems else f"  {len(problems)} problems")
sys.exit(1 if problems else 0)
