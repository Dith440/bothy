#!/bin/sh
# Started by bothy-knowledge-downloader-install.service when the Media tab asks for the YouTube download helper.
# Runs the installer, keeps its output for the page to show, and restarts the media service so it sees the helper.
STATE_DIR="${STATE_DIRECTORY:-/var/lib/bothy-knowledge-downloader}"
echo running > "$STATE_DIR/downloader-install.state"
if /usr/local/lib/bothy-knowledge-media/install-downloader.sh > "$STATE_DIR/downloader-install.log" 2>&1; then
  if systemctl restart bothy-knowledge-media.service >> "$STATE_DIR/downloader-install.log" 2>&1; then
    echo done > "$STATE_DIR/downloader-install.state"
  else
    echo "Could not restart the Knowledge media service." >> "$STATE_DIR/downloader-install.log"
    echo failed > "$STATE_DIR/downloader-install.state"
  fi
else
  echo failed > "$STATE_DIR/downloader-install.state"
fi
chmod 644 "$STATE_DIR/downloader-install.state" "$STATE_DIR/downloader-install.log"
[ "$(cat "$STATE_DIR/downloader-install.state")" = done ]
