# A simulated Raspberry Pi for testing Bothy on a PC: Debian 13 with systemd, so install.sh runs as it would
# on a Pi. It runs natively (x86 on most PCs): systemd doesn't run under Docker's arm64 emulation. On arm64
# hosts the Raspberry Pi OS package source is added too. No Pi hardware, of course.
# Used by tools/sim/sim.sh; see tools/sim/README.md.
FROM debian:trixie

ENV DEBIAN_FRONTEND=noninteractive container=docker

RUN apt-get update \
 && apt-get install -y --no-install-recommends systemd systemd-sysv dbus sudo ca-certificates curl gnupg python3 \
      procps iproute2 less \
 && if [ "$(dpkg --print-architecture)" = arm64 ]; then \
      curl -fsSL https://archive.raspberrypi.com/debian/raspberrypi.gpg.key \
        | gpg --dearmor -o /usr/share/keyrings/raspberrypi-archive-keyring.gpg \
      && echo "deb [signed-by=/usr/share/keyrings/raspberrypi-archive-keyring.gpg] http://archive.raspberrypi.com/debian/ trixie main" \
        > /etc/apt/sources.list.d/raspi.list; \
    fi \
 && ln -s /dev/null /etc/systemd/system/systemd-modules-load.service \
 && useradd -m -s /bin/bash -G sudo user \
 && echo 'user ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/010_user \
 && rm -rf /var/lib/apt/lists/*

STOPSIGNAL SIGRTMIN+3
CMD ["/sbin/init"]
