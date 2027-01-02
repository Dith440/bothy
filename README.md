<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo/bothy-dark.png">
    <img src="docs/logo/bothy-light.png" alt="Bothy" width="300">
  </picture>
</p>

<p align="center">
  <b>An offline field computer for the Raspberry Pi, a PC or a USB stick.</b><br>
  Wikipedia, maps, first aid, field guides, a mesh messenger and more, all on the device itself.
</p>

<p align="center">
  <a href="#installing"><img src="docs/readme/install.svg" alt="Install" width="94" height="42"></a>
  <a href="https://discord.gg/xkT68rwrYE"><img src="docs/readme/discord.svg" alt="Discord" width="102" height="42"></a>
  <a href="#a-community-project"><img src="docs/readme/community.svg" alt="Join the community" width="184" height="42"></a>
  <a href="https://ko-fi.com/bothy"><img src="docs/readme/support.svg" alt="Support Bothy" width="146" height="42"></a>
  <a href="docs/install.md"><img src="docs/readme/docs.svg" alt="Documentation" width="154" height="42"></a>
</p>

*Named after the bothies of Scotland and northern England: free mountain shelters with the essentials, open to anyone and kept up by volunteers.*

Bothy turns a Raspberry Pi or a PC into an offline field computer. Everything runs on the device, in one touch-friendly interface that opens full screen when it starts. Nothing needs the internet once it's set up, and nothing is sent anywhere.

With the [Bothy USB stick](#on-a-usb-stick) you don't have to install anything: start almost any PC from it, or open Bothy in the browser while Windows or Linux is running. And if you want to keep Bothy on a PC, the stick's start menu [installs it there](#on-a-pc-or-laptop).

<p align="center">
  <a href="#designs"><img src="docs/screenshots/designs/hero.webp" alt="The Bothy home screen in its five designs: Classic in front, with Signal, Ranger, Hearth and Rugged behind it" width="100%"></a>
  <br><sub>One Bothy, <a href="#designs">five designs</a>: Classic, Rugged, Ranger, Signal and Hearth.</sub>
</p>

> **Bothy is in beta; 0.1.28 is the latest release.** It runs every day on the Raspberry Pi 5 it was made on. Starting a PC from the USB stick and installing Bothy on a PC from there have each been tried on one real PC and in virtual machines, and the browser version runs on one Windows PC. The Pi 4 and some hardware options haven't been tried on real devices yet; [hardware.md](docs/hardware.md#what-has-been-tested) says which. Expect rough edges, and please report what you find, on GitHub or the [Discord](https://discord.gg/xkT68rwrYE).

## Ways to use it

| | What you need | What you get |
|---|---|---|
| **[Raspberry Pi](#on-a-raspberry-pi)** | A Pi 5 or 4 with Raspberry Pi OS | A device of its own, with a battery, GPS and mesh radio if you like |
| **[USB stick, starting a PC](#on-a-usb-stick)** | A stick of 8 GB or more and a 64-bit PC (Intel or AMD) | All of Bothy on almost any PC. The PC's own disk isn't touched |
| **[USB stick, in the browser](#on-a-usb-stick)** | The same stick and a PC running Windows or Linux | [Most apps](#whats-inside) in a browser window, with nothing to install |
| **[PC or laptop](#on-a-pc-or-laptop)** | The same stick and a 64-bit PC only for Bothy, or a PC with Debian 13 | All of Bothy on the PC's own disk, without the stick |

A phone or another computer on the same network can open a Bothy that runs on a Pi or a PC.

## A community project

Bothy is built in the open, and its field guides are written by the people who use it. What Bothy needs most now is **writers**. Water, shelter, fire, knots, plants, repairs, radio, first aid: if you know something worth knowing when the network is down, your guide can end up on every Bothy.

**How to start writing:**

1. **[Join the Bothy Community on Discord](https://discord.gg/xkT68rwrYE)** and accept the rules. You get the **Member** role shortly after (Discord accounts need to be at least a day old).
2. **Ask for the Content Creator role.** In `#get-access`, open a private ticket and tell us what you'd like to write about. We look at it and give you the role.
3. **Write.** Once you're approved, you get the link to the community site. Sign in there with **Sign in with Discord** and write in the same editor Bothy has on the device: steps, warnings, checklists, pictures, tables, Q&A and more.
4. **Get published.** Moderators review each guide. Published guides go into the [community collection](https://github.com/Dith440/bothy-knowledge), and every Bothy can install them from the **Community** button in Knowledge.

You can also help by trying Bothy on your own hardware, reporting bugs or sending pull requests. Reports from real PCs, started from the USB stick or with Bothy installed from it, are especially welcome.

If you’d like to help cover hosting and hardware testing costs, you can [support Bothy on Ko-fi](https://ko-fi.com/bothy).

## What's inside

| App | Does |
|---|---|
| **Search** | One search for all of it: the magnifier on every page finds protocols, guides, Library articles, tools, notes, waypoints, media, games and settings. |
| **Medical** | 98 emergency protocols step by step (xABCDE, CPR, bleeding, anaphylaxis, stroke, childbirth, procedures and emergency drugs), a library of 201 medications, a body map, and your reference documents. |
| **Knowledge** | Guides for the field: water, shelter, repairs and more, written and edited right on the page, and shared as packs. |
| **Library** | Wikipedia and every other ZIM file from the Kiwix catalogue, plus your PDFs, with search. |
| **Maps** | Offline vector maps with places and search, from free Protomaps data; with a GPS receiver, the device's own position. Your waypoints are kept on the Bothy, for every device you unlock. |
| **Ask AI** | Questions answered from your Library by a small local model (Ollama). |
| **Mesh** | Text messages over Meshtastic radios, without phone network or internet. |
| **Translate** | Offline translation (Argos models). |
| **Tools** | 59 calculators and references: coordinates, daylight, units, vitals and dosages, Morse and NATO alphabet, Ohm's law, solar, weather, timers and more, plus **Data & Security**: encrypt messages and files ([encryption.md](docs/encryption.md)), checksums, passwords, secret sharing, QR codes, one-time pads, 2FA codes, subnets, JSON, diff, regex and Unix time. |
| **Notes** | Notes and checklists, kept on the Bothy: every device you unlock with the Settings PIN sees the same ones. |
| **Vault** | Passwords and secrets, encrypted (Argon2 and AES), opened only on the device's own screen (or, from a USB stick, in the browser of that PC). |
| **Files** | Files to and from phones and PCs over the local network, and from USB drives. |
| **Media** | Your movies, series, music and photos. **Upload** adds them from the page, also from a USB stick. |
| **Games** | Your own games, played with RetroArch emulators. **Add games** adds them from the page, also from a USB stick. |
| **Radio** | FM radio, aircraft radio, shortwave and more with an RTL-SDR stick: spectrum, waterfall and sound, aircraft nearby, wireless thermometers and weather stations, APRS, and a scan that shows where something is sending. |
| **Browser**, **Terminal** | For when there is a network, and for the device itself. |
| **Settings**, **System** | Design and themes, language (English and German), Wi-Fi, sound, services, updates, backups, and the health of the device. |

**In the browser version on the USB stick** you have Search, Medical, Knowledge, Library, Maps, Translate, Tools, Notes, Vault, Media and the look in Settings. The other apps need Bothy's own system: start a PC from the stick for them.

Apps you don't need can be switched off. The interface comes in five designs, each with its own themes (see [Designs](#designs)), works with a mouse, trackpad, touch screen, gamepad or push buttons, and can also be opened from a phone or PC on the same network.

## Designs

Bothy comes in five designs with 17 themes between them. They change more than the colours: each has its own type,
shapes, navigation and home screen, and all but Classic draw their own map. Switch any time in
**Settings › Appearance**.

### Classic

Calm and rounded, with the apps in a bar along the top.

<p align="center">
  <img src="docs/screenshots/designs/classic-home.webp" alt="Home in the Classic design, light Stone theme" width="49%">
  <img src="docs/screenshots/designs/classic-app.webp" alt="The body map in Medical in the Classic design, dark Peat theme" width="49%">
  <br><sub>Home in Stone · the body map in Peat</sub>
</p>

### Rugged

Angular and high-contrast, for outdoors: the apps on a rail at the side, a status line with the services, storage,
battery and temperature, stencil headings and cut corners.

<p align="center">
  <img src="docs/screenshots/designs/rugged-home.webp" alt="Home in the Rugged design, dark olive Field kit theme" width="49%">
  <img src="docs/screenshots/designs/rugged-app.webp" alt="Medical in the Rugged design, dark cool Night signal theme" width="49%">
  <br><sub>Home in Field kit · Medical in Night signal</sub>
</p>

### Ranger

Looks like a trail map: forest greens, contour lines, condensed headings and a blaze orange. With a GPS receiver, Home
also shows the day's light (sunrise, sunset and how much is left) and a compass with the sun's direction, or by night
the Pole Star. They are worked out on the device, and the position isn't shown or kept.

<p align="center">
  <img src="docs/screenshots/designs/ranger-home.webp" alt="Home in the Ranger design, dark green Forest theme, with the day’s light and a compass" width="49%">
  <img src="docs/screenshots/designs/ranger-app.webp" alt="An offline map of the Tegernsee in the Bavarian Alps in the Ranger design, light Daylight theme" width="49%">
  <br><sub>Home in Forest · the Ranger map in Daylight</sub>
</p>

### Signal

Looks like a radio's front panel: one colour on black, all in a monospaced type, with the apps as numbered channels.
Home opens with a big clock and segment meters for the battery, storage, CPU heat and GPS.

<p align="center">
  <img src="docs/screenshots/designs/signal-home.webp" alt="Home in the Signal design, Amber theme, with a big clock and segment meters" width="49%">
  <img src="docs/screenshots/designs/signal-app.webp" alt="An offline map of Passau in the Signal design, drawn in green on black" width="49%">
  <br><sub>Home in Amber · the Signal map in Green</sub>
</p>

### Hearth

A warm hut by lamplight: round shapes, wool colours and soft serif headings under a woven stripe, with the apps in a
sidebar. Home greets you, says when the light goes (with a GPS receiver) and shows how the device is doing.

<p align="center">
  <img src="docs/screenshots/designs/hearth-home.webp" alt="Home in the Hearth design, dark warm Lamplight theme, with a greeting" width="49%">
  <img src="docs/screenshots/designs/hearth-app.webp" alt="Knowledge in the Hearth design, light cream Birch theme" width="49%">
  <br><sub>Home in Lamplight · Knowledge in Birch</sub>
</p>

### On a phone

Open Bothy from a phone on the same network, and every design fits the small screen.

<p align="center">
  <img src="docs/screenshots/designs/phones.webp" alt="The home screen on a phone in Classic, Rugged, Ranger, Signal and Hearth" width="100%">
</p>

<details>
<summary><b>See all 17 themes</b></summary>
<br>
<table>
  <tr>
    <th>Classic</th>
    <td align="center"><img src="docs/screenshots/designs/theme-classic-peat.webp" alt="Classic in the Peat theme" width="200"><br><b>Peat</b><br><sub>dark</sub></td>
    <td align="center"><img src="docs/screenshots/designs/theme-classic-stone.webp" alt="Classic in the Stone theme" width="200"><br><b>Stone</b><br><sub>light</sub></td>
    <td align="center"><img src="docs/screenshots/designs/theme-classic-night.webp" alt="Classic in the Night theme" width="200"><br><b>Night</b><br><sub>red, for the dark</sub></td>
    <td align="center"><img src="docs/screenshots/designs/theme-classic-snow.webp" alt="Classic in the Snow theme" width="200"><br><b>Snow</b><br><sub>sunlight, most contrast</sub></td>
  </tr>
  <tr>
    <th>Rugged</th>
    <td align="center"><img src="docs/screenshots/designs/theme-rugged-field.webp" alt="Rugged in the Field kit theme" width="200"><br><b>Field kit</b><br><sub>dark, olive</sub></td>
    <td align="center"><img src="docs/screenshots/designs/theme-rugged-signal.webp" alt="Rugged in the Night signal theme" width="200"><br><b>Night signal</b><br><sub>dark, cool</sub></td>
    <td align="center"><img src="docs/screenshots/designs/theme-rugged-whiteout.webp" alt="Rugged in the Whiteout theme" width="200"><br><b>Whiteout</b><br><sub>sunlight, most contrast</sub></td>
    <td align="center"><img src="docs/screenshots/designs/theme-rugged-redlight.webp" alt="Rugged in the Red light theme" width="200"><br><b>Red light</b><br><sub>red, for the dark</sub></td>
  </tr>
  <tr>
    <th>Ranger</th>
    <td align="center"><img src="docs/screenshots/designs/theme-ranger-forest.webp" alt="Ranger in the Forest theme" width="200"><br><b>Forest</b><br><sub>dark, green</sub></td>
    <td align="center"><img src="docs/screenshots/designs/theme-ranger-daylight.webp" alt="Ranger in the Daylight theme" width="200"><br><b>Daylight</b><br><sub>light, paper</sub></td>
    <td align="center"><img src="docs/screenshots/designs/theme-ranger-starlight.webp" alt="Ranger in the Starlight theme" width="200"><br><b>Starlight</b><br><sub>red, for the dark</sub></td>
    <td></td>
  </tr>
  <tr>
    <th>Signal</th>
    <td align="center"><img src="docs/screenshots/designs/theme-signal-amber.webp" alt="Signal in the Amber theme" width="200"><br><b>Amber</b><br><sub>amber on black</sub></td>
    <td align="center"><img src="docs/screenshots/designs/theme-signal-green.webp" alt="Signal in the Green theme" width="200"><br><b>Green</b><br><sub>terminal green</sub></td>
    <td align="center"><img src="docs/screenshots/designs/theme-signal-red.webp" alt="Signal in the Red theme" width="200"><br><b>Red</b><br><sub>for the dark</sub></td>
    <td></td>
  </tr>
  <tr>
    <th>Hearth</th>
    <td align="center"><img src="docs/screenshots/designs/theme-hearth-lamplight.webp" alt="Hearth in the Lamplight theme" width="200"><br><b>Lamplight</b><br><sub>dark, warm</sub></td>
    <td align="center"><img src="docs/screenshots/designs/theme-hearth-birch.webp" alt="Hearth in the Birch theme" width="200"><br><b>Birch</b><br><sub>light, cream</sub></td>
    <td align="center"><img src="docs/screenshots/designs/theme-hearth-ember.webp" alt="Hearth in the Ember theme" width="200"><br><b>Ember</b><br><sub>red, for the dark</sub></td>
    <td></td>
  </tr>
</table>
</details>

<sub>The pictures show Bothy's own pages with sample values (battery, storage, GPS, number of books and time, among others). Map data © OpenStreetMap contributors, via Protomaps.</sub>

### Choosing a design

Every browser keeps its own look: pick the design, theme, accent colour, text size and spacing in **Settings ›
Appearance**. A browser that hasn't picked one, like the kiosk on a new install, starts with the device's design and
theme. The installer asks for it (`--design rugged` skips the question); change it later with **Use as this device's
default** in Settings › Appearance (from another device it asks for the Settings PIN) or with
`sudo bothy look design rugged`.

In Classic, Ranger and Signal the menu can be a bar along the top or a sidebar: **Settings › Appearance › Layout ›
Menu**. Rugged and Hearth always have a sidebar. On phones and in narrow windows the menu stays at the top.

<details>
<summary><b>Boot splash, loading screen and maps</b></summary>
<br>

- **Boot splash and loading screen.** Classic shows the Bothy wordmark; Rugged an amber hexagon with the Bothy mark
  and a turning hexagon on Field kit's dark background, red on black under Red light; Ranger an orange badge and a
  turning ring on Forest's green, red on black under Starlight; Signal a square frame with the Bothy mark and a ring
  of ticks on black, in the theme's colour; Hearth a round badge and a ring of glowing dots on Lamplight's brown, red on
  black under Ember. They follow the look the
  device's own screen shows: apply a design on the kiosk and the splash is redrawn in the background (about half a
  minute) for the next start; a kiosk that hasn't picked its own look follows the device's.
- **Maps.** Rugged adds a **Rugged** map theme, coloured from the current theme and accent, and makes it the map's
  default; under Red light the whole map, place icons included, turns a dim red. Ranger does the same with a
  **Ranger** map (bluer water, greener woods; red under Starlight), Signal with a **Signal** map drawn in the
  theme's one colour with a soft glow, and Hearth with a **Hearth** map in its warm browns or creams (red under Ember). Classic keeps its own map choice.

</details>

## Installing

### On a Raspberry Pi

On a Pi 5 or 4 with Raspberry Pi OS (64-bit, Desktop or Lite):

```bash
curl -LO https://github.com/Dith440/bothy/releases/download/v0.1.28/bothy-0.1.28.tar.gz
tar -xzf bothy-0.1.28.tar.gz && cd bothy-0.1.28
sudo ./install.sh
```

The installer asks which device it is (the Bothy deck, a Pi on an HDMI screen, or another one), a Settings PIN, an edition (**Light**: the apps; **Full**: also the game emulators and all Translate languages, about 2 GB more), one of the five [designs](#designs) and whether to add Ask AI's model server (Ollama, about 2 GB), installs what it needs and sets up the kiosk; restart the device afterwards. **[docs/install.md](docs/install.md)** walks through every step, from writing the card to updating.

Use the official Raspberry Pi power supply (27 W, 5 V / 5 A for a Pi 5). A weaker one causes under-voltage, and then an SSD or USB stick can drop out while it's being written to.

### On a USB stick

You need a stick of 8 GB or more; 32 GB or more leaves room for maps and books. **Everything on the stick is deleted.**

1. Download [`bothy-0.1.28-usb.img.xz`](https://github.com/Dith440/bothy/releases/download/v0.1.28/bothy-0.1.28-usb.img.xz) (about 1.3 GB).
2. Write it to the stick with [Raspberry Pi Imager](https://www.raspberrypi.com/software/) ("Use custom") or [balenaEtcher](https://etcher.balena.io/).

Then use it in either way. Both have the same maps, books, media, notes, languages and vault:

- **Start a PC from it.** Shut the PC down, plug in the stick, switch the PC on and press the key for its start menu, often F12, F9, F8, F11 or Esc. In Bothy's own menu, **Start Bothy** goes on by itself after 5 seconds. The first start takes a few minutes. You choose your keyboard, a PIN and a password there, or press Enter to have the PIN and the password made: write them down.
- **Open it in the browser.** While Windows or Linux is running, open the drive **BOTHY**. On Windows, double-click `Start Bothy on Windows`; on Linux, run `sh start-bothy-on-linux.sh` in that folder. Only this computer can open it. Close the small window to stop Bothy, then unplug the stick.

<p align="center">
  <img src="docs/screenshots/usb-stick/home.webp" alt="Bothy's Home page in a browser window on a PC, in the light Stone theme" width="49%">
  <img src="docs/screenshots/usb-stick/translate.webp" alt="Translate in a browser window on a PC, in the dark Peat theme" width="49%">
</p>

**You already have a Bothy stick?** Don't write a new image to it: that deletes what is on it. Start a PC from the stick and update in **Settings › Updates**.

**[docs/usb-stick.md](docs/usb-stick.md)** has the details, from the start menu to updating.

### On a PC or laptop

**A PC only for Bothy**, such as a spare laptop, gets it from the [USB stick](#on-a-usb-stick). **This deletes everything on the disk you choose, Windows included**, so save your files first.

1. Plug in the charger and start the PC from the stick.
2. In Bothy's menu, press the down arrow within 5 seconds, choose **Install Bothy on this PC** and press Enter.
3. Follow the four pages. They show each disk with what is on it, and nothing changes until you type `ERASE`.
4. At the end, press Enter to switch the PC off, take the stick out and switch the PC on again. It asks for a PIN and a password of its own.

<p align="center">
  <img src="docs/screenshots/usb-stick/start-menu.webp" alt="The start menu of the USB stick: Start Bothy, Install Bothy on this PC, Advanced options and UEFI Firmware Settings" width="49%">
  <img src="docs/screenshots/usb-stick/install.webp" alt="The first page of the installation: everything on the disk is deleted, what is on the stick comes along, and nothing changes before you have confirmed it" width="49%">
  <br><sub>The stick's start menu · the first page of the installation</sub>
</p>

The maps, books, notes and vault on the stick come along, and the stick keeps working for the next PC ([details](docs/usb-stick.md#install-it-on-a-pc)).

**A PC with Debian 13** that you want to keep: use the same package and commands as on the Pi ([details](docs/install.md#on-debian-13)).

## Bring your own content

| App | What you add |
|---|---|
| Library | ZIM files from the Kiwix catalogue (Wikipedia, Wiktionary, Stack Exchange, iFixit, WikiHow…), and PDFs |
| Maps | `.pmtiles` map files |
| Knowledge, Medical | Guides and more protocols: write your own on the page, or install packs from the [community collection](https://github.com/Dith440/bothy-knowledge) with **Community** in Knowledge. Stored as plain files; see [docs/knowledge-packs.md](docs/knowledge-packs.md) |
| Media | Movies, series, music, photos |
| Games | Your own ROMs and BIOS files |
| Ask AI, Translate | Models, downloaded when you turn the app on |

On a USB stick, all of it goes into the folder `Content` on the drive **BOTHY**, which any computer can open.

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
| `bothy content knowledge list` | Lists the guide and protocol packs in the community collection |
| `sudo bothy content knowledge add ID` | Installs a pack from it (`update` installs newer versions) |

## The bothy command

| Command | Does |
|---|---|
| `bothy doctor` | Checks files, settings, secrets, services, content and hardware, and says what's wrong |
| `bothy menu` | An interactive menu: services, restarts, logs, diagnostics, hardware and content |
| `bothy hw` | The hardware Bothy found and what it uses |
| `bothy status` | Every Bothy service and timer |
| `bothy apps` | Which apps are on; `sudo bothy apps off ask translate` switches some off |
| `bothy look` | The device's design and theme, and the screen's own look if it has one; `sudo bothy look design rugged` (or `classic`, `ranger`, `signal`, `hearth`) and `sudo bothy look theme signal` change the device's |
| `bothy profile` | Device profiles; `sudo bothy profile NAME` applies one |
| `bothy mesh scan` | Meshtastic radios in Bluetooth range |
| `bothy buttons` | GPIO buttons; `sudo bothy buttons apply` writes them into the boot configuration |
| `bothy gps` | The GPS receiver's fix and satellites; `sudo bothy gps on` sets one up on the GPIO serial port |
| `bothy version` | The installed release |
| `sudo bothy install-to-disk` | On a Bothy started from a USB stick: puts it on this PC's own disk, like **Install Bothy on this PC** in the stick's start menu ([details](docs/usb-stick.md#install-it-on-a-pc)) |
| `sudo bothy rollback` | Switches back to the previous release |
| `sudo bothy uninstall` | Removes Bothy and keeps your content and settings ([details](docs/install.md#removing)) |
| `bothy content …` | Adds content (see above) |

## Backups

Settings → Backup saves your settings, notes, map waypoints, Knowledge, the files in Files, app data and the Vault to a USB stick (or, as a quick copy, to the device's own disk), checks every backup, tests restoring it without changing anything, and restores it with an automatic way back. Large content isn't included: ZIM files, maps, media, games, videos in Knowledge and files over 100 MB in File exchange. A stick formatted as exFAT or FAT32 works; FAT32 can't hold files over 4 GB. When a stick fills up, the oldest backups are deleted first. If Bothy itself runs from a USB stick, use another drive for the backups: those on the stick are lost with it.

**Automatic backups** (off until you switch them on there) save everything every day or every week at the time you choose. If the device is off then, the backup is made once it is on again; if the USB stick isn't plugged in, Bothy waits for it. The newest six are kept. Home shows a notice when the last backup is too old (three days with daily backups, ten with weekly ones, two weeks without) or an automatic one didn't work.

## Hardware

Bothy finds its hardware by itself: batteries (a laptop's, the McuZone RP15 board, or any other with a Linux driver), Meshtastic radios over USB, Wi-Fi or Bluetooth, the screen size, gamepads and GPIO buttons. A GPS receiver (such as a GT-U7 on the GPIO serial port, `sudo bothy gps on`) puts the device's position on the map and in Tools and sets the clock without a network. [docs/hardware.md](docs/hardware.md) lists what has been tested, the settings to choose by hand, and the device profiles.

On battery power, the kiosk can turn the display off after a while without input: set `BOTHY_BATTERY_IDLE_SECONDS=600` in `/etc/bothy/bothy.conf` for ten minutes (0 turns it off) and restart the kiosk session. Any input wakes the display. Maps, Media and Games keep it awake, and so does a missing or stale battery reading.

## Settings

Everything specific to one device lives in `/etc/bothy/bothy.conf`, as plain `KEY=value` lines:

| Setting | Default | Meaning |
|---|---|---|
| `BOTHY_CONTENT` | `/data` | Folder holding ZIMs, maps, media, games, PDFs and backups |
| `BOTHY_USER` | the installing user | Desktop user the kiosk session runs as |
| `BOTHY_HOME` | that user's home | Only needed if the home folder is somewhere unusual |
| `BOTHY_POWER`, `BOTHY_MESH`, `BOTHY_DISPLAY_SCALE`, `BOTHY_BUTTONS`, `BOTHY_GPS` | `auto` / empty / `off` | Hardware; see [docs/hardware.md](docs/hardware.md) |
| `BOTHY_APPS_OFF` | empty | Apps that are switched off |
| `BOTHY_DESIGN`, `BOTHY_THEME` | `classic`, empty | The look a browser starts with until it picks its own; set them with `bothy look` |
| `BOTHY_KNOWLEDGE_CATALOGUE` | the community collection | Where to find guide packs to install (a `catalogue.json` address) |
| `BOTHY_KNOWLEDGE_CATALOGUE_KEY` | empty | The public key another collection signs its catalogue with; the community collection's own key is built in |
| `BOTHY_COMMUNITY_SITE` | the Bothy community site | The community site that guides are sent to (Knowledge → Community → link your account) |

Python code reads them through `bothy_conf` and shell scripts through `bothy-conf.sh`, in this order: environment, then the file, then the defaults. Unit files, default configs and the nginx site hold `@BOTHY_…@` placeholders that `install/render.py` fills in at install time.

## Security

- **Settings PIN.** Settings, the Knowledge editor and changes to Knowledge Media ask for it when opened from another device. On the device's own screen they don't.
- **HTTPS for other devices.** Phones and PCs are sent to `https://`, with a certificate each Bothy makes for itself, so the PIN never crosses the network unencrypted ([install.md](docs/install.md) says how to trust it). The device's own screen uses `http://127.0.0.1/`.
- **Vault.** Encrypted (AES) with a key derived from your master passphrase (Argon2id), which is never stored. It opens only on the device's own screen (or, from a USB stick, in the browser of that PC), never over the network.
- **USB stick.** The stick isn't encrypted: anyone who has it can read your content, notes and the backups on it. Only the Vault is encrypted, so keep private things there. The downloaded image holds no keys or passwords: you choose the PIN and the password at the first start, and each stick makes its own keys then. A PC you install Bothy on gets its own again. Its disk isn't encrypted either. The browser version answers only the computer the stick is plugged into.
- **Accounts.** The services run under separate system accounts, so a fault in one can't reach the rest:

| Account | Runs |
|---|---|
| `bothy` | Library (Kiwix and its downloads), Maps, Ask AI and the mesh radio bridge: the services that read outside data. They can't open the desktop user's home folder. |
| `bothy-settings` | The Settings page and the gateway in front of the other services. |
| `bothy-vault` | The Vault. |
| the desktop user | Its own session's services (Terminal, trackpad, web browser, sound) and the ones that work on its files and USB drives (Files, Games, the knowledge editor and media downloads). |

`kiwix/` and `maps/pmtiles/` in the content folder are shared: their group is `bothy` (setgid, group-writable) and the desktop user is in that group, so you can add or delete files there and so can the Library and Maps downloads. `bothy doctor` warns when a file there can't be read by `bothy`.

- **Updates.** Settings → Updates installs only official releases from this repository, checks their SHA-256, tries the install in a test folder first, and switches back if anything fails.

Found a security problem? Please report it privately through GitHub's *Report a vulnerability* (Security tab) rather than in a public issue.

## Developing

Each release lives in `/opt/bothy/releases/<version>`, and `/opt/bothy/current` points at the active one. Program files, units and web files are links into `current`; settings files under `/etc` are copied once and never overwritten.

```
web/            UI pages, the Cabin design layer, icons, fonts
services/<name> one folder per service: code, systemd units (systemd/), default settings (config/)
services/common shared settings and hardware helpers (Python and shell) and the default bothy.conf
kiosk/          kiosk launcher and labwc session files
nginx/          web server site
design/         design-system sources and build scripts
profiles/       device profiles
install.sh      the installer (runs install/bothy-install.py)
install/        files.tsv: where each repo file is installed (path, mode, owner);
                render.py: fills the settings into unit files, configs and the nginx site;
                packages.txt, units.txt, requirements-*.txt: what the installer adds and enables
                bothy_first_start.py, bothy_stick.py, bothy_to_disk.py: the USB stick's first start, the folders it
                shares with the browser version, and the copy onto a PC's disk
                start-menu/, boot-menu/: the entries of the stick's start menu, and its look
portable/       Bothy in the browser of a Windows or Linux PC, from the USB stick
tools/portable/ puts it on the drive, with the programs it needs (exact files, checked by SHA-256)
tools/image/    builds the USB stick image
tools/bothy/    the bothy command, with bothy_content.py for downloads
tools/sim/      a simulated device in Docker, to try the installer and web UI on a PC
tools/checks/   hardware checks, and render-check and motion-check (headless browser checks)
tools/deck/     installed helpers behind the System page: web manifest, page and header checks, the UI audit
tools/release/  repo checks: check-settings.py, check-install.py (test install into a throwaway folder),
                check-release.py (a release tarball, unpacked the way a deck does)
.github/        automatic checks on every push: syntax, settings, templates, test install, packs, hardware, secret scan;
                and the release build with the USB stick image, started by pushing a version tag
```

To try Bothy without a Pi, the [USB stick](#on-a-usb-stick) is the quickest way. For working on the code, [tools/sim/README.md](tools/sim/README.md) runs the real installer in a Docker container and serves the interface at `http://localhost:8088` (sent on to `https://localhost:8443`). Pull requests are welcome; the checks in `.github/workflows/checks.yml` run on each one. [docs/releasing.md](docs/releasing.md) explains how a release is made.

## Licence

The code is licensed under GPL-3.0; see [LICENSE](LICENSE). Pictures and guide content are licensed under CC BY-SA 4.0, and third-party parts keep their own licences; the Medical protocols are not freely licensed. See [CREDITS.md](CREDITS.md).
