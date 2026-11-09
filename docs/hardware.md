# Hardware

Bothy finds its hardware by itself. To see what it found and what it uses:

```bash
bothy hw
```

This only reads; it doesn't change anything or talk to a device. To choose by hand, set the
values below in `/etc/bothy/bothy.conf`, then restart the service named next to them.

## Battery

`BOTHY_POWER` (restart `bothy-ups-monitor`):

| Value           | Battery |
| --------------- | ------- |
| `auto`          | The McuZone RP15 if it answers, then a Linux battery. While it finds neither, it keeps looking every 30 seconds. |
| `mcuzone-rp15`  | McuZone RP15 21700 UPS on I²C bus 1. Its settings, such as the battery model, are in `/etc/bothy-ups-monitor.json`. |
| `linux-battery` | Any battery Linux reports in `/sys/class/power_supply`: laptops, and UPS boards with a kernel driver. |
| `none`          | No battery. The top bar shows it as unavailable. |

Every driver writes the same `/run/bothy-ups-monitor/status.json`, which is all the top bar and
the other services read. A new battery type only needs a new driver in
`services/power/monitor.py`.

`linux-battery` has only been tested against stand-in files, not on real batteries yet.

## Screen

`BOTHY_DISPLAY_SCALE` (restart the kiosk):

| Value    | Scale |
| -------- | ----- |
| `auto`   | Pages are laid out for 1280 px. A narrower screen is scaled to fit (1024 px gives 0.8), a wider one stays at 1. |
| a number | That scale, such as `0.8`. |

`auto` uses the screen's preferred mode. If a panel reports a larger mode than it really shows,
set the number by hand.
