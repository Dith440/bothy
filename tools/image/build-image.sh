#!/bin/bash
# Builds the Bothy USB stick: one image that starts any 64-bit PC (UEFI with or without Secure Boot, and old BIOS).
#
#   sudo tools/image/build-image.sh OUT_DIR [WORK_DIR]
#
# Run it as root on Debian 13 x86-64 (or in a privileged debian:trixie container that has the host's /dev), with
# about 12 GB free in WORK_DIR (default: OUT_DIR). It writes OUT_DIR/bothy-VERSION-usb.img.xz and its .sha256.
#
# The stick's partitions:
#   1  start-up code for old BIOS PCs
#   2  start-up files for UEFI PCs: Debian's signed shim and GRUB, so Secure Boot can stay on
#   3  the system: Debian 13 with Bothy installed (ext4; Windows doesn't show it)
#   4  BOTHY, an ordinary exFAT drive every computer can open: your content, and Bothy for the browser
#
# No secret goes into an image. install/bothy_first_start.py makes each stick its own, and fits partitions 3 and 4
# to the size of the stick. At the end check-image.py looks through the finished system for leftovers.
set -euo pipefail

out="${1:?usage: build-image.sh OUT_DIR [WORK_DIR]}"
work_base="${2:-$out}"
repo="$(cd "$(dirname "$0")/../.." && pwd)"
version="$(tr -d '[:space:]' < "$repo/VERSION")"
mirror="${BOTHY_IMAGE_MIRROR:-http://deb.debian.org/debian}"
user=user                      # the desktop user ("bothy" is the services' own account)
esp_mib=256 system_mib=5900 drive_mib=1100   # with the ends about 7.1 GiB: fits every stick sold as 8 GB

[ "$(id -u)" -eq 0 ] || { echo "Run it as root." >&2; exit 1; }
[ "$(uname -m)" = x86_64 ] || { echo "The image is for x86-64 PCs; build it on one." >&2; exit 1; }
for tool in debootstrap sfdisk partx mkfs.vfat mkfs.ext4 mkfs.exfat losetup xz fstrim rsync git; do
  command -v "$tool" > /dev/null || { echo "Missing: $tool (apt-get install debootstrap fdisk dosfstools exfatprogs xz-utils rsync git)" >&2; exit 1; }
done
mkdir -p "$out" "$work_base"
out="$(cd "$out" && pwd)"
work="$(mktemp -d "$work_base/bothy-image.XXXXXX")"
root="$work/root"
image="$work/stick.img"
loop=""

unmount_all() {
  # Deepest first, and only what is mounted below our own folder.
  findmnt -rno TARGET | awk -v r="$root" 'index($0, r) == 1' | sort -r | while read -r at; do umount "$at" || umount -l "$at"; done
}
cleanup() {
  status=$?
  trap - EXIT
  unmount_all
  [ -z "$loop" ] || losetup -d "$loop" || true
  # Only our own files, and --one-file-system: never through a mount that is still there (/dev is the PC's own).
  if findmnt -rno TARGET | grep -qF "$root"; then
    echo "Still mounted, left in place: $work" >&2
  else
    rm -rf --one-file-system "${work:?}"
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
say() { printf '\n== %s\n' "$*"; }
inside() { chroot "$root" /usr/bin/env -i PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin HOME=/root LANG=C.UTF-8 DEBIAN_FRONTEND=noninteractive "$@"; }

say "Bothy $version: an empty stick"
truncate -s $((1 + 1 + esp_mib + system_mib + drive_mib + 2))M "$image"
sfdisk --quiet "$image" <<TABLE
label: gpt
first-lba: 2048
size=1MiB, type=21686148-6449-6E6F-744E-656564454649, name="bothy-bios"
size=${esp_mib}MiB, type=C12A7328-F81F-11D2-BA4B-00A0C93EC93B, name="bothy-start"
size=${system_mib}MiB, type=4F68BCE3-E8CD-4DB1-96E7-FBCAF984B709, name="bothy-system"
size=${drive_mib}MiB, type=EBD0A0A2-B9E5-4433-87C0-68B6B72699C7, name="bothy-drive"
TABLE
loop="$(losetup --find --show --partscan "$image")"
partx -u "$loop"
for _ in $(seq 50); do [ -b "${loop}p4" ] && break; sleep 0.1; done
mkfs.vfat -F 32 -n BOTHYBOOT "${loop}p2" > /dev/null
mkfs.ext4 -q -L bothy-system "${loop}p3"
mkfs.exfat -q -L BOTHY "${loop}p4" > /dev/null
esp_uuid="$(blkid -p -s UUID -o value "${loop}p2")"
system_uuid="$(blkid -p -s UUID -o value "${loop}p3")"
drive_part="$(blkid -p -s PART_ENTRY_UUID -o value "${loop}p4")"
mkdir -p "$root"
mount -o noatime "${loop}p3" "$root"

say "Debian 13"
debootstrap --variant=minbase --include=ca-certificates,systemd-sysv,dbus,sudo,python3,udev,kmod \
  trixie "$root" "$mirror" > "$work/debootstrap.log" 2>&1 || { tail -n 30 "$work/debootstrap.log"; exit 1; }
printf '#!/bin/sh\nexit 101\n' > "$root/usr/sbin/policy-rc.d"   # no service starts while the image is built
chmod 755 "$root/usr/sbin/policy-rc.d"
mount --bind /dev "$root/dev"
mount --bind /dev/pts "$root/dev/pts"
mount -t proc proc "$root/proc"
mount -t sysfs -o ro sysfs "$root/sys"
mount -t tmpfs tmpfs "$root/run"
mount -t tmpfs tmpfs "$root/tmp"
mkdir -p "$root/boot/efi" "$root/mnt/bothy" "$root/data"
mount "${loop}p2" "$root/boot/efi"

: > "$root/etc/apt/sources.list"
cat > "$root/etc/apt/sources.list.d/debian.sources" <<SOURCES
Types: deb
URIs: http://deb.debian.org/debian
Suites: trixie trixie-updates
Components: main contrib non-free non-free-firmware
Signed-By: /usr/share/keyrings/debian-archive-keyring.gpg

Types: deb
URIs: http://security.debian.org/debian-security
Suites: trixie-security
Components: main contrib non-free non-free-firmware
Signed-By: /usr/share/keyrings/debian-archive-keyring.gpg
SOURCES
mkdir -p "$root/etc/initramfs-tools/conf.d" "$root/etc/default/grub.d" "$root/etc/systemd/journald.conf.d"
# Drivers for every PC in the start-up image, not only for the machine that builds it.
echo 'MODULES=most' > "$root/etc/initramfs-tools/conf.d/bothy-stick"
echo bothy > "$root/etc/hostname"
printf '127.0.0.1\tlocalhost\n127.0.1.1\tbothy\n::1\tlocalhost ip6-localhost ip6-loopback\n' > "$root/etc/hosts"
cat > "$root/etc/fstab" <<FSTAB
UUID=$system_uuid  /  ext4  noatime,errors=remount-ro  0  1
UUID=$esp_uuid  /boot/efi  vfat  umask=0077,nofail  0  2
FSTAB
cat > "$root/etc/default/grub.d/bothy-stick.cfg" <<'GRUB'
GRUB_DISTRIBUTOR="Bothy"
GRUB_TIMEOUT=2
GRUB_CMDLINE_LINUX_DEFAULT="quiet plymouth.enable=0"
GRUB_DISABLE_RECOVERY=true
GRUB_DISABLE_OS_PROBER=true
GRUB_THEME=/boot/grub/themes/bothy/theme.txt
GRUB
printf '[Journal]\nSystemMaxUse=64M\n' > "$root/etc/systemd/journald.conf.d/bothy-stick.conf"   # spare the stick

say "Kernel, start-up files and drivers"
inside apt-get update -qq
# Wi-Fi, Bluetooth, graphics and sound firmware for the PCs people have; not the big server and GPU-compute sets.
inside apt-get install -y -qq --no-install-recommends \
  linux-image-amd64 initramfs-tools zstd rsync efibootmgr grub2-common grub-pc-bin grub-efi-amd64-bin grub-efi-amd64-signed shim-signed \
  intel-microcode amd64-microcode wpasupplicant wireless-regdb iw rfkill polkitd e2fsprogs fdisk dosfstools exfatprogs \
  pciutils usbutils less nano console-setup kbd \
  firmware-iwlwifi firmware-realtek firmware-atheros firmware-brcm80211 firmware-mediatek firmware-libertas \
  firmware-misc-nonfree firmware-amd-graphics firmware-intel-graphics firmware-intel-sound firmware-sof-signed \
  > "$work/apt.log" 2>&1 || { tail -n 40 "$work/apt.log"; exit 1; }

say "Bothy"
inside useradd -m -s /bin/bash -G sudo "$user"
inside passwd -q -l "$user"            # no password until the first start makes one
inside passwd -q -l root
inside apt-get install -y -qq --no-install-recommends adduser > /dev/null
inside adduser --quiet --system --group --home /nonexistent --no-create-home bothy
uid="$(inside id -u "$user")" gid="$(inside getent group bothy | cut -d: -f3)"
drive_options="uid=$uid,gid=$gid,umask=0002,noatime"
mount -t exfat -o "$drive_options" "${loop}p4" "$root/mnt/bothy"
mkdir -p "$root/mnt/bothy/Content"
mount --bind "$root/mnt/bothy/Content" "$root/data"
cat >> "$root/etc/fstab" <<FSTAB
# The BOTHY drive, which Windows and other computers can open too. exFAT keeps no owners: everything on it belongs
# to $user and the services' group. nofail: Bothy also starts without it. Before basic.target: but it waits for it, also
# when the drive has to be checked after the stick was unplugged. The installer adds the notes, the vault and Translate's
# languages, which are on the drive too (install/bothy_stick.py).
PARTUUID=$drive_part  /mnt/bothy  exfat  $drive_options,nofail,x-systemd.before=basic.target  0  2
/mnt/bothy/Content  /data  none  bind,nofail,x-systemd.before=basic.target,x-systemd.requires-mounts-for=/mnt/bothy  0  0
FSTAB
source="$root/opt/bothy-source"
mkdir -p "$source"
if [ -e "$repo/.git" ] && git -C "$repo" rev-parse -q --verify HEAD > /dev/null 2>&1; then
  (cd "$repo" && git ls-files -z --cached --others --exclude-standard | tar --null --ignore-failed-read -cf - -T -) | tar -xf - -C "$source"
else
  tar -C "$repo" -cf - . | tar -xf - -C "$source"
fi
inside sh /opt/bothy-source/install.sh --image --user "$user" --edition light --design classic --no-ask-ai --plain
rm -rf --one-file-system "${source:?}"
# A PC's clock often runs on local time for Windows: read it, never write it.
sed -i "s/^rtcsync/# rtcsync (Bothy stick: the PC's own clock stays as it is)/" "$root/etc/chrony/chrony.conf"

say "Bothy for the browser, on the BOTHY drive"
if [ -f "$repo/tools/portable/make-portable.py" ]; then
  python3 "$repo/tools/portable/make-portable.py" "$root/mnt/bothy" ${BOTHY_PORTABLE_DOWNLOADS:+--downloads "$BOTHY_PORTABLE_DOWNLOADS"}
fi

say "Make it start"
# update-grub names the system by its UUID only when /dev/disk/by-uuid has it; in a container nobody makes that link.
link="/dev/disk/by-uuid/$system_uuid" made_link=""
if [ ! -e "$link" ]; then mkdir -p /dev/disk/by-uuid; ln -s "${loop}p3" "$link"; made_link=1; fi
inside update-initramfs -u -k all > "$work/initramfs.log" 2>&1 || { cat "$work/initramfs.log"; exit 1; }
# --removable: found on any PC without an entry in its firmware, and nothing is written to the PC that builds it.
inside grub-install --target=x86_64-efi --efi-directory=/boot/efi --uefi-secure-boot --removable --no-nvram
inside grub-install --target=i386-pc "$loop"
mkdir -p "$root/boot/grub/themes/bothy"
install -m 644 "$repo"/install/boot-menu/* "$root/boot/grub/themes/bothy/"
install -m 644 "$repo/install/boot-screen/watermark.png" "$root/boot/grub/themes/bothy/logo.png"
inside update-grub > "$work/grub.log" 2>&1 || { cat "$work/grub.log"; exit 1; }
[ -z "$made_link" ] || unlink "$link"
grep -q "root=UUID=$system_uuid" "$root/boot/grub/grub.cfg" || { echo "grub.cfg doesn't name the system partition" >&2; exit 1; }
grep -q "themes/bothy/theme.txt" "$root/boot/grub/grub.cfg" || { echo "grub.cfg doesn't use Bothy's start menu" >&2; exit 1; }
# The first entry starts by itself: that must never be the one that installs.
[ "$(grep -oE "^menuentry '[^']*'" "$root/boot/grub/grub.cfg" | head -n 2 | tr '\n' ' ')" = "menuentry 'Start Bothy' menuentry 'Install Bothy on this PC' " ] &&
  [ "$(grep -c 'bothy\.install' "$root/boot/grub/grub.cfg")" = 1 ] || { echo "grub.cfg doesn't have the start menu's two first entries" >&2; exit 1; }

say "Nothing private, nothing left over"
inside apt-get clean
inside find /var/lib/apt/lists -type f -delete
inside find /var/log -type f -delete
inside find /var/lib/dbus/machine-id /var/lib/systemd/random-seed /var/lib/systemd/credential.secret \
  /var/lib/NetworkManager/secret_key /usr/sbin/policy-rc.d /etc/resolv.conf /root/.cache /root/.bash_history -delete 2> /dev/null || true
: > "$root/etc/machine-id"             # empty: each stick gets its own on its first start, without "first boot" presets
[ ! -f "$root/etc/chrony/chrony.keys" ] || sed -i '/^[^#]/d' "$root/etc/chrony/chrony.keys"
python3 "$repo/tools/image/check-image.py" "$root"
df -h "$root" "$root/mnt/bothy" | sed 's/^/  /'
sync                                   # what was just deleted can only be trimmed once it is on the disk
fstrim "$root"
fstrim "$root/mnt/bothy" 2> /dev/null || true
unmount_all
e2fsck -f -p "${loop}p3" > /dev/null || [ $? -le 1 ]
losetup -d "$loop"; loop=""

name="bothy-$version-usb.img"
mv "$image" "$out/$name"
if [ -n "${BOTHY_IMAGE_RAW:-}" ]; then   # for a test: not packed, which takes most of the time
  say "$out/$name"
  exit 0
fi
say "Pack $name.xz"
xz -T0 -6 --force "$out/$name"
(cd "$out" && sha256sum "$name.xz" > "$name.xz.sha256" && ls -l "$name.xz" && cat "$name.xz.sha256")
