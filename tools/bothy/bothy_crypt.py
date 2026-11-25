"""bothy crypt: files and messages in the format of the Tools page's "Encrypt a file" and "Encrypt a message".

    bothy crypt encrypt FILE [-o OUT]     makes FILE.bothyenc (asks for the passphrase twice)
    bothy crypt decrypt FILE [-o OUT]     opens a .bothyenc file
    bothy crypt encrypt-text              reads a message on standard input, prints a BOTHY MESSAGE
    bothy crypt decrypt-text              reads a BOTHY MESSAGE on standard input, prints the message
    --passphrase-file FILE                takes the passphrase from the first line of FILE (for scripts)

The format (docs/encryption.md): a 40-byte header ("BOTHYENC", version 1, scrypt settings, salt, nonce prefix,
piece size), then AES-256-GCM of each piece of the plaintext, with the nonce prefix | piece number | end marker and
the header as associated data. Key = scrypt(passphrase as UTF-8 NFC, salt, N, r, p, 32 bytes).
"""
from __future__ import annotations

import argparse
import base64
import getpass
import hashlib
import os
import struct
import sys
import unicodedata

MAGIC = b"BOTHYENC"
VERSION, KDF_SCRYPT = 1, 1
LOG_N, R, P, PIECE = 16, 8, 1, 1 << 20
HEADER, TAG = 40, 16
ARMOR_BEGIN, ARMOR_END = "-----BEGIN BOTHY MESSAGE-----", "-----END BOTHY MESSAGE-----"


class CryptError(Exception):
    pass


def _aesgcm(key: bytes):
    try:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    except ImportError as exc:  # pragma: no cover - the installer adds python3-cryptography
        raise CryptError("bothy crypt needs python3-cryptography (sudo apt install python3-cryptography)") from exc
    return AESGCM(key)


def make_header(salt: bytes, prefix: bytes, log_n: int = LOG_N, r: int = R, p: int = P, piece: int = PIECE) -> bytes:
    return MAGIC + bytes([VERSION, KDF_SCRYPT, log_n, r, p]) + salt + prefix + struct.pack(">I", piece)


def read_header(data: bytes) -> dict:
    if len(data) < HEADER or data[:8] != MAGIC:
        raise CryptError("This isn't something encrypted with Bothy.")
    if data[8] != VERSION or data[9] != KDF_SCRYPT:
        raise CryptError("This version of the format isn't known here.")
    info = {"log_n": data[10], "r": data[11], "p": data[12], "salt": data[13:29], "prefix": data[29:36],
            "piece": struct.unpack(">I", data[36:40])[0], "header": data[:HEADER]}
    if not (10 <= info["log_n"] <= 20 and 1 <= info["r"] <= 32 and 1 <= info["p"] <= 16 and 1024 <= info["piece"] <= 1 << 24):
        raise CryptError("The header is damaged.")
    return info


def derive_key(passphrase: str, info: dict) -> bytes:
    secret = unicodedata.normalize("NFC", passphrase).encode("utf-8")
    memory = 128 * info["r"] * (2 ** info["log_n"]) * 2 + (1 << 20)
    return hashlib.scrypt(secret, salt=info["salt"], n=2 ** info["log_n"], r=info["r"], p=info["p"], maxmem=memory, dklen=32)


def nonce(prefix: bytes, index: int, last: bool) -> bytes:
    return prefix + struct.pack(">I", index) + (b"\x01" if last else b"\x00")


def fresh_info() -> dict:
    salt, prefix = os.urandom(16), os.urandom(7)
    return {"log_n": LOG_N, "r": R, "p": P, "salt": salt, "prefix": prefix, "piece": PIECE, "header": make_header(salt, prefix)}


def encrypt_stream(src, dst, passphrase: str, size: int) -> None:
    info = fresh_info()
    aead = _aesgcm(derive_key(passphrase, info))
    dst.write(info["header"])
    done, index = 0, 0
    while True:
        chunk = src.read(info["piece"])
        done += len(chunk)
        last = done >= size
        dst.write(aead.encrypt(nonce(info["prefix"], index, last), chunk, info["header"]))
        index += 1
        if last:
            break


def decrypt_stream(src, dst, passphrase: str, size: int) -> None:
    from cryptography.exceptions import InvalidTag

    info = read_header(src.read(HEADER))
    aead = _aesgcm(derive_key(passphrase, info))
    segment, rest = info["piece"] + TAG, size - HEADER
    if rest < TAG:
        raise CryptError("The passphrase is wrong, or the data is damaged.")
    count = -(-rest // segment)
    for index in range(count):
        chunk = src.read(segment)
        try:
            dst.write(aead.decrypt(nonce(info["prefix"], index, index == count - 1), chunk, info["header"]))
        except InvalidTag as exc:
            raise CryptError("The passphrase is wrong, or the data is damaged.") from exc


def encrypt_text(text: str, passphrase: str) -> str:
    import io

    data = text.encode("utf-8")
    out = io.BytesIO()
    encrypt_stream(io.BytesIO(data), out, passphrase, len(data))
    body = base64.b64encode(out.getvalue()).decode("ascii")
    return "\n".join([ARMOR_BEGIN, *[body[i:i + 64] for i in range(0, len(body), 64)], ARMOR_END])


def decrypt_text(armored: str, passphrase: str) -> str:
    import io

    body = armored
    if ARMOR_BEGIN in body and ARMOR_END in body:
        body = body.split(ARMOR_BEGIN, 1)[1].split(ARMOR_END, 1)[0]
    try:
        raw = base64.b64decode("".join(body.split()).replace("-", "+").replace("_", "/"), validate=True)
    except ValueError as exc:
        raise CryptError("This isn't something encrypted with Bothy.") from exc
    out = io.BytesIO()
    decrypt_stream(io.BytesIO(raw), out, passphrase, len(raw))
    try:
        return out.getvalue().decode("utf-8")
    except UnicodeDecodeError as exc:
        raise CryptError("The passphrase is wrong, or the data is damaged.") from exc


def _passphrase(args, twice: bool) -> str:
    if args.passphrase_file:
        with open(args.passphrase_file, encoding="utf-8") as fh:
            value = fh.readline().rstrip("\r\n")
    else:
        value = getpass.getpass("Passphrase: ")
        if twice and getpass.getpass("Repeat it: ") != value:
            raise CryptError("The two passphrases don't match.")
    if not value:
        raise CryptError("The passphrase is empty.")
    return value


def run(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="bothy crypt", description="Encrypt and decrypt in the Bothy format (Tools > Data & Security).")
    parser.add_argument("action", choices=("encrypt", "decrypt", "encrypt-text", "decrypt-text"))
    parser.add_argument("file", nargs="?")
    parser.add_argument("-o", "--output")
    parser.add_argument("--passphrase-file")
    args = parser.parse_args(argv)
    try:
        if args.action in ("encrypt-text", "decrypt-text"):
            text = sys.stdin.read()
            passphrase = _passphrase(args, args.action == "encrypt-text" and sys.stdin.isatty())
            print(encrypt_text(text, passphrase) if args.action == "encrypt-text" else decrypt_text(text, passphrase), end="")
            return 0
        if not args.file:
            raise CryptError("Name the file.")
        if args.action == "encrypt":
            out = args.output or args.file + ".bothyenc"
        else:
            out = args.output or (args.file[:-9] if args.file.endswith(".bothyenc") else args.file + ".decrypted")
        if os.path.exists(out):
            raise CryptError(f"{out} already exists; choose another name with -o.")
        passphrase = _passphrase(args, args.action == "encrypt")
        size = os.path.getsize(args.file)
        partial = out + ".partial"
        try:
            with open(args.file, "rb") as src, open(partial, "xb") as dst:
                (encrypt_stream if args.action == "encrypt" else decrypt_stream)(src, dst, passphrase, size)
            os.replace(partial, out)
        finally:
            if os.path.exists(partial):
                os.remove(partial)
        print(f"{'Encrypted' if args.action == 'encrypt' else 'Decrypted'}: {out}")
        return 0
    except (CryptError, OSError) as exc:
        print(f"bothy crypt: {exc}", file=sys.stderr)
        return 1
