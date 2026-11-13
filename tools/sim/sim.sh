#!/usr/bin/env bash
# Runs Bothy in a simulated Raspberry Pi (a Docker container), for testing on a PC.
#
#   sim.sh up        build the image and start the container (systemd inside)
#   sim.sh install   copy this repo into the container and run install.sh
#   sim.sh doctor    run bothy doctor inside
#   sim.sh shell     open a shell inside
#   sim.sh down      stop and delete the container (the image stays for next time)
#
# The web UI is at http://localhost:${BOTHY_SIM_PORT:-8088}/ once installed.
set -euo pipefail
export MSYS_NO_PATHCONV=1  # Git Bash on Windows: pass /run, /tmp etc. to docker unchanged

NAME=bothy-sim
IMAGE=bothy-sim:trixie
PORT="${BOTHY_SIM_PORT:-8088}"
HERE="$(cd "$(dirname "$0")" && (pwd -W 2> /dev/null || pwd))"  # Windows form under Git Bash
REPO="$(cd "$HERE/../.." && pwd)"

case "${1:-}" in
  up)
    docker build -t "$IMAGE" "$HERE"
    docker rm -f "$NAME" > /dev/null 2>&1 || true
    # --privileged gives systemd a writable cgroup tree and lets journald and the services' systemd sandboxing
    # (ProtectSystem, PrivateTmp, ...) work as on a Pi; it reaches Docker's own Linux VM, not the PC.
    # -t gives systemd a console for its log (docker logs bothy-sim).
    docker run -d -t --name "$NAME" --hostname bothy --privileged \
      --cgroupns=private --tmpfs /run --tmpfs /run/lock --tmpfs /tmp:exec,mode=1777 \
      -p "127.0.0.1:$PORT:80" "$IMAGE" > /dev/null
    for _ in $(seq 1 60); do
      state=$(docker exec "$NAME" systemctl is-system-running 2> /dev/null || true)
      case "$state" in running|degraded) break ;; esac
      sleep 2
    done
    echo "Simulator running (systemd: ${state:-unknown})."
    ;;
  install)
    docker exec "$NAME" rm -rf /home/user/bothy
    # The working tree as it is: new files too, and tracked files deleted but not yet committed are left out.
    (cd "$REPO" && git ls-files -z --cached --others --exclude-standard | tar --null --ignore-failed-read -cf - -T - 2> /dev/null) | docker exec -i "$NAME" sh -c \
      'mkdir -p /home/user/bothy && tar -xf - -C /home/user/bothy && chown -R user:user /home/user/bothy'
    shift
    docker exec -e SUDO_USER=user "$NAME" sh /home/user/bothy/install.sh --force "$@"  # --force: not a Pi
    echo "Web UI: http://localhost:$PORT/"
    ;;
  doctor) docker exec "$NAME" bothy doctor "${@:2}" ;;
  shell) docker exec -it "$NAME" bash ;;
  down) docker rm -f "$NAME" ;;
  *) sed -n '2,10p' "$0"; exit 2 ;;
esac
