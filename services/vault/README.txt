Cyberdeck Secure Vault v1

The API listens only on 127.0.0.1:8100 and is normally started on demand by
cyberdeck-vault.socket. Encrypted data is stored under /var/lib/cyberdeck-vault.

Service controls:
  systemctl status cyberdeck-vault.socket cyberdeck-vault.service
  systemctl stop cyberdeck-vault.service
  systemctl restart cyberdeck-vault.socket

Encrypted restore:
  sudo cyberdeck-vault-restore /path/to/cyberdeck-vault-backup-*.zip

No master passphrase recovery exists. The passphrase is never stored.
