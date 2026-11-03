# Bothy

*Named after the bothies of Scotland and northern England: free mountain shelters with the essentials, open to anyone and kept up by volunteers.*

An offline field computer for the Raspberry Pi 5 and Pi 4 (64-bit). It runs a touch-friendly web UI in a kiosk. The apps are offline Wikipedia and other ZIM libraries, maps, media, games, a Meshtastic mesh messenger, a password vault, translation, Ask AI, file transfer and system tools.

> **Status: pre-release.** This repo was just extracted from a working deck. It isn't installable yet: the installer, empty-content states and hardware modules come next. See *Roadmap*.

## Bring your own content

None of the content ships with the software. You add it yourself:

| App | What you add |
|---|---|
| Knowledge, Medical, Wikipedia | ZIM files from the Kiwix catalogue, your own guides or guideline PDFs |
| Maps | `.pmtiles` map files |
| Media | Movies, series, music, photos |
| Games | Your own ROMs and BIOS files |
| Library | PDFs |
| Ask AI, Translate | Models, downloaded when you turn the app on |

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
tools/release/  repo checks (check-settings.py)
install/        files.tsv: where each repo file is installed (path, mode, owner), and where it
                lived on the original deck;
                render.py: fills the settings into unit files, configs and the nginx site
```

## Settings

Everything specific to one deck lives in `/etc/bothy/bothy.conf`, as plain `KEY=value` lines:

| Setting | Default | Meaning |
|---|---|---|
| `BOTHY_CONTENT` | `/data` | Folder holding ZIMs, maps, media, games, PDFs and backups |
| `BOTHY_USER` | `user` | Desktop user the kiosk session runs as |
| `BOTHY_HOME` | that user's home | Only needed if the home folder is somewhere unusual |

Python code reads them through `bothy_conf` and shell scripts through `bothy-conf.sh`, in this order: environment, then the file, then the defaults. Unit files, default configs and the nginx site hold `@BOTHY_…@` placeholders that `install/render.py` fills in at install time.

## Roadmap

1. **Extract into a repo** (in progress): allow-listed copy, secret scan, fixed paths turned into settings, one service user, unit templates.
2. **Installer and test system:** `install.sh`, the `bothy` command, a microSD test system and GitHub checks.
3. **Content:** empty states, services that start without content, download helpers.
4. **Knowledge editor:** guides as files, packs you can import and export, and a community guide repository.
5. **Hardware modules:** other Meshtastic radios, batteries, input devices and screens.
6. **Public release 0.1.0.**

## Licence

The code is licensed under GPL-3.0; see [LICENSE](LICENSE). Pictures and guide content are licensed under CC BY-SA 4.0, and third-party parts keep their own licences. See [CREDITS.md](CREDITS.md).
