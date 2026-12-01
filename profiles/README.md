# Profiles

A profile is a saved set of choices for a kind of device: the battery, the mesh radio, the screen
scale, which apps start switched off, and the lines the Raspberry Pi's boot configuration needs.

```bash
bothy profile                          # list the profiles
sudo bothy profile bothy-deck          # apply one (backs up the files it changes)
sudo ./install.sh --profile pi-hdmi    # or choose one while installing (in the release folder)
```

`NAME.conf` holds `KEY=value` lines for `/etc/bothy/bothy.conf` (`BOTHY_POWER`, `BOTHY_MESH`,
`BOTHY_DISPLAY_SCALE`, `BOTHY_APPS_OFF`, `BOTHY_BUTTONS`; see `docs/hardware.md`) and `boot:` lines for
`/boot/firmware/config.txt`. A boot line is added only if it isn't there yet, and a `dtoverlay` line
only when its overlay file is installed. `BOTHY_BUTTONS` writes its GPIO button lines as
`sudo bothy buttons apply` does. The first comment line describes the profile.

| Profile         | For |
| --------------- | --- |
| `bothy-deck` | The Bothy deck: Pi 5, McuZone RP15 UPS, USB Meshtastic radio, IQS550 trackpad, any screen (scaled to fit) |
| `pi-hdmi`       | A Pi 4 or 5 on an HDMI screen, keyboard and mouse, no battery |
| `iqs550-trackpad` | Only the IQS550 trackpad on I2C, wired like the deck (reset on GPIO 17); brings its overlay file if the system has none |

A new profile for your own build is welcome: one file, plus a row here.
