# Bothy on a USB stick

One stick, three ways to use it:

| | How | What works |
| - | --- | ---------- |
| **Start a PC from it** | Choose the stick in the PC's start menu | Everything. The PC's own disk isn't touched. |
| **In a browser, while Windows or Linux is running** | Open "Start Bothy" on the stick | Guides, Medical, Maps, Library, Media, Notes, Tools, Vault and Translate. Nothing is installed. |
| **Install it on a PC** | Start the PC from the stick and choose "Install Bothy on this PC" | Everything, without the stick. It deletes what was on that disk. |

All of them use the same content: maps, books, films, notes, the Vault and Translate's languages you add in one way are
there in the others.

It works on 64-bit PCs with an Intel or AMD processor, on new ones (UEFI, with Secure Boot on) and old ones (BIOS).
Starting a PC from it has been tried on a laptop and in virtual machines, installing it only in virtual machines so far;
the browser version runs on a Windows 11 PC. Reports are welcome. Macs with an Apple processor and 32-bit PCs can't start it.

## Make the stick

You need a USB stick of 8 GB or more; 32 GB or more leaves room for maps and books, and a USB 3 stick is much faster.
**Everything on the stick is deleted.**

1. Download `bothy-VERSION-usb.img.xz` (about 1.3 GB) from the [Releases page](https://github.com/Dith440/bothy/releases).
2. Write it with [Raspberry Pi Imager](https://www.raspberrypi.com/software/) (choose "Use custom" as the system, and
   no settings when it asks) or [balenaEtcher](https://etcher.balena.io/). Both unpack it by themselves.

## Start a PC from it

1. Shut the PC down and plug in the stick.
2. Switch the PC on and press the key for its start menu right away: often F12 (Dell, Lenovo, Acer), F9 (HP),
   F8 (Asus), F11 (MSI) or Esc. Choose the USB stick.
   Bothy's own menu follows. **Start Bothy** goes on by itself after 5 seconds.
3. The first start takes a few minutes, because Bothy makes itself as large as the stick. It then asks for:
   - your keyboard,
   - a **PIN** of 4 to 16 digits, which opens Settings from another device,
   - a **password** of 8 characters or more, for the administrator's commands in the Terminal (`sudo`). It takes
     letters without accents, digits and signs, so it can be typed on every keyboard.

   Press Enter instead of typing one, and Bothy makes it for you. Then it shows both, once: write them down. If you
   mistyped something, type `N` there to start over.

After that the stick goes straight to Bothy, on any PC you plug it into. Shut down before you unplug it.

If Windows encrypts the PC's disk with BitLocker and you change settings in the PC's BIOS, Windows may ask for its
recovery key at the next start. Choosing the stick in the start menu doesn't change any settings.

## In a browser, on Windows or Linux

Plug the stick into the running computer and open the drive **BOTHY**.

- **Windows:** double-click `Start Bothy on Windows`. If a blue window warns about an unknown app, choose
  "More info", then "Run anyway".
- **Linux:** open a terminal in that folder and run `sh start-bothy-on-linux.sh`. On a PC that isn't 64-bit Intel or
  AMD it needs `python3`, and Vault and typed texts in Translate may not work.

Bothy opens in the browser. A small window stays open beside it; close it to stop Bothy, then unplug the stick.
Only this computer can open it, not others in the network.

Vault is the same one as on a PC started from the stick, with the same passphrase. Translate comes with its phrasebook;
for your own texts, download the languages under **Language packs** (German, Spanish and French: about 800 MB).

Ask AI, Files, Browser, Games, Radio, Mesh and Terminal need Bothy's own system: start the PC from the stick for them.

## Install it on a PC

This puts Bothy on the PC's own disk, for a laptop that is only for Bothy. **It deletes everything on that disk,
Windows included.**

1. Plug in the charger and [start the PC from the stick](#start-a-pc-from-it).
2. In Bothy's menu, press the down arrow within 5 seconds, choose **Install Bothy on this PC** and press Enter.
3. It leads through the rest, page by page. It lists the PC's disks with what is on them: choose one and type `ERASE`.
   Anything else stops, and nothing has changed.
4. It copies the system and your content. When it says that Bothy is on this PC, press Enter to switch the PC off, take
   the stick out and switch the PC on again.

You can also do it from a Bothy that is running from the stick: open Terminal and run `sudo bothy install-to-disk`. A
stick made with 0.1.25 or older gets the menu entry with its next update.

The PC's first start asks for a PIN and a password again. They and its keys are its own, so losing the stick doesn't
open the laptop.

To keep Debian or another system you already have, use the installer instead: [install.md](install.md#on-a-pc).

## Your content

On the BOTHY drive, the folder `Content` is what `/data` is on another Bothy ([the folders](install.md#4-add-content)).
Copy files in from any computer, or download maps and books in Bothy itself.

The drive isn't encrypted: anyone who has the stick can read your content, your notes and the backups made on it. Keep
private things in the Vault, and copy backups to another drive: one that is only on the stick is lost with it.

## Updating

Started from the stick, Bothy updates itself in Settings → Updates like any other, and the browser version with it.
Your content, notes, vault, PIN and password stay. Writing a new image to the stick deletes them. When the browser
version needs newer programs, such as Python, the update downloads them (190 MB); the drive needs 700 MB free for that.

## Building the image

`sudo tools/image/build-image.sh OUT_DIR` on Debian 13 (x86-64) builds it, about 12 GB free needed. The programs from
other projects for the browser version come from `tools/portable/programs.py DIR`; set `BOTHY_PORTABLE_DOWNLOADS=DIR`.
On GitHub, the workflow **USB stick image** does both, and every release gets an image.
