# Encryption in Tools (Data & Security)

Tools → **Data & Security** has *Encrypt a message* and *Encrypt a file*. Both lock data with a passphrase, in the
browser, without sending anything anywhere. `bothy crypt` on the command line reads and writes the same format, so a
file or message encrypted on one Bothy opens on another, on a PC with the Bothy repository, or with the short
description below.

```bash
bothy crypt encrypt photo.jpg            # makes photo.jpg.bothyenc (asks for the passphrase twice)
bothy crypt decrypt photo.jpg.bothyenc   # gives photo.jpg back
echo "Meet at 18:00" | bothy crypt encrypt-text
bothy crypt decrypt-text < message.txt
```

## What it protects, and what not

- Without the passphrase, the content can't be read, and any change to it is noticed.
- It is only as strong as the passphrase. Use one from *Passwords & passphrases*: a random password of 16 or more
  characters, or 8 or more words.
- It doesn't hide that the data exists, how large it is, the file name of a `.bothyenc` file, or who sent it.
- Someone who controls the device or the browser while you type the passphrase can read it.

## The format (version 1)

All numbers are big-endian.

| Bytes | Content |
|---|---|
| 0–7 | `BOTHYENC` |
| 8 | version: 1 |
| 9 | key derivation: 1 = scrypt |
| 10 | log2 of scrypt's N (16 when encrypting; 10–20 accepted) |
| 11 | scrypt r (8) |
| 12 | scrypt p (1) |
| 13–28 | salt, 16 random bytes |
| 29–35 | nonce prefix, 7 random bytes |
| 36–39 | piece size, uint32 (1 048 576) |
| 40– | the pieces |

- **Key**: scrypt(passphrase as UTF-8 in Unicode NFC, salt, N, r, p, 32 bytes).
- **Pieces**: the plaintext is cut into pieces of the piece size; the last one may be shorter, and an empty
  plaintext is one empty piece. Each piece is encrypted with AES-256-GCM: nonce = prefix (7 bytes) | piece number
  (uint32) | 1 for the last piece, else 0; associated data = the 40-byte header; the 16-byte tag follows each piece.
  So a piece that is changed, moved, missing or added makes the file fail to open, and so does a changed header.
- **Messages** are the same bytes as Base64, in lines of 64 characters, between `-----BEGIN BOTHY MESSAGE-----` and
  `-----END BOTHY MESSAGE-----`. For Mesh, "Send over Mesh" sends the Base64 alone on one line (it starts with
  `Qk9USFlFTkM`, "BOTHYENC"): a Mesh text holds 220 characters, which leaves room for about 100 characters of
  message. Tools and `bothy crypt` open both forms.

`tools/checks/check-crypt.py` (run in CI) opens files the Tools page made in a browser and checks the rules above.

## Secret sharing parts

*Secret sharing* (same category) splits a secret into parts with Shamir's scheme. A part is one line of text, also
shown as a QR code:

```
BOTHY-S1-<needed>-<part number>-<set id>-<data>-<check>
```

- **needed**: how many parts restore the secret; **part number**: 1 to 255; **set id**: 4 hex digits, the same for
  all parts of one split.
- **data**: Base32 (RFC 4648, no padding; spaces are ignored) of one byte per byte of *secret | first 4 bytes of
  SHA-256(secret)*. Each byte is the value at x = part number of a random polynomial over GF(2⁸) (the AES polynomial
  x⁸ + x⁴ + x³ + x + 1) whose constant term is the original byte and whose degree is *needed* − 1.
- **check**: the first 20 bits of SHA-256 of everything before `-<check>`, as 4 Base32 characters, to catch typos.

To restore, Lagrange interpolation at x = 0 over *needed* parts gives the bytes back; the last 4 must equal the start
of the SHA-256 of the rest, which shows that the parts belong together and weren't changed.

## The library

The browser's own Web Crypto works only on secure origins (`https://` or the Bothy's own screen), not on a phone
opening `http://192.168.x.x`. So the Tools page uses `web/tools/assets/vendor/bothy-crypto-v1.js`, a bundle of two
small audited libraries by Paul Miller, both MIT-licensed:

| Package | Version | npm integrity |
|---|---|---|
| `@noble/ciphers` | 1.3.0 | `sha512-cNLgeqCqV8WxfcTIOeL4OAtSmL8JjcN6m09XIgro1Wi7cF4t/THaWEa7eL5CMoMBdjoHOTh/vwTO/o2TRXIyzg==` |
| `@noble/hashes` | 1.8.0 | `sha512-tmwl4hJkCfNHwFB3nBa8z1Uy3ypZpxqxfTQOcHX+xRByyYgunVbZ9MzUUfb0RxaHIMnbHagwAxuTL+tnNM+1/Q==` |

It exposes `BothyCrypto.gcm`, `scrypt`, `scryptAsync`, `sha256`, `sha384`, `sha512`, `sha1`, `md5` and `randomBytes`.
To rebuild it (Node 22):

```bash
npm install @noble/ciphers@1.3.0 @noble/hashes@1.8.0 esbuild@0.24.2
cat > entry.js <<'EOF'
export { gcm } from '@noble/ciphers/aes';
export { scrypt, scryptAsync } from '@noble/hashes/scrypt';
export { sha256, sha512, sha384 } from '@noble/hashes/sha2';
export { sha1, md5 } from '@noble/hashes/legacy';
export { randomBytes } from '@noble/hashes/utils';
EOF
npx esbuild entry.js --bundle --format=iife --global-name=BothyCrypto --target=es2020 --legal-comments=inline --charset=utf8 --outfile=bothy-crypto-v1.js
```

The Tools page's self-test (Tools → Data & reference → Formula self-test) checks the bundle against NIST's AES-GCM and
RFC 7914's scrypt test vectors.
