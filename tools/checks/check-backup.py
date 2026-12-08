#!/usr/bin/env python3
"""What an "Everything" backup holds, and restoring it onto a Bothy whose content folder is somewhere else.
Makes a real archive from throwaway folders and restores it into others; needs Linux (tar), not root.

    python3 tools/checks/check-backup.py
"""
import importlib.util
import json
import os
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
from importlib.machinery import SourceFileLoader
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
failures = []


def check(name, cond, detail=""):
    print(("  ok    " if cond else "  FAIL  ") + name + ("" if cond else f"  -> {detail}"))
    if not cond:
        failures.append(name)


def load(name, conf):
    """One of the two programs as a module, as it runs on a device with this bothy.conf."""
    os.environ["BOTHY_CONF"] = str(conf)
    for module in ("bothy_conf", "bothy_apps", "bothy_look"):
        sys.modules.pop(module, None)
    sys.path.insert(0, str(REPO / "services/common"))
    loader = SourceFileLoader(name.replace("-", "_"), str(REPO / "services/backup/bin" / name))
    module = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
    sys.modules[loader.name] = module
    # The programs put /usr/local/lib/bothy first; on a device that would load its installed helpers instead of these.
    for helper in ("bothy_conf", "bothy_apps", "bothy_look"):
        importlib.import_module(helper)
    loader.exec_module(module)
    return module


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def put_file(inbox, item, name, size):
    write(inbox / item / "metadata.json", json.dumps({"id": item, "name": name}))
    with (inbox / item / "content").open("wb") as fh:
        fh.truncate(size)


def main():
    tmp = Path(tempfile.mkdtemp(prefix="bothy-backup-check-")).resolve()
    user = os.environ.get("USER") or subprocess.run(["id", "-un"], capture_output=True, text=True).stdout.strip()
    old, new = tmp / "old-content", tmp / "new" / "content"
    old_conf, new_conf = tmp / "old.conf", tmp / "new.conf"
    write(old_conf, f"BOTHY_CONTENT={old}\nBOTHY_USER={user}\nBOTHY_MESH=tcp:10.0.0.9\nBOTHY_APPS_OFF=ask gaming\n"
                    "BOTHY_DESIGN=rugged\nBOTHY_THEME=signal\nBOTHY_UPDATE_CHECK=off\n")
    write(new_conf, f"BOTHY_CONTENT={new}\nBOTHY_USER={user}\nBOTHY_MESH=auto\nBOTHY_APPS_OFF=media\nBOTHY_DESIGN=classic\n")

    print("backup")
    write(old / "knowledge/packs/my-guides/pack.json", '{"id": "my-guides"}')
    write(old / "knowledge/images/well.webp", "picture")
    write(old / "knowledge/pdfs/well.pdf", "pdf")
    write(old / "knowledge/media/cookies.txt", "secret")
    write(old / "maps/world.pmtiles", "map")
    inbox = old / "bothy-transfer/inbox"
    put_file(inbox, "small", "letter.pdf", 2000)
    put_file(inbox, "big", "holiday.mp4", 100 * 1000 * 1000 + 1)
    write(inbox / ".upload.partial/content", "half")
    backup = load("bothy-backup", old_conf)
    check("bothy.conf is in every backup", "/etc/bothy/bothy.conf" in backup.CORE_PATHS)
    check("the private key for https:// is in none",
          not any(path.startswith("/etc/bothy-tls") for path in backup.CORE_PATHS + backup.STATE_PATHS + backup.FULL_PATHS))
    content_paths = [Path(path) for path in backup.STATE_PATHS if path.startswith(str(old))]
    skipped, left_out = backup.files_left_out()
    check("a file over 100 MB is left out and named", [item["name"] for item in left_out] == ["holiday.mp4"], left_out)
    stage = tmp / "stage"
    stage.mkdir()
    backup.system_metadata(stage, "state", {}, content_paths, [], skipped, left_out)
    archive = tmp / "bothy-backup-old-20261208T000000Z-state.tar.gz"
    rc, out, err = backup.run(backup.tar_command(archive, content_paths, stage, skipped), 120)
    check("tar makes the archive", backup.tar_finished(rc, err), err or out)
    with tarfile.open(archive) as handle:
        names = {"/" + name for name in handle.getnames()}
    for path in ("knowledge/packs/my-guides/pack.json", "knowledge/images/well.webp", "knowledge/pdfs/well.pdf",
                 "bothy-transfer/inbox/small/content", "bothy-transfer/inbox/small/metadata.json"):
        check(f"holds {path}", str(old / path) in names)
    for path in ("knowledge/media/cookies.txt", "maps/world.pmtiles", "bothy-transfer/inbox/big",
                 "bothy-transfer/inbox/big/metadata.json", "bothy-transfer/inbox/.upload.partial/content"):
        check(f"leaves out {path}", str(old / path) not in names)
    inventory = (stage / "meta/file-inventory.tsv").read_text()
    check("the list of files matches the archive", "/inbox/small/" in inventory and "/inbox/big" not in inventory
          and ".partial" not in inventory)
    check("a file that changed while it was read doesn't fail the backup", backup.tar_finished(1, "")
          and backup.tar_finished(1, "tar: data/x: File removed before we read it"))
    check("a real tar error does", not backup.tar_finished(2, "") and not backup.tar_finished(1, "tar: x: Cannot open"))

    print("restore")
    calls = tmp / "calls"
    tool = tmp / "bothy"
    write(tool, f'#!/bin/sh\necho "$@" >> "{calls}"\n')
    tool.chmod(0o755)
    os.environ.update(BOTHY_TOOL=str(tool), BOTHY_BACKUP_CENTER_STATE=str(tmp / "state"), BOTHY_BACKUP_CENTER_NO_SYSTEMD="1")
    center = load("bothy-backup-center", new_conf)
    backed_up = {path[len(str(old)) + 1:] for path in backup.STATE_PATHS if path.startswith(str(old))}
    check("restores the same content folders as the backup holds", backed_up == set(center.CONTENT_FOLDERS), backed_up)
    unpacked = tmp / "unpacked"
    center.extract_archive(archive, unpacked)
    center.validate_extracted(unpacked)
    write(new / "knowledge/packs/newer/pack.json", "{}")
    result = center.apply_stage(unpacked)
    check("everything lands in this device's content folder", all((new / path).is_file() for path in (
        "knowledge/packs/my-guides/pack.json", "knowledge/images/well.webp", "bothy-transfer/inbox/small/content")), result)
    check("packs added since the backup stay", (new / "knowledge/packs/newer/pack.json").is_file())
    check("new folders are readable for the services", stat.S_IMODE((new / "bothy-transfer").stat().st_mode) == 0o755)
    write(unpacked / "etc/bothy/bothy.conf", old_conf.read_text())
    preferences = center.restore_preferences(unpacked)
    check("the apps that are off and the look are taken over", calls.read_text().splitlines()
          == ["apps off ask gaming", "apps on media", "look design rugged signal"], calls.read_text())
    conf = new_conf.read_text()
    check("so is the update check", "BOTHY_UPDATE_CHECK=off" in conf, conf)
    check("this device's hardware and folders stay", "BOTHY_MESH=auto" in conf and f"BOTHY_CONTENT={new}\n" in conf, conf)
    check("nothing went wrong", not preferences["problems"], preferences)
    check("bothy.conf itself is never copied", center.excluded_restore_path("/etc/bothy/bothy.conf"))
    shutil.rmtree(unpacked / "etc")
    check("an older backup without bothy.conf restores", center.restore_preferences(unpacked) == {"changed": [], "problems": []})
    for path in ("/etc/shadow", "/var/www/html/../../../etc", str(old / "maps"), str(new / "knowledge/media")):
        overview = json.loads((unpacked / "meta/overview.json").read_text())
        overview["included_paths"] = [path]
        write(unpacked / "meta/overview.json", json.dumps(overview))
        try:
            center.apply_stage(unpacked)
            refused = False
        except center.BackupCenterError:
            refused = True
        check(f"refuses {path.replace(str(tmp), '')}", refused)
    shutil.rmtree(tmp)
    print(f"\n{len(failures)} failed" if failures else "\nall good")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
