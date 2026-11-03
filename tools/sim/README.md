# Bothy simulator

A simulated Raspberry Pi in Docker, for trying the installer and the web UI on a PC. It runs Debian 13 for arm64 (the Pi's processor type, emulated on x86 PCs) with systemd and the Raspberry Pi OS package source, so `install.sh` runs exactly as it would on a Pi.

```sh
tools/sim/sim.sh up        # build and start (first build: a few minutes)
tools/sim/sim.sh install   # copy this repo in and run install.sh (first run: 15-30 minutes, emulated)
tools/sim/sim.sh doctor    # bothy doctor
```

The web UI is then at http://localhost:8088/. `tools/sim/sim.sh down` deletes the container.

What it can't simulate: Pi hardware (Meshtastic radio, battery board, trackpad, screen), the kiosk session, and the speed of a real Pi. `bothy doctor` reports the hardware as not connected. Content starts empty; copy ZIMs or maps into the container's `/data` to try those apps.
