#!/usr/bin/env python3
# BOTHY_GAMING_PS1_LAUNCH_FIX_V1_0_1
# BOTHY_GAMING_HUB_V1
"""Native Gaming Mode supervisor.

This root-owned one-shot service closes only the dedicated Bothy Chromium
profile, pauses only services that were already active, launches one allowlisted
emulator as the normal kiosk user, and restores the previous state afterward.
"""
from __future__ import annotations

import json
import os
import pwd
import grp
import shlex
import signal
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

sys.path.insert(0, "/usr/local/lib/bothy")
from gaming_common import (  # noqa: E402
    GamingError,
    build_launch_command,
    json_dump_atomic,
    load_config,
    resolve_game_path,
    utc_now,
)

from gaming_pads import LeaveWatch  # noqa: E402

REQUEST_FILE = Path("/run/bothy-gaming/launch.json")
STATE_FILE = Path("/run/bothy-gaming/session.json")
RESULT_FILE_NAME = "session-result.json"
STOP_REQUESTED = False
CHILD: subprocess.Popen[bytes] | None = None


def log(message: str) -> None:
    print(f"gaming-session {time.strftime('%Y-%m-%dT%H:%M:%S%z')} {message}", flush=True)


def run(command: list[str], timeout: float = 30.0, check: bool = False) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(
        command,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        timeout=timeout,
        check=False,
        env={"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "LANG": "C.UTF-8"},
    )
    if check and result.returncode != 0:
        raise GamingError(result.stdout.strip() or f"Command failed: {shlex.join(command)}")
    return result


def service_active(unit: str) -> bool:
    return run(["/usr/bin/systemctl", "is-active", "--quiet", unit], timeout=5).returncode == 0


def stop_service(unit: str) -> None:
    result = run(["/usr/bin/systemctl", "stop", unit], timeout=30)
    if result.returncode != 0:
        log(f"Could not stop {unit}: {result.stdout.strip()}")


def start_service(unit: str) -> None:
    result = run(["/usr/bin/systemctl", "start", "--no-block", unit], timeout=12)
    if result.returncode != 0:
        log(f"Could not restore {unit}: {result.stdout.strip()}")


def read_proc_args(pid: int) -> list[str]:
    try:
        raw = Path(f"/proc/{pid}/cmdline").read_bytes()
    except OSError:
        return []
    return [item.decode("utf-8", "surrogateescape") for item in raw.split(b"\0") if item]


def _uses_kiosk_profile(args: list[str], profile: Path) -> bool:
    """Return True only for Chromium processes using the dedicated kiosk profile."""
    profile_text = str(profile)
    try:
        resolved_profile = profile.resolve()
    except OSError:
        resolved_profile = profile
    for index, arg in enumerate(args):
        if arg == f"--user-data-dir={profile_text}":
            return True
        if arg == "--user-data-dir" and index + 1 < len(args) and args[index + 1] == profile_text:
            return True
        if arg.startswith("--user-data-dir="):
            value = arg.split("=", 1)[1]
            if value == profile_text:
                return True
            try:
                if Path(value).resolve() == resolved_profile:
                    return True
            except OSError:
                pass
    return False


def _is_chromium_command(args: list[str]) -> bool:
    if not args:
        return False
    name = Path(args[0]).name.lower()
    return name in {"chromium", "chromium-browser"} or name.startswith("chromium")


def _parse_process_listing(output: str, profile: Path) -> list[tuple[int, list[str]]]:
    """Parse `pgrep -a` or `ps -o pid,args` output without trusting shell code."""
    result: list[tuple[int, list[str]]] = []
    for raw_line in output.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        pid_text, separator, command_text = line.partition(" ")
        if not separator or not pid_text.isdigit() or not command_text.strip():
            continue
        try:
            args = shlex.split(command_text, posix=True)
        except ValueError:
            args = command_text.split()
        if _is_chromium_command(args) and _uses_kiosk_profile(args, profile):
            result.append((int(pid_text), args))
    return result


def _listed_kiosk_processes(uid: int, profile: Path) -> list[tuple[int, list[str]]]:
    """Use procps output when Chromium protects direct /proc cmdline reads."""
    result: list[tuple[int, list[str]]] = []
    seen: set[int] = set()
    pgrep = Path("/usr/bin/pgrep")
    if pgrep.is_file():
        for pattern in ("chromium", "chromium-browser"):
            probe = run([str(pgrep), "-a", "-u", str(uid), pattern], timeout=5)
            for pid, args in _parse_process_listing(probe.stdout, profile):
                if pid not in seen:
                    result.append((pid, args))
                    seen.add(pid)
    ps = Path("/usr/bin/ps")
    if not result and ps.is_file():
        probe = run([str(ps), "-ww", "-u", str(uid), "-o", "pid=,args="], timeout=5)
        for pid, args in _parse_process_listing(probe.stdout, profile):
            if pid not in seen:
                result.append((pid, args))
                seen.add(pid)
    return result


def kiosk_processes(uid: int, profile: Path) -> list[tuple[int, list[str]]]:
    result: list[tuple[int, list[str]]] = []
    seen: set[int] = set()

    # Direct /proc reads preserve exact argv boundaries when the kernel allows
    # them. Do not rely on /proc directory ownership: Chromium can deliberately
    # become non-dumpable and make the directory appear root-owned.
    try:
        proc_entries = list(Path("/proc").iterdir())
    except OSError:
        proc_entries = []
    for proc in proc_entries:
        if not proc.name.isdigit():
            continue
        pid = int(proc.name)
        args = read_proc_args(pid)
        if _is_chromium_command(args) and _uses_kiosk_profile(args, profile):
            result.append((pid, args))
            seen.add(pid)

    # On some Chromium/Wayland builds, direct cmdline reads can be hidden
    # while `pgrep -a` still exposes the user's process listing. Merge that
    # bounded, UID-filtered view and validate every command against the exact
    # dedicated profile before accepting it.
    for pid, args in _listed_kiosk_processes(uid, profile):
        if pid not in seen:
            result.append((pid, args))
            seen.add(pid)

    return sorted(result, key=lambda item: item[0])


def capture_kiosk_command(uid: int, profile: Path) -> list[str] | None:
    processes = kiosk_processes(uid, profile)
    for _pid, args in processes:
        if "--kiosk" in args and not any(arg.startswith("--type=") for arg in args):
            return args
    return processes[0][1] if processes else None


def stop_kiosk(uid: int, profile: Path) -> None:
    processes = kiosk_processes(uid, profile)
    if not processes:
        log("No active Chromium kiosk was found.")
        return
    pids = [pid for pid, _args in processes]
    log(f"Stopping dedicated kiosk profile processes: {' '.join(map(str, pids))}")
    for pid in pids:
        try:
            os.kill(pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        remaining = [pid for pid, _args in kiosk_processes(uid, profile)]
        if not remaining:
            break
        time.sleep(0.1)
    for pid, _args in kiosk_processes(uid, profile):
        try:
            os.kill(pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    for name in ("SingletonLock", "SingletonSocket", "SingletonCookie"):
        try:
            (profile / name).unlink()
        except OSError:
            pass


def proc_environment(pid: int) -> dict[str, str]:
    values: dict[str, str] = {}
    try:
        raw = Path(f"/proc/{pid}/environ").read_bytes()
    except OSError:
        return values
    for entry in raw.split(b"\0"):
        if b"=" not in entry:
            continue
        key, value = entry.split(b"=", 1)
        values[key.decode("utf-8", "replace")] = value.decode("utf-8", "surrogateescape")
    return values


def graphical_environment(user: str, uid: int, home: Path) -> dict[str, str]:
    env = {
        "HOME": str(home),
        "USER": user,
        "LOGNAME": user,
        "PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
        "LANG": "C.UTF-8",
        "LC_ALL": "C.UTF-8",
        "XDG_RUNTIME_DIR": f"/run/user/{uid}",
        "DISPLAY": ":0",
        "DBUS_SESSION_BUS_ADDRESS": f"unix:path=/run/user/{uid}/bus",
        "XDG_SESSION_TYPE": "wayland",
        "XDG_CURRENT_DESKTOP": "labwc",
        "XDG_SESSION_DESKTOP": "labwc-pi",
        "DESKTOP_SESSION": "labwc-pi",
        "SDL_VIDEODRIVER": "wayland,x11",
        "GDK_BACKEND": "wayland,x11",
        "QT_QPA_PLATFORM": "wayland;xcb",
    }
    labwc = run(["/usr/bin/pgrep", "-u", str(uid), "-x", "labwc"], timeout=5).stdout.splitlines()
    if labwc:
        inherited = proc_environment(int(labwc[0]))
        for key in (
            "DISPLAY",
            "WAYLAND_DISPLAY",
            "DBUS_SESSION_BUS_ADDRESS",
            "XAUTHORITY",
            "LANG",
            "LC_ALL",
            "XDG_CURRENT_DESKTOP",
            "XDG_SESSION_DESKTOP",
            "DESKTOP_SESSION",
            "PULSE_SERVER",
            "PIPEWIRE_REMOTE",
        ):
            if inherited.get(key):
                env[key] = inherited[key]
    if not env.get("WAYLAND_DISPLAY"):
        runtime = Path(env["XDG_RUNTIME_DIR"])
        for candidate in sorted(runtime.glob("wayland-*")):
            if candidate.is_socket():
                env["WAYLAND_DISPLAY"] = candidate.name
                break
    return env


def write_state(config, group_gid: int, **values: Any) -> None:
    state = {
        "version": 1,
        "active": bool(values.get("active")),
        "phase": values.get("phase", "unknown"),
        "title": values.get("title", ""),
        "system": values.get("system", ""),
        "game_id": values.get("game_id", ""),
        "started_at": values.get("started_at", ""),
        "message": values.get("message", ""),
        "pid": values.get("pid"),
    }
    # The helper makes this folder for root only; the Games service has to get in to see that a game is running.
    folder = STATE_FILE.parent
    folder.mkdir(parents=True, exist_ok=True)
    os.chown(folder, 0, group_gid)
    os.chmod(folder, 0o750)
    json_dump_atomic(STATE_FILE, state, mode=0o640, owner=(0, group_gid))


def signal_handler(_signum: int, _frame: Any) -> None:
    global STOP_REQUESTED
    STOP_REQUESTED = True  # the loop in main() does the rest


def wants_to_leave(watch: LeaveWatch) -> bool:
    try:
        return watch.check()
    except Exception as exc:  # noqa: BLE001 - a controller must never end a game by a fault
        log(f"Controllers can't be read: {exc!r}")
        watch.looked = time.monotonic() + 60
        return False


def emulator_pids(leader: int) -> list[int]:
    """The emulator's processes: everything in the session's process group except runuser, which leads it."""
    found = []
    for entry in Path("/proc").iterdir():
        if not entry.name.isdigit() or int(entry.name) == leader:
            continue
        try:
            fields = (entry / "stat").read_text(encoding="utf-8", errors="replace").rsplit(")", 1)[1].split()
        except (OSError, IndexError):
            continue
        if int(fields[2]) == leader and fields[0] != "Z":
            found.append(int(entry.name))
    return found


def ask_to_quit(leader: int) -> None:
    """One SIGTERM to the emulator itself. Through runuser it would be killed two seconds later, and a second
    signal makes Dolphin drop everything at once: either way a save in progress is lost."""
    pids = emulator_pids(leader)
    for pid in pids or [leader]:
        try:
            os.kill(pid, signal.SIGTERM)
        except ProcessLookupError:
            pass


def trim_logs(folder: Path, keep: int = 30) -> None:
    """Keep the newest session logs: RetroArch writes a lot, and a log is only useful for a while."""
    for old in sorted(folder.glob("session-*.log"))[:-keep]:
        try:
            old.unlink()
        except OSError:
            pass


def user_command(user: str, env: dict[str, str], command: list[str]) -> list[str]:
    args = ["/usr/sbin/runuser", "-u", user, "--", "/usr/bin/env"]
    args.extend(f"{key}={value}" for key, value in env.items())
    args.extend(command)
    return args


def return_kiosk_command(captured: list[str] | None, gaming_url: str) -> list[str] | None:
    if not captured:
        return None
    result = list(captured)
    replaced = False
    for index, item in enumerate(result):
        if item.startswith(("http://", "https://")):
            result[index] = gaming_url
            replaced = True
    if not replaced:
        result.append(gaming_url)
    return result


def _schedule_restart_helper() -> bool:
    restart = Path("/usr/local/bin/bothy-restart-kiosk")
    if not restart.is_file():
        return False
    unit = f"bothy-kiosk-restart-after-gaming-{int(time.time())}-{os.getpid()}"
    result = run(
        [
            "/usr/bin/systemd-run",
            "--quiet",
            "--collect",
            "--no-block",
            f"--unit={unit}",
            "--description=Bothy kiosk recovery after Gaming Mode",
            str(restart),
            "--delay",
            "0",
        ],
        timeout=20,
    )
    if result.returncode != 0:
        log(f"Could not schedule the standard kiosk restart helper: {result.stdout.strip()}")
        return False
    return True


def launch_kiosk(user: str, group: str, home: Path, env: dict[str, str], captured: list[str] | None) -> None:
    command = return_kiosk_command(captured, "http://127.0.0.1/gaming/?returned=1")
    if not command:
        log("No kiosk command was captured; using the standard kiosk restart helper.")
        if not _schedule_restart_helper():
            log("No kiosk command or restart helper is available.")
        return
    unit = f"bothy-kiosk-return-{int(time.time())}-{os.getpid()}"
    args = [
        "/usr/bin/systemd-run",
        "--quiet",
        "--collect",
        "--service-type=exec",
        f"--unit={unit}",
        "--description=Bothy kiosk return from Gaming Mode",
        f"--uid={user}",
        f"--gid={group}",
        f"--working-directory={home}",
        "--property=KillMode=mixed",
        "--property=TimeoutStopSec=10s",
    ]
    for key in (
        "HOME",
        "USER",
        "LOGNAME",
        "PATH",
        "LANG",
        "LC_ALL",
        "XDG_RUNTIME_DIR",
        "WAYLAND_DISPLAY",
        "DISPLAY",
        "DBUS_SESSION_BUS_ADDRESS",
        "XAUTHORITY",
        "XDG_SESSION_TYPE",
        "XDG_CURRENT_DESKTOP",
        "XDG_SESSION_DESKTOP",
        "DESKTOP_SESSION",
    ):
        if env.get(key):
            args.append(f"--setenv={key}={env[key]}")
    args.extend(command)
    result = run(args, timeout=20)
    if result.returncode != 0:
        log(f"Direct kiosk return failed: {result.stdout.strip()}")
        _schedule_restart_helper()


def main() -> int:
    global CHILD, STOP_REQUESTED
    if os.geteuid() != 0:
        print("Gaming session supervisor must run as root", file=sys.stderr)
        return 1
    config = load_config()
    user_entry = pwd.getpwnam(config.user)
    user = config.user
    uid, gid = user_entry.pw_uid, user_entry.pw_gid
    group = grp.getgrgid(gid).gr_name
    home = Path(user_entry.pw_dir)
    gaming_gid = grp.getgrnam("bothy-gaming").gr_gid
    request: dict[str, Any]
    try:
        request = json.loads(REQUEST_FILE.read_text(encoding="utf-8"))
        if not isinstance(request, dict) or request.get("version") != 1:
            raise GamingError("Gaming launch request is invalid")
    except (OSError, json.JSONDecodeError) as exc:
        log(f"Cannot read launch request: {exc}")
        return 1
    try:
        REQUEST_FILE.unlink()
    except OSError:
        pass

    signal.signal(signal.SIGTERM, signal_handler)
    signal.signal(signal.SIGINT, signal_handler)

    mode = str(request.get("mode") or "")
    title = str(request.get("title") or "Gaming session")[:200]
    system = str(request.get("system") or "")
    game_id = str(request.get("game_id") or "")
    try:
        delay = float(request.get("delay_seconds") or 1.4)
    except (TypeError, ValueError):
        delay = 1.4
    delay = min(5.0, max(0.5, delay))

    profile = home / ".config/bothy-kiosk/chromium-profile"
    captured_kiosk = capture_kiosk_command(uid, profile)
    env = graphical_environment(user, uid, home)
    active_services = [unit for unit in config.stop_services if service_active(unit)]
    started_at = utc_now()
    monotonic_start = time.monotonic()
    returncode = 1
    error = ""
    engine_info: dict[str, Any] = {}
    log_path = config.log_root / f"session-{time.strftime('%Y%m%dT%H%M%SZ', time.gmtime())}.log"
    log_path.parent.mkdir(parents=True, exist_ok=True)
    trim_logs(log_path.parent)

    write_state(config, gaming_gid, active=True, phase="scheduled", title=title, system=system, game_id=game_id, started_at=started_at, message="Gaming Mode is starting")
    try:
        time.sleep(delay)
        if STOP_REQUESTED:
            raise GamingError("Gaming session was cancelled before launch")
        if mode == "menu":
            command, extra_env, engine_info = build_launch_command(config, "nes", Path("/dev/null"), mode="menu")
        elif mode == "game":
            rom = resolve_game_path(config, system, str(request.get("relpath") or ""))
            command, extra_env, engine_info = build_launch_command(config, system, rom)
        else:
            raise GamingError("Unknown gaming session mode")

        for unit in active_services:
            log(f"Pausing active service: {unit}")
            stop_service(unit)
        if config.close_kiosk:
            stop_kiosk(uid, profile)

        if STOP_REQUESTED:
            raise GamingError("Gaming session was cancelled before launch")
        env.update(extra_env)
        write_state(config, gaming_gid, active=True, phase="launching", title=title, system=system, game_id=game_id, started_at=started_at, message=engine_info.get("name", "Launching emulator"))
        log(f"Launching as {user}: {shlex.join(command)}")
        with log_path.open("ab", buffering=0) as output:
            output.write((f"# Bothy Gaming session\n# Started: {started_at}\n# Command: {shlex.join(command)}\n\n").encode())
            CHILD = subprocess.Popen(
                user_command(user, env, command),
                stdin=subprocess.DEVNULL,
                stdout=output,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
            write_state(config, gaming_gid, active=True, phase="running", title=title, system=system, game_id=game_id, started_at=started_at, message=engine_info.get("name", "Running"), pid=CHILD.pid)
            watch = LeaveWatch()
            while CHILD.poll() is None:
                if not STOP_REQUESTED and wants_to_leave(watch):
                    log("Select and Start were held on a controller: closing the game")
                    STOP_REQUESTED = True
                if STOP_REQUESTED:
                    ask_to_quit(CHILD.pid)
                    deadline = time.monotonic() + 12
                    while CHILD.poll() is None and time.monotonic() < deadline:
                        time.sleep(0.1)
                    if CHILD.poll() is None:
                        try:
                            os.killpg(CHILD.pid, signal.SIGKILL)
                        except ProcessLookupError:
                            pass
                time.sleep(0.15)
            returncode = int(CHILD.returncode or 0)
    except Exception as exc:  # noqa: BLE001 - supervisor boundary
        error = str(exc)
        log(f"Session error: {error}")
        returncode = 1
    finally:
        CHILD = None
        ended_at = utc_now()
        duration = max(0, int(time.monotonic() - monotonic_start))
        result = {
            "version": 1,
            "game_id": game_id,
            "system": system,
            "title": title,
            "engine": engine_info.get("kind", ""),
            "engine_name": engine_info.get("name", ""),
            "started_at": started_at,
            "ended_at": ended_at,
            "duration_seconds": duration,
            "returncode": returncode,
            "stopped": STOP_REQUESTED,
            "error": error,
            "log": str(log_path),
        }
        try:
            json_dump_atomic(config.metadata_root / RESULT_FILE_NAME, result, mode=0o600, owner=(uid, gid))
        except Exception as exc:  # noqa: BLE001
            log(f"Could not write session result: {exc}")
        try:
            os.chown(log_path, uid, gid)
            os.chmod(log_path, 0o600)
        except OSError:
            pass
        for unit in active_services:
            log(f"Restoring previously active service: {unit}")
            start_service(unit)
        if config.close_kiosk:
            launch_kiosk(user, group, home, env, captured_kiosk)
        write_state(config, gaming_gid, active=False, phase="idle", title="", system="", game_id="", started_at="", message="Gaming Mode is idle")
        log(f"Gaming session finished with code {returncode} after {duration}s")
    # Emulator failures are recorded in session-result.json; cleanup and kiosk return
    # succeeded, so do not leave the one-shot systemd unit in a failed state.
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
