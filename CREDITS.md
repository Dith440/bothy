# Credits and licences

The Bothy code is licensed under GPL-3.0 (see [LICENSE](LICENSE)). The parts below come from elsewhere or carry their own licence.

## Bundled third-party code and assets

| Part | Where | Licence |
|---|---|---|
| @noble/ciphers 1.3.0 and @noble/hashes 1.8.0 (AES-GCM, scrypt, SHA-2, SHA-1, MD5), bundled | `web/tools/assets/vendor/bothy-crypto-v1.js` | MIT (Paul Miller; notices in the file, [encryption.md](docs/encryption.md)) |
| QR code generator: Bothy's own code, structured after Project Nayuki's QR Code generator library | `web/tools/assets/bothy-qr-v1.js` | Bothy's licence; the reference design is MIT (Project Nayuki) |
| jsQR 1.4.0 (reads QR codes from a photo or the camera), unchanged from npm (`sha512-dxLob7q65Xg2DvstYkRpkYtmKm2sPJ9oFhrhmudT1dZvNFFTlroai3AWSpLey/w5vMcLBXRgOJsbXpdN9HzU/A==`) | `web/tools/assets/vendor/jsqr-1.4.0.js` | Apache-2.0 (Cosmo Wolfe and Jefff Nelson; [LICENSE-jsQR.txt](web/tools/assets/vendor/LICENSE-jsQR.txt)) |
| MapLibre GL JS 5.24.0 | `web/maps/assets/vendor/maplibre-gl.js`, `.css` | BSD-3-Clause |
| PMTiles JS | `web/maps/assets/vendor/pmtiles.js` | BSD-3-Clause |
| Protomaps basemaps (style code) | `web/maps/assets/vendor/basemaps.js` | BSD-3-Clause |
| Protomaps map sprites, derived from Mapzen's tangrams/icons | `web/maps/assets/vendor/basemaps-assets/sprites/` | MIT (`LICENSE-tangrams-icons.txt` alongside) |
| Noto Sans map glyphs | `web/maps/assets/vendor/basemaps-assets/fonts/` | SIL OFL 1.1 (`OFL.txt` alongside) |
| python-qrcode | `services/transfer/vendor/qrcode/` | BSD-3-Clause (`THIRD_PARTY_QRCODE_LICENSE.txt`) |
| Figtree (Cabin's typeface) | `web/assets/fonts/Figtree.ttf` | SIL OFL 1.1 (`LICENSE-Figtree.txt`) |
| Roboto | `web/assets/fonts/`, `design/` | Apache-2.0 (`LICENSE-Roboto.txt`) |
| DejaVu Sans Mono | `web/assets/fonts/`, `design/` | Bitstream Vera / DejaVu licence (`LICENSE-DejaVu.txt`) |
| Chakra Petch (Rugged's headings) | `web/assets/fonts/ChakraPetch-*.ttf` | SIL OFL 1.1 (`LICENSE-ChakraPetch.txt`) |
| Barlow Condensed (Ranger's headings) | `web/assets/fonts/BarlowCondensed-*.ttf` | SIL OFL 1.1 (`LICENSE-BarlowCondensed.txt`) |
| JetBrains Mono (Rugged's codes and figures, and all of Signal) | `web/assets/fonts/JetBrainsMono.ttf` | SIL OFL 1.1 (`LICENSE-JetBrainsMono.txt`) |
| Fraunces (Hearth's headings) | `web/assets/fonts/Fraunces.ttf` | SIL OFL 1.1 (`LICENSE-Fraunces.txt`) |
| Nunito (Hearth's text) | `web/assets/fonts/Nunito.ttf` | SIL OFL 1.1 (`LICENSE-Nunito.txt`) |
| Icon shapes | `design/bothy-icons.*`, built by `design/build-icons.py` | Drawn after Lucide, ISC License |
| IQS550 trackpad overlay, compiled from the Raspberry Pi kernel's `iqs550-overlay.dts` | `install/hardware/iqs550.dtbo` | GPL-2.0-or-later (source: `install/hardware/README.md`) |

## Programs the installer downloads

| Part | Used for | Licence |
|---|---|---|
| esptool 5.7.0 (Espressif), from PyPI, unchanged and run as a program of its own | Writing firmware to ESP32 radios (Mesh) | GPL-2.0-or-later |

Meshtastic's firmware (GPL-3.0) isn't part of Bothy. It is downloaded from Meshtastic when you update a radio.

The Radio app uses the [RTL-SDR Blog driver](https://github.com/rtlsdrblog/rtl-sdr-blog) (GPL-2.0), [rtl_433](https://github.com/merbanan/rtl_433) (GPL-2.0) and [multimon-ng](https://github.com/EliasOenal/multimon-ng) (GPL-2.0). They aren't part of Bothy either: `bothy-sdr-setup` downloads them.

## Programs on the USB stick

The [USB stick image](docs/usb-stick.md) brings these for the browser version, unchanged except that their tests and
some tools are left out. Their exact files and sources are in `tools/portable/programs.py`, and on the stick in
`Bothy/PROGRAMS.txt`.

| Part | Used for | Licence |
|---|---|---|
| Python 3.14.11, for Windows from python.org, for Linux from [python-build-standalone](https://github.com/astral-sh/python-build-standalone) (without its tests and tools) | Running Bothy | Python Software Foundation License; its libraries have their own |
| [kiwix-tools](https://github.com/kiwix/kiwix-tools) 4.0.0 (kiwix-serve) | Library | GPL-3.0-or-later |
| cryptography 51.0.1 | Vault | Apache-2.0 or BSD-3-Clause |
| cffi 2.1.1 | Vault | MIT-0 |
| CTranslate2 4.8.1 | Translate | MIT |
| SentencePiece 0.2.2 | Translate | Apache-2.0 |
| NumPy 2.5.1 | Translate | BSD-3-Clause, 0BSD, MIT, Zlib and CC0-1.0 |
| PyYAML 6.0.3, sacremoses 0.1.1 | Translate | MIT |
| regex 2026.7.10 | Translate | Apache-2.0 and CNRI-Python |
| joblib 1.6.0, cloudpickle 3.1.3, click 8.5.1 | Translate | BSD-3-Clause |
| tqdm 4.68.4 | Translate | MPL-2.0 and MIT |

The system on the stick is Debian 13 with its own packages, including firmware for Wi-Fi, graphics and sound that isn't
free software. Each package's licence is in `/usr/share/doc` on the stick.

## Pictures

Licensed under CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).

| Pictures | Where | Origin |
|---|---|---|
| Medical body map outline, front and back | `web/medical/assets/medical-v20.js` | Traced from a picture made with ChatGPT |

## Medical content

The packs in `content/packs/` are copied onto the device by the installer. Neither has been reviewed by a medical professional.

| Pack | Where | Licence | Origin |
|---|---|---|---|
| Emergency protocols (98) | `content/packs/saa-bpr-2025/` | Not freely licensed | Edited summaries of the SAA and BPR 2025 (Standardarbeitsanweisungen und Behandlungspfade) by the 6-Länder-Arbeitsgruppe der Ärztlichen Leiter Rettungsdienst. |
| Medication library | `content/packs/bothy-medications/` | CC BY-NC-SA 3.0 IGO | Adapted from the WHO Model List of Essential Medicines and the WHO Model Formulary, with doses from Nepal's Standard Treatment Protocols and further notes from NHS and DailyMed. Non-commercial: it may not be sold or used commercially. |

## Not included

Your ZIM files, maps, media, ROMs, BIOS files, PDFs and models aren't part of this repo, and neither are the Knowledge guides or the guideline documents the protocols cite. They're added on each deck.
