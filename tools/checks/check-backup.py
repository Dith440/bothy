#!/usr/bin/env python3
"""What an "Everything" backup holds, restoring it onto a Bothy whose content folder is somewhere else, and
automatic backups: when one is due, a drive that isn't plugged in, and what Home and Settings are told.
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
import time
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


def home_status(tmp, status):
    """What the status service makes of it, for Home."""
    os.environ["BOTHY_BACKUP_TOOL"] = str(tmp / "backup-tool")
    write(tmp / "backup-tool", "")
    loader = SourceFileLoader("bothy_status_api", str(REPO / "services/status-api/bothy-status-api.py"))
    module = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
    loader.exec_module(module)

    def seen(last, schedule):
        module.run_json = lambda *args, **kwargs: {**status, "last": last, "schedule": schedule}
        backup = module._backup_uncached()
        issues = module.health_summary(None, None, None, {}, {}, backup, {"valid": True}, {"count": 1, "catalog_available": True,
                                                                                         "catalog_match": True})["issues"]
        return backup["status"], [item["code"] for item in issues if item["code"].startswith("backup")]

    plan = {**status["schedule"], "state": "ok", "too_old": False}
    away = {"time": time.time() - 5 * 86400, "place": "external", "connected": False, "configured": True}
    check("Home: a fresh backup is fine", seen(status["last"], plan) == ("verified", []), seen(status["last"], plan))
    check("Home: one on a drive in a drawer too", seen(away, plan) == ("verified", []), seen(away, plan))
    check("Home: too old is a warning", seen(away, {**plan, "too_old": True}) == ("verified", ["backup-old"]))
    check("Home: so is a failed one", seen(away, {**plan, "state": "failed", "too_old": True}) == ("verified", ["backup-failed"]))
    check("Home: no backup at all", seen({}, plan) == ("missing", ["backup-missing"]), seen({}, plan))
    os.environ.pop("BOTHY_BACKUP_TOOL")


def automatic(tmp):
    """Planned backups with a clock of our own, into throwaway folders."""
    print("automatic backups")
    os.environ["TZ"] = "Europe/Berlin"
    time.tzset()
    folder = tmp / "auto"
    here, drives = folder / "here", folder / "media"
    stick = drives / "BOTHY-USB-sda1-ABCD-1234"
    write(folder / "bothy.conf", f"BOTHY_CONTENT={folder / 'content'}\nBOTHY_USER=someone\n")
    write(folder / "notes/a.txt", "a note")
    config_file = folder / "bothy-backup.json"
    write(config_file, json.dumps({"primary_destination": str(here), "external_destination": "", "retention": {"state": 3}}))
    os.environ.update(BOTHY_BACKUP_CONFIG=str(config_file), BOTHY_BACKUP_CENTER_STATE=str(folder / "state"),
                      BOTHY_BACKUP_LOCK=str(folder / "lock"), BOTHY_GAMING_SESSION=str(folder / "game.json"))
    tool = load("bothy-backup", folder / "bothy.conf")
    tool.require_root = lambda: None
    tool.grant_settings_group = lambda *args, **kwargs: None
    tool.uptime = lambda: 9999.0
    tool.sqlite_snapshots = lambda stage: []
    tool.selected_paths = lambda mode, home: ([folder / "notes"], [])
    tool.files_left_out = lambda: ([], [])
    tool.external_independence = lambda external, primary: (bool(external.get("exists")), "test")
    tool.ROOM_MARGIN = 0

    def at(text):
        return time.mktime(time.strptime(text, "%Y-%m-%d %H:%M"))

    def put(place, text, mode="state", device=None):
        stamp = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime(at(text)))
        path = place / f"bothy-backup-{device or tool.device_name()}-{stamp}-{mode}.tar.gz"
        write(path, "x")
        write(Path(str(path) + ".sha256"), "0  x")
        os.utime(path, (at(text), at(text)))
        return path

    def plan(every, clock, weekday=6, place="primary", since="2026-01-01 00:00"):
        tool.set_schedule(tool.load_config(), every, clock, weekday, place)
        value = json.loads(config_file.read_text())
        value["schedule"]["since"] = at(since)
        write(config_file, json.dumps(value))

    made = []

    def pretend(config, mode, destination, yes, dry):
        made.append((mode, destination))
        if isinstance(outcome[0], Exception):
            raise outcome[0]
        put(Path(tool.places_of(config)[destination]), outcome[0])
        tool.remember_backups(config)
        return {"ok": True}

    def tick(text):
        """One run of the timer at this moment: whether it made a backup, or why not."""
        made.clear()
        try:
            result = tool.run_automatic(tool.load_config(), at(text))
        except tool.BackupError as exc:
            return f"failed: {exc}"
        return "made" if result["made"] else result["state"]

    def shown(text):
        config = tool.load_config()
        schedule = tool.schedule_of(config)
        return tool.schedule_status(config, schedule, tool.last_backup(config, schedule["every"] != "off"), at(text))

    outcome = [""]
    real_create = tool.create_backup
    check("off until it is switched on", tick("2026-06-10 12:00") == "switched off")
    status = tool.status(tool.load_config())
    check("no backup yet, and no warning about its age", status["last"] == {} and not status["schedule"]["too_old"], status)
    for wrong in (("hourly", "03:00", 6, "primary"), ("daily", "24:00", 6, "primary"), ("weekly", "03:00", 7, "primary"),
                  ("daily", "03:00", 6, "external")):
        try:
            tool.set_schedule(tool.load_config(), *wrong)
            check(f"refuses {wrong}", False)
        except tool.BackupError:
            check(f"refuses {wrong}", True)

    tool.create_backup = pretend
    plan("daily", "03:00", since="2026-06-10 10:00")
    check("switching it on at ten doesn't make up for three o'clock", tick("2026-06-10 10:15") == "not due yet")
    check("the next one is tomorrow", shown("2026-06-10 10:15")["next_utc"] == "2026-06-11T01:00:00Z", shown("2026-06-10 10:15"))
    check("nothing a minute before", tick("2026-06-11 02:59") == "not due yet")
    outcome[0] = "2026-06-11 03:00"
    check("at three it makes an Everything backup", tick("2026-06-11 03:00") == "made" and made == [("state", "primary")], made)
    check("only one a day", tick("2026-06-11 03:15") == "already made" and tick("2026-06-12 02:45") == "already made")
    outcome[0] = "2026-06-14 09:20"
    check("switched off for days, it catches up once", tick("2026-06-14 09:20") == "made" and tick("2026-06-14 09:30") == "already made")
    put(here, "2026-06-15 03:05", "core")
    outcome[0] = "2026-06-15 03:15"
    check("a smaller backup by hand doesn't replace it", tick("2026-06-15 03:15") == "made")
    put(here, "2026-06-16 03:05")
    check("an Everything backup by hand does", tick("2026-06-16 03:15") == "already made")
    put(here, "2027-01-01 00:00")
    outcome[0] = "2026-06-17 03:00"
    check("nor does one from a wrong clock", tick("2026-06-17 03:00") == "made")
    for path in here.glob("*20261231*"):
        path.unlink()

    check("not while the device starts", (setattr(tool, "uptime", lambda: 60.0), tick("2026-06-18 03:00"))[1] == "just started")
    tool.uptime = lambda: 9999.0
    write(folder / "game.json", json.dumps({"active": True, "pid": os.getpid()}))
    check("not during a game", tick("2026-06-18 03:00") == "a game is running")
    write(folder / "game.json", json.dumps({"active": False}))
    write(folder / "state/restore-request.json", json.dumps({"state": "running"}))
    check("not during a restore", tick("2026-06-18 03:00") == "a restore is running")
    (folder / "state/restore-request.json").unlink()
    with tool.only_one_backup():
        check("not next to another backup", tick("2026-06-18 03:00") == "another backup is running")
        try:
            real_create(tool.load_config(), "state", "primary", True, False)
            check("nor one by hand next to a planned one", False)
        except tool.BackupBusy:
            check("nor one by hand next to a planned one", True)

    outcome[0] = tool.BackupError("Not enough space on the backup drive: 1 GB free")
    check("a failure is reported", tick("2026-06-18 03:00").startswith("failed"))
    now = shown("2026-06-18 03:01")
    check("with its reason", (now["state"], now["reason"]) == ("failed", "space"), now)
    check("it isn't tried again straight away", tick("2026-06-18 03:15").startswith("the last try failed") and not made)
    outcome[0] = "2026-06-18 09:00"
    check("but after six hours", tick("2026-06-18 09:00") == "made" and shown("2026-06-18 09:01")["state"] == "ok")
    write(folder / "state/auto-backup.json", json.dumps({"state": "running", "tried": at("2026-06-19 03:00")}))
    check("one cut off by switching off counts as failed", tick("2026-06-19 03:30").startswith("the last try failed")
          and shown("2026-06-19 03:31")["reason"] == "interrupted", shown("2026-06-19 03:31"))

    check("not too old after two days", not shown("2026-06-20 09:00")["too_old"])
    check("too old after more than three", shown("2026-06-21 10:00")["too_old"])
    plan("daily", "03:00", since="2026-06-25 10:00")
    check("a plan switched on again gets its chance first", not shown("2026-06-26 10:00")["too_old"]
          and shown("2026-06-29 10:00")["too_old"])
    plan("off", "12:00")
    value = json.loads(config_file.read_text())["schedule"]
    check("switching it off keeps the time", (value["every"], value["time"]) == ("off", "03:00"), value)
    check("without a plan, too old after two weeks", not shown("2026-07-01 09:00")["too_old"] and shown("2026-07-03 09:00")["too_old"])

    print("automatic backups on a USB drive")
    (stick / "bothy-backups").mkdir(parents=True)
    value = {**json.loads(config_file.read_text()), "external_destination": str(stick / "bothy-backups")}
    write(config_file, json.dumps(value))
    plan("weekly", "20:30", 2, "external", since="2026-07-01 21:00")  # Wednesdays
    check("the next one is on that day", shown("2026-07-02 10:00")["next_utc"] == "2026-07-08T18:30:00Z", shown("2026-07-02 10:00"))
    outcome[0] = "2026-07-08 20:30"
    check("it goes to the drive", tick("2026-07-08 20:30") == "made" and made == [("state", "external")], made)
    away = drives / "away"
    stick.rename(away)
    check("a drive in a drawer still counts", tool.last_backup(tool.load_config(), True).get("time") == at("2026-07-08 20:30")
          and not tool.last_backup(tool.load_config(), True)["connected"], tool.last_backup(tool.load_config(), True))
    check("without it, it waits", tick("2026-07-15 20:30") == "the USB drive isn't plugged in" and not made)
    now = shown("2026-07-15 20:31")
    check("and says so", (now["state"], now["reason"]) == ("waiting", "drive-missing"), now)
    check("the age is a warning after ten days", not shown("2026-07-18 20:00")["too_old"] and shown("2026-07-19 20:00")["too_old"])
    away.rename(drives / "BOTHY-USB-sdc1-ABCD-1234")  # plugged in again as another device
    outcome[0] = "2026-07-16 08:15"
    check("plugged in again it is found and gets its backup", tick("2026-07-16 08:15") == "made"
          and "sdc1" in tool.load_config()["external_destination"], tool.load_config())

    print("a real one")
    tool.create_backup = real_create
    tool.STATE_PATHS = tool.STATE_PATHS + (str(folder / "notes"),)
    for path in here.iterdir():
        path.unlink()
    other = put(here, "2020-01-01 00:00", device="other-bothy")
    for day in range(1, 5):
        put(here, f"2020-02-0{day} 00:00")
    plan("daily", "00:00")
    result = tool.run_automatic(tool.load_config())
    check("is made and checked", result.get("made") and result.get("verified") and Path(result["archive"]).is_file(), result)
    check("and remembered", str(here) in json.loads((folder / "state/last-backups.json").read_text())["places"])
    check("keeps this device's newest three", len(tool.own_backups(here)) == 3, tool.own_backups(here))
    check("and leaves another Bothy's alone", other.is_file())
    status = tool.status(tool.load_config())
    check("Home and Settings know it", status["last"]["place"] == "primary" and status["schedule"]["state"] == "ok"
          and time.time() - status["last"]["time"] < 300 and not status["schedule"]["too_old"], status)
    check("the cleared USB drive switches its plan off", '"every"] = "off"' in (REPO / "services/operations/bin/bothy-operations").read_text())
    home_status(tmp, status)
    tool.shutil.disk_usage = lambda path: type("Usage", (), {"free": 0, "total": 1, "used": 1})()
    tool.make_room(here, 1)
    check("making room keeps every device's newest", other.is_file() and len(tool.own_backups(here)) == 1)
    for key in ("BOTHY_BACKUP_CONFIG", "BOTHY_BACKUP_CENTER_STATE", "BOTHY_BACKUP_LOCK", "BOTHY_GAMING_SESSION"):
        os.environ.pop(key)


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
    check("results that a service rewrites during a backup aren't compared at a restore",
          backup.live_file(Path("/var/www/html/system/data/release-manifest.json"))
          and not backup.live_file(Path("/var/www/html/system/index.html")))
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
    automatic(tmp)
    shutil.rmtree(tmp)
    print(f"\n{len(failures)} failed" if failures else "\nall good")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
