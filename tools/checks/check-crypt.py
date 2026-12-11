#!/usr/bin/env python3
"""Checks the Bothy encryption format (Tools > Data & Security, bothy crypt, docs/encryption.md).

- Files the Tools page made in a browser (fixtures/) open with bothy_crypt: both sides speak the same format.
- Round trips across the piece boundaries, and that a wrong passphrase, a changed byte, a cut or an extra piece
  are all refused.

    python3 tools/checks/check-crypt.py
"""
import io
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "bothy"))
import bothy_crypt as bc  # noqa: E402

PASS = "correct horse battery staple"
failures = 0


def check(name, ok):
    global failures
    print(("PASS " if ok else "FAIL ") + name)
    failures += 0 if ok else 1


def encrypt(data, passphrase=PASS):
    out = io.BytesIO()
    bc.encrypt_stream(io.BytesIO(data), out, passphrase, len(data))
    return out.getvalue()


def decrypt(blob, passphrase=PASS):
    out = io.BytesIO()
    bc.decrypt_stream(io.BytesIO(blob), out, passphrase, len(blob))
    return out.getvalue()


def refused(blob, passphrase=PASS):
    try:
        decrypt(blob, passphrase)
    except bc.CryptError:
        return True
    return False


fixtures = os.path.join(HERE, "fixtures")
with open(os.path.join(fixtures, "crypt-browser-message.txt"), encoding="utf-8") as fh:
    check("a message encrypted in the browser opens", bc.decrypt_text(fh.read(), PASS) == "Meet at the bothy at 18:00. ✓")
with open(os.path.join(fixtures, "crypt-browser-file.bothyenc"), "rb") as fh:
    browser_file = fh.read()
check("a file encrypted in the browser opens", decrypt(browser_file) == b"Bothy")
check("the browser file refuses a wrong passphrase", refused(browser_file, "wrong"))

piece = bc.PIECE
for size in (0, 1, piece - 1, piece, piece + 1, 2 * piece):
    data = os.urandom(size)
    blob = encrypt(data)
    pieces = max(1, -(-size // piece))
    check(f"{size} bytes: {pieces} piece(s), round trip", len(blob) == bc.HEADER + size + pieces * bc.TAG and decrypt(blob) == data)

blob = encrypt(os.urandom(2 * piece + 10))
segment = piece + bc.TAG
check("a wrong passphrase is refused", refused(blob, "Correct horse battery staple"))
changed = bytearray(blob)
changed[bc.HEADER + 5] ^= 1
check("a changed byte is refused", refused(bytes(changed)))
changed = bytearray(blob)
changed[12] ^= 1  # scrypt p in the header (authenticated)
check("a changed header is refused", refused(bytes(changed)))
check("a file cut after a whole piece is refused", refused(blob[:bc.HEADER + segment]))
check("a file cut inside a piece is refused", refused(blob[:-7]))
check("an extra piece is refused", refused(blob + blob[bc.HEADER:bc.HEADER + segment]))
check("swapped pieces are refused", refused(blob[:bc.HEADER] + blob[bc.HEADER + segment:bc.HEADER + 2 * segment] + blob[bc.HEADER:bc.HEADER + segment] + blob[bc.HEADER + 2 * segment:]))
check("a message round trip keeps Unicode", bc.decrypt_text(bc.encrypt_text("Grüße ✓ 🏔", PASS), PASS) == "Grüße ✓ 🏔")
check("the passphrase is NFC-normalised", decrypt(encrypt(b"x", "Grüße"), "Grüße") == b"x")

# BOTHY_MESH_SEND_V1: Mesh gets the Base64 alone on one line; about 100 characters of message fit in 220.
one_line = "".join(bc.encrypt_text("x" * 100, PASS).split("\n")[1:-1])
check("the one-line Mesh form opens, starts with BOTHYENC and fits a Mesh text",
      bc.decrypt_text(one_line, PASS) == "x" * 100 and one_line.startswith("Qk9USFlFTkM") and len(one_line) <= 220)

print(f"{failures} failure(s)")
sys.exit(1 if failures else 0)
