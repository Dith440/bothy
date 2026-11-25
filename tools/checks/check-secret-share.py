#!/usr/bin/env python3
"""Checks the secret-sharing parts of Tools > Data & Security against docs/encryption.md.

An independent implementation of the documented format (Python, GF(2^8) by shift-and-add instead of the page's log
tables) restores parts that the Tools page made in a browser (fixtures/secret-share-parts.txt): every 3 of the 5
parts give the secret back, a changed part is noticed, and the typo check works.

    python3 tools/checks/check-secret-share.py
"""
import base64
import hashlib
import itertools
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SECRET = "Bothy vault: correct horse battery staple ✓"
failures = 0


def check(name, ok):
    global failures
    print(("PASS " if ok else "FAIL ") + name)
    failures += 0 if ok else 1


def gmul(a, b):
    """Multiplication in GF(2^8) with the AES polynomial x^8 + x^4 + x^3 + x + 1."""
    product = 0
    while b:
        if b & 1:
            product ^= a
        a <<= 1
        if a & 0x100:
            a ^= 0x11B
        b >>= 1
    return product


def ginv(a):
    result, power = 1, a
    for bit in range(8):  # a^254 = a^-1
        if 254 >> bit & 1:
            result = gmul(result, power)
        power = gmul(power, power)
    return result


def b32(data):
    return base64.b32encode(data).decode().rstrip("=")


def unb32(text):
    return base64.b32decode(text + "=" * (-len(text) % 8))


def check_code(body):
    return b32(hashlib.sha256(body.encode()).digest()[:3])[:4]


def parse(line):
    fields = "".join(line.split()).upper().split("-")
    if len(fields) != 7 or fields[0] != "BOTHY" or fields[1] != "S1":
        raise ValueError("format")
    if check_code("-".join(fields[:6])) != fields[6]:
        raise ValueError("check")
    return {"needed": int(fields[2]), "x": int(fields[3]), "id": fields[4], "y": unb32(fields[5])}


def restore(parts):
    out = bytearray()
    for i in range(len(parts[0]["y"])):
        value = 0
        for a in parts:
            term = a["y"][i]
            for b in parts:
                if b is not a:
                    term = gmul(term, gmul(b["x"], ginv(b["x"] ^ a["x"])))
            value ^= term
        out.append(value)
    secret, tag = bytes(out[:-4]), bytes(out[-4:])
    if hashlib.sha256(secret).digest()[:4] != tag:
        raise ValueError("integrity")
    return secret.decode("utf-8")


check("GF(2^8) multiplication (FIPS 197, 4.2: 57 x 83 = c1)", gmul(0x57, 0x83) == 0xC1)
check("GF(2^8) inverse", all(gmul(a, ginv(a)) == 1 for a in range(1, 256)))

with open(os.path.join(HERE, "fixtures", "secret-share-parts.txt"), encoding="utf-8") as fh:
    lines = [line.strip() for line in fh if line.strip()]
parts = [parse(line) for line in lines]
check("five parts made in the browser parse, with valid checks", len(parts) == 5 and len({p["id"] for p in parts}) == 1)
check("every 3 of the 5 parts restore the secret",
      all(restore(list(group)) == SECRET for group in itertools.combinations(parts, 3)))
check("the parts in any order restore it", restore([parts[4], parts[0], parts[2]]) == SECRET)

changed = dict(parts[2], y=bytes([parts[2]["y"][0] ^ 1]) + parts[2]["y"][1:])
try:
    restore([parts[0], parts[1], changed])
    check("a changed part is noticed", False)
except ValueError:
    check("a changed part is noticed", True)

typo = lines[1][:20] + ("A" if lines[1][20] != "A" else "B") + lines[1][21:]
try:
    parse(typo)
    check("a typo in a part is caught by its check", False)
except ValueError as error:
    check("a typo in a part is caught by its check", str(error) == "check")
check("spaces and lower case are accepted", parse(" ".join(lines[0][i:i + 4] for i in range(0, len(lines[0]), 4)).lower())["x"] == 1)

print(f"{failures} failure(s)")
sys.exit(1 if failures else 0)
