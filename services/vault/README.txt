Bothy Secure Vault v1

The API listens only on 127.0.0.1:8100 and is normally started on demand by
bothy-vault.socket. Encrypted data is stored under /var/lib/bothy-vault.

Service controls:
  systemctl status bothy-vault.socket bothy-vault.service
  systemctl stop bothy-vault.service
  systemctl restart bothy-vault.socket

Encrypted restore:
  sudo bothy-vault-restore /path/to/bothy-vault-backup-*.zip

No master passphrase recovery exists. The passphrase is never stored.
