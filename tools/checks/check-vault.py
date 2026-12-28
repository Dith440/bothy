#!/usr/bin/env python3
"""The Vault: its own self-test (encryption, backup, restore), and the bothy-vault-restore command, run for real on
throwaway folders. Needs the libraries of the Vault (python3-cryptography, python3-argon2), not root.

    python3 tools/checks/check-vault.py
"""
import importlib.util
import os
import subprocess
import sys
import tempfile
from importlib.machinery import SourceFileLoader
from pathlib import Path
from types import SimpleNamespace

REPO = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True


def load(name, path):
    loader = SourceFileLoader(name, str(path))
    module = importlib.util.module_from_spec(importlib.util.spec_from_loader(name, loader))
    sys.modules[name] = module
    loader.exec_module(module)
    return module


subprocess.run([sys.executable, "-B", str(REPO / "services/vault/server.py"), "--self-test"], check=True)

vault = load("bothy_vault", REPO / "services/vault/server.py")
with tempfile.TemporaryDirectory() as folder:
    top = Path(folder)
    old, new = vault.VaultStore(top / "old"), vault.VaultStore(top / "new")
    key = old.setup("the first vault's passphrase", 600)
    old.save_item(key, "note", {"title": "kept", "body": "text"})
    kept = old.add_file(key, "a.pdf", "application/pdf", b"%PDF-1.4\r\n\x1a%%EOF\n", "", "")
    archive = top / "backup.zip"
    archive.write_bytes(old.backup_zip())
    new.setup("the second vault's passphrase", 600)

    stage = top / "stage"
    _, backup_key = vault.inspect_backup_archive(archive, stage, "the first vault's passphrase", vault.sha256_path(archive), archive.stat().st_size)
    assert vault.replace_current_vault(new, stage, backup_key)["ok"]
    assert new.get_file_content(new.unlock("the first vault's passphrase"), kept["id"])[1] == b"%PDF-1.4\r\n\x1a%%EOF\n"
    print("PASS a backup replaces another vault")

    if os.name != "nt":
        command = load("bothy_vault_restore", REPO / "services/vault/bin/bothy-vault-restore")
        for mounted in (False, True):   # True: on a Bothy USB stick, where the folder itself can't be replaced
            data, here = top / f"data-{mounted}", top / f"here-{mounted}"
            for path in (data, here / "documents"):
                path.mkdir(parents=True)
            (data / "vault.db").write_text("the old one")
            (here / "documents/letter.txt").write_text("not the vault's")
            command.DATA_DIR = data
            command.BACKUP_ROOT = top / f"before-{mounted}"
            command.run = lambda *_, **__: None
            command.os = SimpleNamespace(geteuid=lambda: 0, chown=lambda *_: None)
            command.pwd = SimpleNamespace(getpwnam=lambda _: SimpleNamespace(pw_uid=0))
            command.grp = SimpleNamespace(getgrnam=lambda _: SimpleNamespace(gr_gid=0))
            is_mount, inode = Path.is_mount, data.stat().st_ino
            Path.is_mount = lambda path: mounted if path == data else is_mount(path)
            sys.argv = ["bothy-vault-restore", str(archive)]
            before = os.getcwd()
            os.chdir(here)
            try:
                assert command.main() == 0
            finally:
                os.chdir(before)
                Path.is_mount = is_mount
            assert (here / "documents/letter.txt").is_file(), "it deletes the folder it was started in"
            assert mounted == (data.stat().st_ino == inode)
            restored = vault.VaultStore(data)
            assert restored.integrity_check(restored.unlock("the first vault's passphrase"))["ok"]
            assert not [p for p in data.parent.iterdir() if p.name.startswith(".bothy-vault-restore-")]
            assert list(command.BACKUP_ROOT.glob("*/data-before-restore.tar.gz"))
        print("PASS bothy-vault-restore replaces the vault, keeps the old one, and touches nothing else")
print("All vault checks passed.")
