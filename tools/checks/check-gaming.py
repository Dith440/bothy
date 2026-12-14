#!/usr/bin/env python3
"""Games: saves end up in Bothy's folders, a game is stopped gently, and every game added shows up.

Runs the real service code on made-up files in a temporary folder; no emulator is needed.
"""
import importlib.util
import json
import os
import pathlib
import pwd
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

sys.dont_write_bytecode = True
ROOT = pathlib.Path(__file__).resolve().parents[2]
TMP = pathlib.Path(tempfile.mkdtemp(prefix="bothy-gaming-check-"))
DATA, HOME, USB = TMP / "gaming", TMP / "home", TMP / "usb"
os.environ.update(BOTHY_CONTENT=str(TMP), BOTHY_HOME=str(HOME), BOTHY_USER=pwd.getpwuid(os.getuid()).pw_name,
                  BOTHY_GATEWAY_TOKEN="check-token", BOTHY_CONF=str(TMP / "none.conf"))
HERE = [str(ROOT / "services/gaming"), str(ROOT / "services/common")]
sys.path[:0] = HERE
import gaming_common as common  # noqa: E402
sys.path[:0] = HERE  # gaming_common puts the installed Bothy's folder first
import gaming_server as server  # noqa: E402
for module in (common, server):
    assert pathlib.Path(module.__file__).parent == ROOT / "services/gaming", module.__file__

failures = 0


def check(name, good, detail=""):
    global failures
    failures += not good
    print(("ok    " if good else "FAIL  ") + name + (f": {detail}" if not good else ""))


def put(path, data=b"x"):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return path


def titles(config, system):
    conn = common.connect_db(config)
    rows = [row[0] for row in conn.execute("SELECT title FROM games WHERE system=? AND missing=0 ORDER BY title", (system,))]
    conn.close()
    return rows


def saves(config):
    """RetroArch's own folders are in the home folder; Bothy's backup and BIOS import use /data/gaming."""
    own = HOME / ".config/retroarch"
    put(own / "saves/Snes9x/Old Game.srm", b"old save")
    put(own / "saves/Snes9x/Both.srm", b"from retroarch")
    put(DATA / "saves/Snes9x/Both.srm", b"already here")
    cfg = put(config.config_root / "retroarch.cfg", (
        'video_driver = "gl"\nsavefile_directory = "~/.config/retroarch/saves"\nsavestate_directory = "/mnt/my-states"\n'
        'system_directory = "~/.config/retroarch/system"\nautosave_interval = "0"\n').encode())
    common.prepare_retroarch(config)
    text = cfg.read_text()
    check("saves go to Bothy's folder", f'savefile_directory = "{DATA}/saves"' in text, text)
    check("BIOS files come from Bothy's folder", f'system_directory = "{DATA}/bios"' in text, text)
    check("a folder someone chose stays", 'savestate_directory = "/mnt/my-states"' in text, text)
    check("other settings stay", 'video_driver = "gl"' in text, text)
    check("in-game saves are written while playing", 'autosave_interval = "10"' in text, text)
    check("earlier saves come along", (DATA / "saves/Snes9x/Old Game.srm").read_bytes() == b"old save")
    check("no save is overwritten", (DATA / "saves/Snes9x/Both.srm").read_bytes() == b"already here")
    check("RetroArch's own copy stays", (own / "saves/Snes9x/Old Game.srm").is_file())
    check("nothing to do the second time", common.prepare_retroarch(config) == [])
    cfg.write_text(text.replace('autosave_interval = "10"', 'autosave_interval = "0"'))
    common.prepare_retroarch(config)
    check("autosave switched off by hand stays off", 'autosave_interval = "0"' in cfg.read_text())
    cfg.unlink()
    common.prepare_retroarch(config)
    check("a new Bothy starts with the right folders", f'savefile_directory = "{DATA}/saves"' in cfg.read_text())


def stopping():
    """One signal, to the emulator itself, with time to save."""
    spec = importlib.util.spec_from_file_location("gaming_session", ROOT / "services/gaming/gaming_session.py")
    session = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(session)
    check("Dolphin doesn't wait for an answer when stopped", "Dolphin.Interface.ConfirmStop=False" in
          pathlib.Path(common.__file__).read_text())
    # The helper runs with umask 077 and makes the folder first.
    session.STATE_FILE, owners = TMP / "run/session.json", {}
    old, real = os.umask(0o077), os.chown
    session.STATE_FILE.parent.mkdir()
    os.chown = lambda path, uid, gid, **_: owners.update({pathlib.Path(path).name.split(".new")[0]: (uid, gid)})
    try:
        session.write_state(None, 4242, active=True, phase="running", title="X")
    finally:
        os.chown = real
        os.umask(old)
    modes = [oct(path.stat().st_mode & 0o777) for path in (session.STATE_FILE.parent, session.STATE_FILE)]
    check("the Games service can see that a game is running", modes == ["0o750", "0o640"] and
          owners == {"run": (0, 4242), "session.json": (0, 4242)} and common.session_state(session.STATE_FILE)["active"],
          (modes, owners))
    game = put(TMP / "emulator.py", b"""import signal, sys, time
count = 0
def quit(*_):
    global count
    count += 1
signal.signal(signal.SIGTERM, quit)
open(sys.argv[1] + ".up", "w").close()
while not count:
    time.sleep(.05)
end = time.time() + 3.5
while time.time() < end:
    time.sleep(.05)
open(sys.argv[1], "w").write(str(count))
""")
    saved = TMP / "saved"
    os.chmod(TMP, 0o755)
    command = session.user_command(pwd.getpwuid(os.getuid()).pw_name, {"PATH": os.environ["PATH"]},
                                   [sys.executable, str(game), str(saved)])
    if not os.path.exists(command[0]) or subprocess.run([*command[:4], "true"], capture_output=True).returncode:
        # runuser needs root. This does what it does: wait for the program in the same process group, and on
        # SIGTERM pass it on and kill the program two seconds later.
        command = [sys.executable, str(put(TMP / "runuser.py", b"""import signal, subprocess, sys, time
child = subprocess.Popen(sys.argv[sys.argv.index("--") + 1:])
def quit(*_):
    child.terminate()
    time.sleep(2)
    child.kill()
signal.signal(signal.SIGTERM, quit)
sys.exit(child.wait())
""")), *command[1:]]
    child = subprocess.Popen(command, start_new_session=True)
    for _ in range(100):
        if pathlib.Path(str(saved) + ".up").exists():
            break
        time.sleep(.05)
    session.ask_to_quit(child.pid)
    try:
        child.wait(12)
    except subprocess.TimeoutExpired:
        os.killpg(child.pid, signal.SIGKILL)
    check("a stopped game gets one signal and time to save", saved.is_file() and saved.read_text() == "1",
          saved.read_text() if saved.is_file() else "killed before it could save")


def library(config):
    put(config.rom_root / "snes/Dr. Example (USA).sfc")
    for disc in "12":
        put(config.rom_root / f"psx/Long Game (Disc {disc}).cue", f'FILE "Long Game (Disc {disc}).bin" BINARY'.encode())
        put(config.rom_root / f"psx/Listed (Disc {disc}).chd")
    put(config.rom_root / "psx/Listed.m3u", b"Listed (Disc 1).chd\r\nlisted (disc 2).chd\r\n")
    put(config.rom_root / "megadrive/Example.32x")
    common.scan_library(config)
    check("discs have their number, a disc list is one game",
          titles(config, "psx") == ["Listed", "Long Game (Disc 1)", "Long Game (Disc 2)"], titles(config, "psx"))
    check("dots in names stay", titles(config, "snes") == ["Dr. Example"], titles(config, "snes"))

    cores = {name: pathlib.Path("/x") / name for name in ("genesis_plus_gx_libretro.so", "picodrive_libretro.so")}
    common.core_paths, which = (lambda: cores), common.shutil.which
    common.shutil.which = lambda name, *a, **k: "/usr/bin/retroarch" if name == "retroarch" else which(name, *a, **k)
    engine = lambda ext: common.game_engine(common.detect_engines(config), "megadrive", ext)  # noqa: E731
    check("32X games use PicoDrive, others don't", (engine(".32x")["core"], engine(".md")["core"]) ==
          ("/x/picodrive_libretro.so", "/x/genesis_plus_gx_libretro.so"), (engine(".32x"), engine(".md")))
    del cores["picodrive_libretro.so"]
    check("without PicoDrive a 32X game isn't offered", not engine(".32x")["available"])

    errors = []
    threading.excepthook = lambda args: errors.append(args.exc_value)
    server.launch_job("scan", "long", lambda job: time.sleep(1))
    put(config.rom_root / "nes/Late.nes")
    server.scan_soon(config, .2)
    time.sleep(2.2)
    check("a game added during a scan shows up", titles(config, "nes") == ["Late"] and not errors, errors)


def usb(config):
    put(USB / "Racer.cue", b'FILE "Racer.bin" BINARY\r\n  TRACK 01 MODE2/2352\r\nFILE "RACER (Track 2).BIN" BINARY')
    put(USB / "Racer.bin", b"one" * 100)
    put(USB / "Racer (Track 2).bin", b"two" * 100)
    put(USB / "Broken.cue", b'FILE "Gone.bin" BINARY')
    put(TMP / "secret.bin")
    put(USB / "Evil.cue", b'FILE "../secret.bin" BINARY')
    (USB / "Link.bin").symlink_to(TMP / "secret.bin")
    put(USB / "Evil2.cue", b'FILE "Link.bin" BINARY')
    server.find_mounts = lambda _config: [{"id": "0" * 16, "target": str(USB), "label": "STICK"}]
    listed = {item["name"]: item["size"] for item in server.usb_candidates(config, "0" * 16, "all")}
    check("the USB list shows the game, not its tracks", "Racer.cue" in listed and "Racer.bin" not in listed and
          listed["Racer.cue"] > 600, listed)

    def add(name, system="psx"):
        return server.import_items(config, "job", "0" * 16, [{"path": name, "system": system}])
    add("Racer.cue")
    folder = config.rom_root / "psx"
    check("a .cue brings its tracks", (folder / "Racer.bin").is_file() and (folder / "Racer (Track 2).bin").is_file(),
          sorted(p.name for p in folder.iterdir()))
    add("Racer.cue")
    check("adding it again makes no copies", not list(folder.glob("Racer (2)*")))
    for name, why in (("Broken.cue", "missing"), ("Evil.cue", ""), ("Evil2.cue", "outside")):
        try:
            add(name)
            check(f"{name} is refused", False)
        except common.GamingError as exc:
            check(f"{name} is refused", why in str(exc) and not (folder / name).exists(), exc)
    check("nothing from outside the stick was copied", not list(folder.glob("*secret*")) and not (folder / "Link.bin").exists())


def results(config):
    conn = common.connect_db(config)
    game = conn.execute("SELECT id FROM games LIMIT 1").fetchone()[0]

    def finish(**result):
        put(config.metadata_root / "session-result.json", json.dumps({"game_id": game, "title": "X", **result}).encode())
        server.consume_session_result(config)
        plays = conn.execute("SELECT play_count FROM games WHERE id=?", (game,)).fetchone()[0]
        return plays, json.loads(common.get_setting(conn, "last_session"))["result"]
    check("a failed start is reported and not counted", finish(duration_seconds=2, returncode=1) == (0, "failed_start"))
    check("a stopped game counts and isn't a fault", finish(duration_seconds=90, returncode=-15, stopped=True) == (1, "stopped"))
    check("a finished game counts", finish(duration_seconds=90, returncode=0) == (2, "ok"))
    conn.close()


def stop_from_elsewhere(config):
    calls = []
    server.helper_request = lambda command, args=None, timeout=0: calls.append(command) or {"ok": True}
    api = server.GamingServer(("127.0.0.1", 0), config)
    threading.Thread(target=api.serve_forever, daemon=True).start()

    def post(headers):
        request = urllib.request.Request(f"http://127.0.0.1:{api.server_port}/api/stop", b"{}", headers)
        try:
            return urllib.request.urlopen(request, timeout=5).status
        except urllib.error.HTTPError as exc:
            return exc.code
    phone = {"X-Bothy-Proxy": "gaming-v1", "X-Bothy-Client-IP": "192.168.1.5"}
    check("another device can't stop a game without the PIN", post(phone) == 403 and not calls)
    check("a wrong gateway token neither", post({**phone, "X-Bothy-Gateway": "wrong"}) == 403 and not calls)
    check("through the Settings gateway it can", post({"X-Bothy-Gateway": "check-token"}) == 200 and calls == ["stop"], calls)
    gateway = (ROOT / "services/api-gateway/bothy-api-gateway.py").read_text()
    check("the gateway has the route", '"/api/gaming/stop": Route("POST"' in gateway)
    api.shutdown()


try:
    config = common.load_config(put(TMP / "gaming.json", json.dumps({"data_root": str(DATA), "rom_root": str(DATA / "roms")}).encode()))
    common.ensure_layout(config)
    common.self_test()
    saves(config)
    stopping()
    library(config)
    usb(config)
    results(config)
    stop_from_elsewhere(config)
finally:
    shutil.rmtree(TMP, ignore_errors=True)
print("Games:", f"{failures} problem(s)" if failures else "all good")
sys.exit(bool(failures))
