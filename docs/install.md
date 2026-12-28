# Installing Bothy

There are three ways to get Bothy running:

- **On a Raspberry Pi:** this guide, from the start.
- **From a USB stick, on almost any 64-bit PC:** nothing to install. See [usb-stick.md](usb-stick.md).
- **On a PC's own disk:** from the USB stick, or on Debian 13. See [On a PC](#on-a-pc).

Setting up a Pi from scratch takes about half an hour, most of it waiting for downloads. The Pi needs
the internet during the install; after that, Bothy works offline.

## What you need

- A **Raspberry Pi 5 or Pi 4**. 4 GB of memory or more runs every app at full speed; on a 2 GB board
  Ask AI and Translate can be slow, because they need about 2.3 GB between them while both are in use.
- A **microSD card or SSD** of 32 GB or more. Your content (Wikipedia, maps, media) goes on top of
  that, so a larger SSD is worth it: Wikipedia in English with pictures alone is about 110 GB.
- A **screen** (HDMI, or the Pi's DSI port), and a mouse, trackpad, touch screen or gamepad.
- Optional: a battery board, a Meshtastic radio, GPIO buttons. See [hardware.md](hardware.md).

## 1. Put Raspberry Pi OS on the card

1. Open [Raspberry Pi Imager](https://www.raspberrypi.com/software/) on your PC.
2. Choose your Pi model, then **Raspberry Pi OS (64-bit)**. Bothy needs the 64-bit Debian 13
   ("trixie") release. The version with desktop is the quickest to set up; on Lite, the installer
   adds the desktop parts the kiosk needs.
3. In the settings (the gear, or "Edit settings"), set a user name and password, your Wi-Fi and
   your country, and turn on SSH if you want to install from another computer.
4. Write the card, put it into the Pi and start it. The first boot takes a few minutes.

## 2. Get Bothy

On the Pi (in a terminal, or over SSH), download the latest release from the
[Releases page](https://github.com/Dith440/bothy/releases) and unpack it. For version 0.1.26:

```bash
curl -LO https://github.com/Dith440/bothy/releases/download/v0.1.26/bothy-0.1.26.tar.gz
tar -xzf bothy-0.1.26.tar.gz
cd bothy-0.1.26
```

The release page lists each package's SHA-256; `sha256sum bothy-0.1.26.tar.gz` shows yours. To try the
newest development version instead, clone the repo: `git clone https://github.com/Dith440/bothy.git`.

## 3. Run the installer

```bash
sudo ./install.sh
```

Run it as the user who will use the Pi (not as root), with `sudo` in front. The installer:

1. Checks the system: Raspberry Pi OS 64-bit on a Pi 4 or 5, or Debian 13 on a 64-bit PC.
2. Asks which **device** this is, on a first install: a [profile](../profiles/README.md) such as
   `bothy-deck` turns on what its hardware needs at boot (I2C for the battery board, the trackpad
   overlay), which Bothy can't detect before it's on. Choose `0` for any other Pi.
3. Asks for the **Settings PIN**, 4 to 16 digits, typed twice. It protects Settings and the
   Knowledge editor when you open them from another device; on the Pi's own screen you don't need
   it. Press Enter to have one made for you: it's shown once at the end, so write it down.
4. Asks for the **edition**:
   - **Light** (the default): all the Bothy apps.
   - **Full**: Light plus the game emulators (RetroArch and its cores) and all 20 Translate
     language directions (English to and from Chinese, Hindi, Spanish, Arabic, French, Bengali,
     Portuguese, Indonesian, Urdu and German). They're downloaded at the very end, about 2 GB, so
     the Pi needs internet for longer.

   You can add either later on a Light install: `sudo bothy-gaming-install-emulators` and
   `sudo bothy content translate all` (or `core` for just German, Spanish and French).
   See [Games on Raspberry Pi 5](gaming-pi5.md) for keyboard, save path, N64 and PS2 setup.
   With an RTL-SDR stick plugged in, either edition also fetches its driver for the Radio app.
5. Asks for the **design**, how Bothy looks on the screen:
   - **Classic** (the default): calm and rounded, the look Bothy has always had.
   - **Rugged**: angular panels, stencil type and a live status strip; high contrast, easier to
     read outdoors.
   - **Ranger**: like a trail map, forest greens and a blaze orange; with a GPS receiver, Home also
     shows the day's light and a compass.
   - **Signal**: like a radio's front panel, one colour on black (amber, green or red); Home opens
     with a big clock and meters for the battery, storage, CPU heat and GPS.
   - **Hearth**: like a warm hut by lamplight, round shapes and wool colours with the apps in a
     sidebar; Home greets you and shows how the device is doing.

   Every browser starts with it until it picks its own look in Settings › Appearance. Change it
   later in Settings › Appearance with **Use as this device's default** (it asks for the Settings
   PIN), or with `sudo bothy look design rugged` (or `classic`, `ranger`, `signal`, `hearth`); `bothy look` lists the themes. A
   reinstall or update keeps the device's design.
6. Asks whether to install **Ask AI**'s model server: Ollama and the small model tinyllama, about
   2 GB, downloaded at the very end. Say yes if you want Ask AI to answer questions; without it,
   Ask AI and Settings show Ollama as not installed. You can add it later:
   `sudo bothy content ai`. A reinstall or update keeps the last answer.
7. Installs the packages it needs (this is the long part), and Python environments for the mesh
   radio and Translate. If the Pi has no Raspberry Pi desktop yet, it adds it (`rpd-wayland-core`).
8. Creates `/etc/bothy/bothy.conf`, the service accounts and this device's own keys and tokens.
9. Places the files, enables the services and sets up the kiosk login (LightDM starts the
   "Bothy Kiosk" session straight away, without the desktop), so the kiosk opens when
   the Pi starts. The Pi also gets Bothy's boot screen in place of the Debian logo, with `--no-kiosk` too,
   from the next restart on. The boot files it had are backed up in `/var/backups/bothy-boot-*` (the newest three).
10. Downloads what you chose: the Full edition's emulators and languages, and Ask AI's model
    server. If a download fails, Bothy is still installed, and the note at the end shows the
    command that tries again.

When it says **Bothy is installed**, it offers to open the device menu (`bothy menu`). Then restart the Pi:

```bash
sudo reboot
```

The Bothy home screen opens by itself. From another device on the same network, open
`https://` followed by the Pi's address (`hostname -I` shows it), or `https://10.42.0.1/` on the hotspot.
An `http://` address takes you there too.

Other devices reach the Bothy over `https://`, so the Settings PIN and what you change travel encrypted. Each
Bothy makes its own certificate, which browsers don't know, so the first visit shows a warning: check the address,
then continue. To lose the warning for good, open `http://<the Pi's address>/bothy-ca.crt` on the phone or laptop
and install it as a trusted certificate (on iPhones: Settings → General → About → Certificate Trust Settings, after
installing the profile). `sudo bothy-tls` prints its fingerprint, to compare with what the phone shows. The
certificate names the Pi's current addresses and is renewed by itself when a new one appears (`bothy-tls.timer`);
the Bothy's own screen stays on `http://127.0.0.1/`.

### Options

| Option | Does |
| ------ | ---- |
| `--edition light`, `--edition full` | Chooses the edition without asking. Without it, a reinstall or update keeps the last choice. |
| `--design classic`, `--design rugged`, `--design ranger`, `--design signal`, `--design hearth` | Chooses the design without asking. Without it, a reinstall or update keeps the device's design. |
| `--ask-ai`, `--no-ask-ai` | Installs Ask AI's model server (Ollama and a small model) at the end, or doesn't, without asking. |
| `--content DIR` | Where your content goes (default `/data`). Use a folder on an SSD, such as `--content /mnt/ssd/bothy`. |
| `--user NAME` | The desktop user the kiosk runs as (default: the user who ran `sudo`). |
| `--profile NAME` | Applies a device profile, such as `bothy-deck` or `pi-hdmi` ([profiles](../profiles/README.md)). |
| `--no-kiosk` | Doesn't set up the kiosk login; open Bothy in a browser yourself. An existing kiosk login is kept. |
| `--no-packages` | Skips the system packages and Python environments (for a quick re-run). |
| `--generate-pin`, `--pin-file FILE` | For an install without questions. There's no option that takes the PIN itself, so it never lands in your shell history. |
| `--plain` | Plain text output, without colours and progress bars. |

Running the installer again is safe: your settings, PIN, keys, edition, design and content stay as they are.
`bothy version` shows the release and edition.

## 4. Add content

A new Bothy starts empty: every app says what it needs. Add what you want:

```bash
bothy content status                            # what's there, and free space
bothy content zim search wikipedia              # find a ZIM file in the Kiwix catalogue
sudo bothy content zim add wikipedia_en_all --flavour mini
sudo bothy content map germany                  # a country's map (--list shows the names)
sudo bothy content ai                           # Ask AI: Ollama and a small model, about 2 GB
sudo bothy content translate core               # German, Spanish and French for Translate
bothy content knowledge list                    # guide packs from the community collection
```

The Library and Maps pages have their own download buttons too. Your own files go into the content
folder (`/data` unless you chose another):

| Folder | For |
| ------ | --- |
| `kiwix/` | ZIM files; then `sudo bothy content refresh` updates the Library |
| `maps/pmtiles/` | `.pmtiles` map files |
| `library/` | PDFs |
| `media/movies`, `media/series`, `media/music`, `media/photos` | Media |
| `gaming/roms`, `gaming/bios` | Your own games and BIOS files |

On a [USB stick](usb-stick.md#your-content), the content folder is `Content` on the drive **BOTHY**, which you can also
fill from any computer.

**Files** (in the Apps menu) copies files from a phone or PC over the network, and from USB
drives. The [README](../README.md#bring-your-own-content)
lists everything an app can use.

## 5. Check it

```bash
bothy doctor
```

It checks the files, settings, services, content and hardware, and says in plain words what's
wrong and how to fix it. `sudo bothy doctor` also checks the files only root can read. `bothy hw`
shows the hardware Bothy found.

## On a PC

Bothy runs on an ordinary 64-bit PC with an Intel or AMD processor, for example a spare laptop. This is
new: starting it from the USB stick and installing it from there have each been tried on one real PC and in
virtual machines, so reports are welcome.

### With the USB stick

The quickest way, for a PC that is only for Bothy: [make the stick](usb-stick.md#make-the-stick), start the PC from it,
and choose **Install Bothy on this PC** in its menu. **It deletes everything on the disk you choose**, and asks first.
[Install it on a PC](usb-stick.md#install-it-on-a-pc) has the steps.

### On Debian 13

For a PC that already has Debian 13 ("trixie"), or should get it:

1. Install Debian 13 from [debian.org](https://www.debian.org/distrib/). Leave the desktop out (in
   "Software selection", untick "Debian desktop environment") if the PC is only for Bothy: the
   installer then adds what the kiosk needs (LightDM, labwc, graphics drivers and sound).
2. Get Bothy and run `sudo ./install.sh` as in steps 2 and 3. It doesn't ask for a device profile:
   those are for the Pi's battery boards, buttons and trackpad. A laptop's battery is found by itself.

If the PC already has a desktop that logs in with GDM or SDDM (GNOME, KDE), the installer leaves it
as it is and doesn't set up the kiosk: open `http://localhost/` in that desktop's browser instead.
The SNES and Mega Drive emulators of the Full edition are in Debian's `non-free` section; add
`contrib non-free` to the `Components:` line in `/etc/apt/sources.list.d/debian.sources` before
installing, or the installer skips those two and says so. There is no boot screen on a PC yet.

## Updating

**From Settings:** Settings → Updates checks GitHub for a newer release, verifies its SHA-256,
tries the install in a test folder first, and then installs it. If something fails, it switches
back to the version you had.

While it's online, Bothy also looks for a new release by itself every 6 hours. When there is one,
**Update** and the version appear in the top bar next to the temperature; tap it to open Settings →
Updates. Nothing is downloaded until you install it there. To never look, set `BOTHY_UPDATE_CHECK=off`
in `/etc/bothy/bothy.conf` and restart `bothy-status-api`.

**By hand:** download and unpack the new release as in step 2, and run `sudo ./install.sh` in its
folder. The old release stays next to the new one:

```bash
sudo bothy rollback     # back to the previous release
```

## Removing

```bash
sudo bothy uninstall
```

It asks first (type `UNINSTALL` to go ahead; also in `bothy menu`). Then it stops Bothy's services,
removes its programs, pages, web server site and kiosk start, and puts back any files the installer had
moved aside, including the kiosk login. Restart afterwards: the Pi starts at its normal login screen.

These stay, so that installing again (`sudo ./install.sh` in a release folder) picks up where you were:
your content folder, the settings and secrets in `/etc/bothy*`, the vault in `/var/lib/bothy-vault`,
earlier releases in `/opt/bothy/releases`, the system accounts, and the system packages. To remove
everything, the simplest way is a fresh Raspberry Pi OS card; copy your content folder off first.

## If something goes wrong

- `bothy doctor` is the first stop.
- `bothy menu` shows the services, their logs, and restarts one.
- `journalctl -u bothy-NAME` shows a service's log, such as `journalctl -u bothy-kiwix`.
- The Pi starts at a login screen or the desktop instead of Bothy: the kiosk login is
  `/etc/lightdm/lightdm.conf.d/90-bothy-kiosk.conf`. Running `sudo ./install.sh` again in the release
  folder sets it up again; then restart. (At the login screen you can also pick the session
  "Bothy Kiosk" yourself.)
- Please report problems on the [issue tracker](https://github.com/Dith440/bothy/issues), with the
  output of `bothy doctor` and `bothy hw`.
