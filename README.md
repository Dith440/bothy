# Bothy

*Named after the bothies of Scotland and northern England: free mountain shelters with the essentials, open to anyone and kept up by volunteers.*

An offline field computer for the Raspberry Pi 5 and Pi 4 (64-bit). It runs a touch-friendly web UI in a kiosk. The apps are offline Wikipedia and other ZIM libraries, maps, media, games, a Meshtastic mesh messenger, a password vault, translation, Ask AI, file transfer and system tools.

> **Status: pre-release.** The installer works but hasn't been run on a real device yet; that happens next, on a spare microSD card. Empty-content states and hardware modules come after that. See *Roadmap*.

## Bring your own content

None of the content ships with the software. You add it yourself:

| App | What you add |
|---|---|
| Knowledge, Medical | Guides and protocols. Knowledge starts with empty shelves: write guides right on its pages (the pencil), get guides others shared with **Get guides**, and share yours with **Share**. Stored as plain files in `knowledge/packs`; see [docs/knowledge-packs.md](docs/knowledge-packs.md) |
| Library (Wikipedia and more) | ZIM files from the Kiwix catalogue |
| Maps | `.pmtiles` map files |
| Media | Movies, series, music, photos |
| Games | Your own ROMs and BIOS files |
| Library | PDFs |
| Ask AI, Translate | Models, downloaded when you turn the app on |

For free official content, `bothy content` downloads it on the device. Downloads resume after an interruption, are checked against the publisher's checksum, and stop early when the disk is too full.

| Command | Does |
|---|---|
| `bothy content status` | Shows what's there: ZIM files, map, Ask AI models, Translate languages, free space |
| `bothy content zim search wikipedia` | Searches the official Kiwix catalogue |
| `sudo bothy content zim add NAME --flavour mini` | Downloads a ZIM file and adds it to the Library |
| `sudo bothy content refresh` | Updates the Library after you copied ZIM files yourself |
| `sudo bothy content map germany` | Cuts a country from the Protomaps world map (`--list` for names, `--bbox` for any area) |
| `sudo bothy content ai` | Installs Ollama and a small model for Ask AI (about 2 GB) |
| `sudo bothy content translate core` | Adds German, Spanish and French to Translate |
| `bothy content knowledge list` | Lists guide and protocol packs in the [community collection](https://github.com/Dith440/bothy-knowledge) |
| `sudo bothy content knowledge add ID` | Installs a pack from it (`update` installs newer versions) |

## Installing

On Raspberry Pi OS (Debian 13, 64-bit), from a clone of this repo or an unpacked release:

```sh
sudo ./install.sh
```

The terminal installer shows the Bothy logo in ASCII, setup progress, and a completion summary. Use `--plain` for compact text or set `NO_COLOR=1` to disable color. Redirected output uses compact text automatically.

The installer first asks you to choose the **Settings PIN**: 4–16 digits, typed twice and not shown. It unlocks Settings and the Knowledge editor from other devices; the Bothy screen itself needs none. Press Enter to have one generated instead; it's printed once at the end. Then it adds the packages it needs, creates the settings file and this device's other secrets (tokens and keys), places the files, enables the services and turns on desktop autologin for the kiosk. Running it again is safe: settings, secrets, the PIN and content are kept; change the PIN in Settings.

Options: `--user NAME` (desktop user, default: the one who ran sudo), `--content DIR` (default `/data`), `--no-packages`, `--no-kiosk`, and for unattended installs `--pin-file FILE` (the PIN on the file's first line; delete the file afterwards) or `--generate-pin`. There's deliberately no option to put the PIN itself on the command line, where shell history and other users could see it.

Each release lives in `/opt/bothy/releases/<version>`, and `/opt/bothy/current` points at the active one. Program files, units and web files are links into `current`; settings files under `/etc` are copied once and never overwritten.

Afterwards, the `bothy` command checks and manages the install:

| Command | Does |
|---|---|
| `bothy menu` | Opens the interactive menu for service status, restarts, logs, diagnostics, hardware, and content status |
| `bothy doctor` | Checks files, settings, secrets, services, content and hardware, and says what's wrong |
| `bothy status` | Shows every Bothy service and timer |
| `bothy version` | Shows the installed release |
| `sudo bothy rollback` | Switches back to the previous release |
| `bothy buttons` | GPIO buttons (`BOTHY_BUTTONS`); `sudo bothy buttons apply` writes them into the boot configuration |
| `bothy content …` | Adds content (see *Bring your own content*) |

Open `bothy menu` as your normal user. Restarting a service asks for confirmation and uses your usual `sudo` permissions.

## Layout

```
web/            UI pages, design layer, icons, fonts
services/<name> one folder per service: code, systemd units (systemd/), default settings (config/)
kiosk/          kiosk launcher and labwc session files
nginx/          web server site
design/         design-system sources and build scripts
services/common shared settings helpers (Python and shell) and the default bothy.conf
tools/checks/   render-check and motion-check (headless browser checks)
tools/deck/     release, validation and audit tools
tools/release/  repo checks: check-settings.py, check-install.py (test install into a throwaway folder)
install.sh      the installer (runs install/bothy-install.py)
tools/bothy/    the bothy command, with bothy_content.py for downloads
tools/sim/      a simulated Pi in Docker, to try the installer and web UI on a PC;
                check-editor.py tests the Knowledge editor there
.github/        automatic checks on every push: syntax, settings, templates, test install, secret scan
install/        files.tsv: where each repo file is installed (path, mode, owner), and where it
                lived on the original deck;
                render.py: fills the settings into unit files, configs and the nginx site;
                packages.txt, units.txt, requirements-*.txt: what the installer adds and enables
```

## Settings

Everything specific to one deck lives in `/etc/bothy/bothy.conf`, as plain `KEY=value` lines:

| Setting | Default | Meaning |
|---|---|---|
| `BOTHY_CONTENT` | `/data` | Folder holding ZIMs, maps, media, games, PDFs and backups |
| `BOTHY_USER` | `user` | Desktop user the kiosk session runs as |
| `BOTHY_HOME` | that user's home | Only needed if the home folder is somewhere unusual |
| `BOTHY_KNOWLEDGE_CATALOGUE` | the community collection | Where to find guide packs to install (a `catalogue.json` address) |

Python code reads them through `bothy_conf` and shell scripts through `bothy-conf.sh`, in this order: environment, then the file, then the defaults. Unit files, default configs and the nginx site hold `@BOTHY_…@` placeholders that `install/render.py` fills in at install time.

### Accounts

The installer adds system accounts for the services, so a fault in one can't reach the rest:

| Account | Runs |
|---|---|
| `bothy` | Library (Kiwix and its downloads), Maps, Ask AI and the mesh radio bridge: the services that read outside data. They can't open the desktop user's home folder. |
| `bothy-settings` | The Settings page and the gateway in front of the other services. |
| `bothy-vault` | The Vault. |
| the desktop user | Its own session's services (Terminal, trackpad, web browser, sound) and the ones that work on its files and USB drives (File exchange, Games, the knowledge editor and media downloads). |

`kiwix/` and `maps/pmtiles/` in the content folder are shared: their group is `bothy` (setgid, group-writable) and the desktop user is in that group, so you can add or delete files there and so can the Library and Maps downloads. `bothy doctor` warns when a file there can't be read by `bothy`. Group membership takes effect at the next login.

## Roadmap

1. **Extract into a repo** (done): allow-listed copy, secret scan, fixed paths turned into settings, unit templates, Bothy names.
2. **Installer and test system** (in progress): `install.sh`, the `bothy` command and the GitHub checks are in place; the separate `bothy` service user is in place; next are a Pi 4 test and a parity report against the original deck.
3. **Content:** empty states, services that start without content, download helpers.
4. **Knowledge editor:** guides as files, a built-in editor, pack files with a licence check, and the community collection (done; the collection goes public with the release).
5. **Hardware modules:** other Meshtastic radios, batteries, input devices and screens.
6. **Public release 0.1.0.**

## Licence

The code is licensed under GPL-3.0; see [LICENSE](LICENSE). Pictures and guide content are licensed under CC BY-SA 4.0, and third-party parts keep their own licences. See [CREDITS.md](CREDITS.md).
