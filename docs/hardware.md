# Hardware

Bothy finds its hardware by itself. To see what it found and what it uses:

```bash
bothy hw
```

This only reads; it doesn't change anything or talk to a device. To choose by hand, set the
values below in `/etc/bothy/bothy.conf`, then restart the service named next to them.

## What has been tested

"Tested" means on real hardware. "Stand-in" means against simulated devices in the automatic
checks only: it should work, but nobody has tried it on the real thing yet. Reports are welcome.

| Part | Status | Notes |
| ---- | ------ | ----- |
| Raspberry Pi 5 | Tested | The original Bothy deck (2 GB), from SSD and from a microSD card. |
| Raspberry Pi 4 | Should work | Same 64-bit Raspberry Pi OS as the Pi 5, but not tried on a real one yet. |
| PC started from the [USB stick](usb-stick.md) | Should work | Any 64-bit PC with an Intel or AMD processor. Started on one Lenovo laptop, and in virtual machines with UEFI, Secure Boot and BIOS. Installing it from there onto the PC's disk has only been tried in virtual machines. A laptop's battery is found by itself; the battery boards, GPIO buttons and trackpad here are for the Pi. |
| PC with Debian 13 | Should work | The installer on a laptop or desktop PC, see [install.md](install.md#on-debian-13). Installed and run in virtual machines, with and without 3D graphics, but not on a real PC yet. |
| USB stick in the browser, Windows | Tested | On one Windows 11 PC. |
| USB stick in the browser, Linux | Should work | Tried on Debian 13 in a virtual machine. |
| McuZone RP15 21700 UPS | Tested | `BOTHY_POWER=mcuzone-rp15`, over I²C. |
| Batteries with a Linux driver | Stand-in | `BOTHY_POWER=linux-battery`: laptops, UPS boards that show up in `/sys/class/power_supply`. |
| Meshtastic radio on USB | Tested | `BOTHY_MESH=auto` finds it. |
| Meshtastic radio over Wi-Fi/Ethernet | Stand-in | `BOTHY_MESH=tcp:ADDRESS`. |
| Meshtastic radio over Bluetooth | Stand-in | `BOTHY_MESH=ble:ADDRESS`, after `bothy mesh scan` and pairing. |
| RTL-SDR Blog V4L on USB | Tested | `sudo bothy-sdr-setup`, see [Radio receiver](#radio-receiver-rtl-sdr). |
| 1024×600 screen | Tested | The deck's panel, at scale 0.8 (`BOTHY_DISPLAY_SCALE=auto` picks it). |
| HDMI monitor | Tested | A 10.1-inch 1280×800 HDMI screen on a Pi 5 with Raspberry Pi OS Desktop (the `pi-hdmi` profile): kiosk, boot splash and loading screen. Pages are laid out for 1280 px and wider. |
| Azoteq IQS550 trackpad | Tested | Needs I2C and its overlay at boot; the `bothy-deck` and `iqs550-trackpad` profiles turn both on (Raspberry Pi OS ships `iqs550.dtbo`; Bothy brings a copy if it's missing). Its kernel driver reports it as a small touch screen, so `bothy-trackpad-driver` passes it on as a touchpad: the pointer follows the finger, a tap clicks, two fingers scroll. |
| Mouse, keyboard, touch screen | Should work | Ordinary input; the pages are made for touch. The kiosk turns off labwc's mouse emulation for touch screens, so they scroll and tap like a phone. The IQS550 trackpad keeps it, as a fallback while `bothy-trackpad-driver` isn't running (the original settings file is kept as `~/.config/labwc/rc.xml.before-bothy-touch`). |
| Gamepad | Stand-in | USB or Bluetooth, nothing to set up; see below. |
| GPIO buttons | Stand-in | `BOTHY_BUTTONS`; see below. |
| GPS receiver on GPIO (GT-U7) | Partly tested | `BOTHY_GPS=on` on a Pi 5: the serial port, gpsd, the status and the privacy of the position work; a fix hasn't been confirmed yet (the test receiver's antenna heard too little). See below. Other u-blox NEO-6M/7M boards and USB receivers should work the same way. |

## Battery

`BOTHY_POWER` (restart `bothy-ups-monitor`):

| Value           | Battery |
| --------------- | ------- |
| `auto`          | The McuZone RP15 if it answers, then a Linux battery. While it finds neither, it keeps looking every 30 seconds. |
| `mcuzone-rp15`  | McuZone RP15 21700 UPS on I²C bus 1. Its settings, such as the battery model, are in `/etc/bothy-ups-monitor.json`. |
| `linux-battery` | Any battery Linux reports in `/sys/class/power_supply`: laptops, and UPS boards with a kernel driver. |
| `none`          | No battery. The top bar leaves the battery button out. |

With `auto`, the button also stays out while no battery is found, and comes back once one is.

Every driver writes the same `/run/bothy-ups-monitor/status.json`, which is all the top bar and
the other services read. A new battery type only needs a new driver in
`services/power/monitor.py`.

`linux-battery` has only been tested against stand-in files, not on real batteries yet.

## Mesh radio

`BOTHY_MESH` (restart `bothy-meshtastic-demo` and `bothy-mesh-settings`):

| Value              | Radio |
| ------------------ | ----- |
| `auto`             | A Meshtastic radio on USB, found by itself (or `MESH_PORT` in `/etc/default/bothy-meshtastic-demo`). |
| `serial`           | The same as `auto`. |
| `serial:/dev/...`  | That serial port. `/dev/serial/by-id/...` names stay the same when you replug. |
| `tcp:host`         | A radio on the network, such as one with Wi-Fi or Ethernet: `tcp:192.168.1.50` or `tcp:meshtastic.local`. Port 4403 unless you add one: `tcp:192.168.1.50:4403`. |
| `ble`              | The only Meshtastic radio in Bluetooth range. |
| `ble:ADDRESS`      | That Bluetooth radio, by its address (`ble:AA:BB:CC:DD:EE:FF`) or the name it shows (`ble:Meshtastic_1a2b`). |
| `demo`             | The built-in demo radio: no real transmission. |
| `none`             | No radio. The Mesh page says so. |

A value Bothy can't read counts as `auto`; `bothy hw` and `bothy doctor` name the problem.
Meshtastic radios accept one network client at a time, so close the Meshtastic app on your
phone if it holds the connection. Radio settings changes briefly stop the bridge, the same
as on USB.

### Bluetooth

1. Turn Bluetooth on in the radio's settings (the Meshtastic app, or its screen).
2. `bothy mesh scan` lists the radios in range with their addresses.
3. Pair it once, so the device remembers it: `sudo bluetoothctl`, then `pair AA:BB:CC:DD:EE:FF`
   (type the PIN the radio shows, or 123456 if it has no screen), `trust AA:BB:CC:DD:EE:FF`, `quit`.
4. Set `BOTHY_MESH=ble:AA:BB:CC:DD:EE:FF` in `/etc/bothy/bothy.conf` and restart
   `bothy-meshtastic-demo`.

Each connection attempt scans for about ten seconds first, so the Mesh page takes a little longer to
show the radio than on USB. A radio connected to the bridge stops showing up to phones; disconnect it
there first if the phone app holds it. `bothy doctor` warns when the device has no Bluetooth adapter or
Bluetooth is off.

`tcp` and `ble` have been tested against a stand-in radio, not a real one yet.

### Radios on the map

Radios that share their position (with their own GPS, or a fixed position set in the Meshtastic app) show
on the map as a tag with their short name, faded when they haven't been heard for two hours. A radio's
popup says when it was heard, how exact its position is (a channel can share positions less exactly on
purpose; the map then shows the area it's in), and offers **Save as waypoint** and **Send a message**. The
button under the GPS button shows or hides them; on the Mesh page, **Show on map** opens a radio there.
Where the radios are is protected like the device's own position: the Bothy's own screen sees them, another
browser after the Settings PIN. The public node list only says whether a radio has a position.

### New messages

The newest 500 text messages are saved on the Bothy, in `/var/lib/bothy-mesh/messages`, so they're still there after
a restart, and Bothy's backups hold them. What radios send by themselves isn't saved. **Mesh > Preferences** deletes
them. Like the rest of the Mesh page, the messages can be read without the Settings PIN by anyone on the same network;
sending and deleting need it.

A message to one radio asks that radio for a confirmation. Its label then says what happened:

| Label             | Meaning |
| ----------------- | ------- |
| **Waiting**       | The Bothy's radio hasn't taken it yet. |
| **Sent**          | The Bothy's radio sent it. A message to all nodes stays at this: nobody confirms it. |
| **On its way**    | Another radio was heard passing it on. |
| **Delivered**     | The radio it was for confirmed it. |
| **Not confirmed** | No confirmation came. It may have arrived all the same. |
| **Failed**        | It wasn't sent, or a radio refused it; the reason is under the message. |

Text messages from other radios that came in since a browser last showed the Mesh page are counted on the
Mesh link in the top bar; where Mesh is in a menu (Apps on tablets, More or the menu button on phones), the
menu's button gets a dot. Each browser and the Bothy's own screen count for themselves. The demo's messages,
system packets and your own messages don't count.

### Sending from other apps

"Send over Mesh" opens the Mesh page with the text already in its send box: in Tools under Encrypt a message
(the encrypted text, about 100 characters of message fit) and Coordinates, and in Maps on a saved waypoint (its
popup and the waypoint list). Nothing is sent until you choose who gets it and press Send. An encrypted message
that comes in over Mesh has "Decrypt in Tools" under it.

### Sharing your position

Settings › Power + radios › Your position over Mesh sends the Bothy's own GPS position to the other radios every
5, 15, 30 or 60 minutes, so that they see it on their maps. It is off until you switch it on there (from the
device's screen or a browser unlocked with the Settings PIN), and it needs a [GPS receiver](#gps-receiver) with a
fix: an old position is never sent. You choose the channel and how exact it is: exact, to about 350 m (the
default) or to about 1.5 km; a rounded position goes out without the height.

- **Who sees it.** Everyone on the channel. The channel a radio comes with is public: anyone in range can read it,
  and some pass what they hear on to maps on the internet. Settings marks such channels and asks first. For your
  group only, set up a channel with its own key on the radio.
- **The radio has a say too.** Each channel has its own position precision in the radio's settings, which rounds
  positions further or lets none through. Bothy shows it but never changes the radio's settings.
- **Switching it off** stops Bothy at once, but a Meshtastic radio takes the position it was given as its own and
  may go on repeating it by itself until it restarts: to be sure, switch the radio off and on.

### Firmware

**Mesh → Radio settings → Firmware** shows the radio's Meshtastic version, looks for the newest stable one
and installs it. Checking and downloading need internet; alpha versions and downgrades aren't offered.

- Only radios with an ESP32 chip on USB can be updated (Heltec, LilyGO T-Beam, Station G2 and others). For
  nRF52 and RP2040 boards (RAK4631, T-Echo), and for radios on the network or Bluetooth, use
  [Meshtastic's web flasher](https://flasher.meshtastic.org) on a computer.
- Bothy saves the radio's settings to `backups/meshtastic-config` in the content folder, then writes only the
  application, as Meshtastic's own `device-update.sh` does. Name, channels and keys stay on the radio.
- The file has to match Meshtastic's checksum and the board the radio reports, and the radio's own partition
  table has to match the firmware. Otherwise nothing is written.
- If writing is interrupted, the radio stays in its bootloader. Plug it into the same USB port and choose
  **Try again**; the file is kept, so this works offline.
- A radio's `/dev/serial/by-id` name can change with its firmware. If `BOTHY_MESH` or `MESH_PORT` names the port
  and the radio doesn't come back, set the new name (`ls /dev/serial/by-id`) or use `auto`.

Tested on one real radio, a Heltec V4 (2.7.15 to 2.7.26): the firmware was written and the radio kept its name, but it
had to be unplugged once before it answered. The restart has been changed since; that is tested against a stand-in
radio, not a real one yet.

## Screen

`BOTHY_DISPLAY_SCALE` (restart the kiosk):

| Value    | Scale |
| -------- | ----- |
| `auto`   | Pages are laid out for 1280 px. A narrower screen is scaled to fit (1024 px gives 0.8), a wider one stays at 1. |
| a number | That scale, such as `0.8`. |

`auto` uses the screen's preferred mode. If a panel reports a larger mode than it really shows,
set the number by hand.

## Gamepads and GPIO buttons

Every page can be used without a pointer. With a **gamepad** (USB or Bluetooth, nothing to set up):

| Gamepad                | Does |
| ---------------------- | ---- |
| D-pad or left stick    | Moves to the nearest button, link or field in that direction. Where there is none, the page scrolls. |
| A                      | Presses it. A text field gets the focus for typing. |
| B                      | Closes the open dialog, or goes back to the page before. |
| Start                  | Home. |
| shoulder buttons       | Scroll up and down by a screen. |

The pages only react while they have the focus, so a game running in its own window doesn't move the
page behind it. Pointer and keyboard work as before; touching the trackpad hides the focus ring again.

**GPIO buttons** are push buttons wired to the Pi's pins, each between its pin and ground (the Pi's
own pull-up does the rest). Name them with their GPIO numbers (BCM numbering, as on pinout.xyz):

```bash
# /etc/bothy/bothy.conf
BOTHY_BUTTONS=up:17 down:27 left:22 right:23 select:24 back:25
```

```bash
bothy buttons                # the setting, and whether config.txt matches it
sudo bothy buttons apply     # write it into /boot/firmware/config.txt (backed up first), then restart
```

`apply` adds one line per button using the Pi's own `gpio-key` overlay, so the buttons are ordinary
keys and nothing has to run for them: up, down, left and right are the arrow keys, select is Enter and
back is Escape. It replaces only lines it wrote itself (`label=bothy-...`), and refuses pins with
another job: I²C (GPIO 2 and 3), the serial console (14 and 15), the HAT EEPROM (0 and 1), and any pin
another overlay in config.txt names, such as the trackpad's reset pin. Once buttons are set, the arrow
keys move between buttons and links on every page (from a keyboard too), and Escape goes back when no
dialog is open. Leave out the buttons you don't need. `bothy doctor` warns when config.txt and the
setting differ. A profile can set `BOTHY_BUTTONS` as well.

## GPS receiver

A GPS receiver gives the map the device's own position, sets the clock from the satellites (also
without a network), and shows its fix in the status line. A board such as the **GT-U7** (or another
u-blox NEO-6M/7M board) goes on the GPIO serial port:

| Receiver | Pi |
| -------- | -- |
| VCC      | 3.3 V (pin 1) or 5 V (pin 2 or 4), as the board says |
| GND      | ground (pin 6) |
| TX       | pin 10 (GPIO 15, RXD) |
| RX       | pin 8 (GPIO 14, TXD) |

```bash
sudo bothy gps on     # set BOTHY_GPS=on and write it where it's used, then restart
bothy gps             # the receiver's state: fix, satellites, where the clock takes its time from
sudo bothy gps off    # frees GPIO 14 and 15 again (after a restart)
```

The `bothy-deck` profile sets `BOTHY_GPS=on`, so a deck installed fresh with that profile has its
receiver on after the restart the installer asks for.

`BOTHY_GPS` in `/etc/bothy/bothy.conf` is `off` (the default), `on` (the GPIO serial port), or the port
of a USB receiver, such as `/dev/ttyUSB0` (`sudo bothy gps apply` after editing the file). `on` and
`apply` write:

- `/boot/firmware/config.txt` (backed up first): the serial port on GPIO 14/15, `dtoverlay=uart0-pi5` on a
  Pi 5 (`/dev/ttyAMA0`), `enable_uart=1` on older boards (`/dev/serial0`), whose `cmdline.txt` then also
  loses the serial console so the receiver isn't sent the boot messages. It needs a restart; GPIO
  buttons can't use these two pins.
- `/etc/default/gpsd`: gpsd reads that port and nothing else. Its own USB detection stays off, so it
  never takes the Meshtastic radio's port. The installer writes this file on every install.
- `/etc/chrony/conf.d/bothy-gps.conf`: chrony takes the time from gpsd. Without a network the GPS time
  sets the clock; with one, chrony weighs it against the time servers. (Bothy installs chrony in place
  of systemd-timesyncd.)

The **position** is only given to the device's own screen and to browsers unlocked with the Settings
PIN (through the Settings gateway, like the other protected actions); the public `/api/status` has the
fix and the number of satellites but never where the device is. With a position, the map gets a
button under the zoom buttons that moves to it and follows it, a dot with a ring for its accuracy, and
"Add my position" among the waypoints; Tools › Coordinates & grids and Waypoint log get "Use my
position"; Settings › Power + radios shows the receiver. A receiver indoors may take long or never
find enough satellites; by a window or outdoors the first fix takes a minute or two. `bothy doctor`
checks the setting, config.txt, gpsd and whether the receiver sends anything.

If the receiver hears satellites but never gets a fix (`bothy gps` shows them heard, but none used), too
little signal reaches it: it needs about 30 dB-Hz on four satellites, which open sky gives. Keep the
antenna, ceramic side up, away from the Pi and its USB 3 drives and screen cables, which give off
interference, and check that its small connector clicks on. A small active antenna helps most.

## Radio receiver (RTL-SDR)

The **Radio** app receives with an RTL-SDR stick on USB. The RTL-SDR Blog V4 models also receive shortwave
without an extra box. It only receives; what you may listen to differs from country to country.

If the stick is plugged in while you install or update Bothy, the installer sets it up. Otherwise plug it in
and run this once (needs internet, takes a few minutes):

```bash
sudo bothy-sdr-setup            # the driver, and the programs that read sensors and APRS
sudo bothy-sdr-setup --remove   # take the driver and its settings out again
```

It builds the driver by the maker of the RTL-SDR Blog sticks in `/opt/bothy-sdr`, because Debian's own one
doesn't know the V4 models, and keeps Linux from using the stick as a TV receiver.

- **Listen**: 0.5 to 1766 MHz in FM, AM and SSB, with channels you save, a search for FM stations, and
  recording to a WAV file (up to 30 minutes).
- **Aircraft**: positions that aircraft send on 1090 MHz. With [GPS](#gps-receiver) on, also how far away they are.
- **Sensors**: thermometers, weather stations, tyre pressure and more, on 433.92 and 868.3 MHz (315 and 915 MHz
  elsewhere), read by rtl_433.
- **APRS**: positions, weather and messages of radio amateurs, on 144.8 MHz in Europe.
- **Scan**: measures a range and lists what stands out. Keep a scan to compare with, and the next one says how
  much more or less noise there is.

The stick does one of these at a time, for all devices that have the page open, and is switched off 20 seconds
after the last one leaves it.

**Noise.** Chargers, screens, USB 3 drives and network cables give off interference that covers weak stations. On
the test device, the charger alone raised the noise by 10 dB on shortwave and by 3 to 5 dB in the FM band. Put the
antenna at a window, a metre or more from the Pi, and try it on battery. **Scan** shows the difference.

## Apps

`BOTHY_APPS_OFF` lists the apps that are switched off, separated by spaces. An app that is off is
hidden from the top bar, the Apps menu and Home, its page says that it is off, and its background
services are stopped and don't start at boot. Nothing is deleted. Switch them in Settings → Services
→ Apps (with the Settings PIN), or on the command line:

```bash
bothy apps                          # what is on and off, and the services each app runs
sudo bothy apps off ask translate   # switch apps off
sudo bothy apps on ask              # and on again
```

On a Pi with less than about 3.5 GB of memory (a 2 GB board), Ask AI and Translate can be slow, because
together they need about 2.3 GB while both are in use; the installer says so. Ask AI starts its model only
when it's first asked something. To free the memory for good, `sudo bothy apps off ask translate`.

App names: `medical maps knowledge library ask mesh notes tools translate transfer vault webbrowser
media gaming radio terminal`. Medical, Knowledge, Notes and Field tools have no services of their own, so
switching them off only hides them. (The small service behind Notes keeps running: Maps saves its waypoints with it.)

## Profiles

A profile sets all of the above for one kind of device at once, plus the lines the Raspberry Pi's
boot configuration needs (such as I²C for a UPS board). `profiles/README.md` lists them.

```bash
bothy profile                          # the profiles in this release
sudo bothy profile bothy-deck          # apply one; restart the device afterwards
sudo ./install.sh --profile pi-hdmi    # or choose one while installing (in the release folder)
```

The files a profile changes (`/etc/bothy/bothy.conf`, `/boot/firmware/config.txt`) are backed up
next to themselves first (`*.before-profile-DATE`). Boot lines are only added when they're missing,
and a trackpad or screen overlay only when its file is in `/boot/firmware/overlays`.

## Audio output

Settings → Audio picks the speaker or headphones the deck plays through. The page goes through the
Settings service, so from another device it needs the Settings PIN like every other setting. The
audio helper itself (port 8791, the desktop user's own service) answers only the Settings service.
