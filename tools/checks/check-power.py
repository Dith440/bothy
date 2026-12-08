#!/usr/bin/env python3
"""Power profiles: services are switched off without deleting their unit files, apps that are off stay off, and the
profiles that slow the CPU down work on a Raspberry Pi 5, which doesn't go below 1500 MHz.

Bothy's units are links in /etc/systemd/system, and `systemctl disable` deletes such a link. This runs the profile
code on a folder of such links, with a stand-in for systemctl that does the same.

    python3 tools/checks/check-power.py
"""
import importlib.util
import os
import subprocess
import sys
import tempfile
from importlib.machinery import SourceFileLoader
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
sys.path.insert(0, str(REPO / "services/common"))
import bothy_apps  # noqa: E402

loader = SourceFileLoader("bothy_power", str(REPO / "services/power/bin/bothy-power"))
power = importlib.util.module_from_spec(importlib.util.spec_from_loader("bothy_power", loader))
loader.exec_module(power)


class Systemctl:
    def __init__(self, units):
        self.units, self.active = Path(units), set()

    def link(self, unit):
        return self.units / "multi-user.target.wants" / unit

    def run(self, cmd, timeout=0):
        _, verb, *rest = cmd
        unit = rest[-1] if rest else ""
        there = os.path.lexists(self.units / unit)
        if verb == "show":
            return 0, "loaded" if there else "not-found", ""
        if verb == "is-active":
            return 0, "active" if unit in self.active else "inactive", ""
        if verb == "is-enabled":
            return 0, "enabled" if os.path.lexists(self.link(unit)) else "linked", ""
        if verb == "daemon-reload":
            return 0, "", ""
        if not there:
            return 1, "", f"Unit {unit} not found."
        if verb == "enable" and not os.path.lexists(self.link(unit)):
            self.link(unit).symlink_to(self.units / unit)
        if verb == "disable":
            self.link(unit).unlink(missing_ok=True)
            (self.units / unit).unlink()
        if verb == "start" or (verb == "enable" and "--now" in rest):
            self.active.add(unit)
        if verb == "stop" or (verb == "disable" and "--now" in rest):
            self.active.discard(unit)
        return 0, "", ""


def device(tmp, lowest, highest):
    """A pretend device: its units, its CPU and its saved profile."""
    release, units, cpu = Path(tmp, "release"), Path(tmp, "units"), Path(tmp, "cpu/cpu0/cpufreq")
    for folder in (release, units / "multi-user.target.wants", cpu):
        folder.mkdir(parents=True)
    for unit in power.ALL_UNITS:
        (release / unit).write_text("[Service]\n")
        (units / unit).symlink_to(release / unit)
    for name, value in (("cpuinfo_min_freq", lowest), ("cpuinfo_max_freq", highest), ("scaling_max_freq", highest),
                        ("scaling_cur_freq", lowest), ("scaling_governor", "schedutil"),
                        ("scaling_available_governors", "powersave schedutil")):
        (cpu / name).write_text(f"{value}\n")
    system = Systemctl(units)
    bothy_apps.UNIT_DIR = str(units)
    bothy_apps._systemctl = lambda *args: subprocess.CompletedProcess(args, *system.run(["systemctl", *args]))
    power.run, power.NEEDS, power.require_root = system.run, {}, lambda: None
    power.CPU_ROOT, power.STATE_DIR, power.STATE_PATH = Path(tmp, "cpu"), Path(tmp, "state"), Path(tmp, "state/state.json")
    return system


def main():
    failed = 0

    def report(ok, text):
        nonlocal failed
        failed += not ok
        print(("  ok    " if ok else "  FAIL  ") + text)

    for name, lowest, highest, apps_off in (("Pi 4", 600000, 1800000, ""), ("Pi 5", 1500000, 2400000, ""),
                                            ("Pi 5", 1500000, 2400000, "ask translate vault")):
        os.environ[bothy_apps.KEY] = apps_off
        kept_off = {unit for app in apps_off.split() for unit in bothy_apps.APPS[app][2]}
        print(f"{name}, " + (f"switched off: {apps_off}" if apps_off else "all apps on"))
        with tempfile.TemporaryDirectory() as tmp:
            system = device(tmp, lowest, highest)
            for profile in ("full", "balanced", "cool", "mesh", "maps", "full", "balanced"):
                try:
                    power.apply_profile(profile)
                    status, problem = power.status_payload(), ""
                except power.PowerError as exc:
                    status, problem = {}, str(exc)
                on = set(power.desired_units(power.PROFILE_PLAN[profile]["on"])) - kept_off
                boot = {unit for unit in power.ALL_UNITS if os.path.lexists(system.link(unit))}
                gone = [unit for unit in power.ALL_UNITS if not (system.units / unit).exists()]
                shown = (status.get("selected_profile"), status.get("inferred_profile"), status.get("drift"))
                report(not gone and not problem and system.active == on and boot == on and shown == (profile, profile, False),
                       f"{profile}: {len(system.active)} units on, {len(boot)} at boot, {len(on)} expected; shown as {shown[1]}"
                       + (f"; deleted: {' '.join(gone)}" if gone else "") + (f"; {problem}" if problem else ""))
            try:
                power.apply_ai(True)
                refused = False
            except power.PowerError:
                refused = True
            report(refused == ("ask" in apps_off), "AI on is " + ("refused" if refused else "done"))
            power.apply_ai(False)
            before = set(system.active)
            bothy_apps.apply([*apps_off.split(), "media"], set(power.ALL_UNITS), ["media"])
            report(system.active == before - {"bothy-media-api.service"}, "switching Media off leaves the other services alone")
    return failed


if __name__ == "__main__":
    sys.exit(main())
