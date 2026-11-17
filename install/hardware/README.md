# Overlay files for Bothy's hardware

A device profile line such as `dtoverlay=iqs550,reset=17` needs its overlay file in
`/boot/firmware/overlays/`. Raspberry Pi OS ships almost all of them. When it doesn't, the installer and
`sudo bothy profile NAME` copy the file from this folder. A file that's already there is never replaced.

| File | Compiled from | Licence |
|---|---|---|
| `iqs550.dtbo` | [`arch/arm/boot/dts/overlays/iqs550-overlay.dts`](https://github.com/raspberrypi/linux/blob/rpi-6.12.y/arch/arm/boot/dts/overlays/iqs550-overlay.dts) in the Raspberry Pi kernel (Azoteq IQS550 trackpad on I2C 0x74, interrupt on GPIO 4) | GPL-2.0-or-later |

To build it again from that source:

```bash
cpp -nostdinc -undef -x assembler-with-cpp -I include iqs550-overlay.dts | dtc -@ -I dts -O dtb -o iqs550.dtbo -
```

(run in a Raspberry Pi kernel checkout, from `arch/arm/boot/dts/overlays`, with `include` pointing at the
kernel's `include/` folder).
