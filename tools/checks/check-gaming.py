#!/usr/bin/env python3
"""Games: saves end up in Bothy's folders, a game is stopped gently, every game added shows up, and deleting one
takes its own files and nothing else.

Runs the real service code on made-up files in a temporary folder; no emulator is needed.
"""
import importlib.util
import json
import os
import pathlib
import pwd
import re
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


# What the kernel says about an Xbox 360 controller, a PlayStation 4 one with its touchpad and motion sensors, an old
# joystick, and a keyboard.
XBOX = """I: Bus=0003 Vendor=045e Product=028e Version=0114
N: Name="Microsoft X-Box 360 pad"
H: Handlers=event8 js0
B: KEY=7cdb000000000000 0 0 0 0
B: ABS=3003f
"""
SONY = """I: Bus=0003 Vendor=054c Product=09cc Version=8111
N: Name="Wireless Controller"
H: Handlers=event9 js1
B: KEY=7fdb000000000000 0 0 0 0
B: ABS=3003f

I: Bus=0003 Vendor=054c Product=09cc Version=8111
N: Name="Wireless Controller Touchpad"
H: Handlers=event10 mouse3
B: KEY=2420 10000 0 0 0 0
B: ABS=260800000000003

I: Bus=0003 Vendor=054c Product=09cc Version=8111
N: Name="Wireless Controller Motion Sensors"
H: Handlers=event11 js2
B: ABS=3f
"""
OTHERS = """I: Bus=0003 Vendor=1234 Product=0001 Version=0110
N: Name="Old Joystick"
H: Handlers=event12 js3
B: KEY=fff00000000 0 0 0 0
B: ABS=3

I: Bus=0003 Vendor=1234 Product=0002 Version=0110
N: Name="Keyboard"
H: Handlers=sysrq kbd event13
B: KEY=1000000000007 ff9f207ac14057ff febeffdfffefffff fffffffffffffffe
"""


def controllers(config):
    """Each controller gets the right buttons in RetroArch and Dolphin, and Select + Start leaves a game."""
    pads = common.gaming_pads
    pads.DEVICES = TMP / "devices"
    real, pads.sdl_lookup = pads.sdl_lookup, lambda guid: ""

    def plug(*blocks):
        pads.DEVICES.write_text("\n".join(blocks))

    def values(path):
        return dict(line.split(" = ", 1) for line in path.read_text().splitlines() if " = " in line)

    plug(XBOX, SONY, OTHERS)
    seen = common.detect_controllers()
    check("only real controllers are listed", [item["name"] for item in seen] ==
          ["Microsoft X-Box 360 pad", "Wireless Controller", "Old Joystick"], seen)
    check("one Bothy can't set up says so", [item["ready"] for item in seen] == [True, True, False], seen)

    common.prepare_controllers(config)
    folder = config.config_root / "autoconfig/udev"
    xbox, sony = folder / "Bothy Microsoft X-Box 360 pad 045e-028e.cfg", folder / "Bothy Wireless Controller 054c-09cc.cfg"
    check("a profile per controller", sorted(folder.iterdir()) == [xbox, sony], list(folder.iterdir()))
    want = {"input_vendor_id": "1118", "input_b_btn": "0", "input_a_btn": "1", "input_y_btn": "2", "input_x_btn": "3",
            "input_select_btn": "6", "input_start_btn": "7", "input_l3_btn": "9", "input_l2_axis": "+2", "input_r2_axis": "+5",
            "input_up_btn": "h0up", "input_right_btn": "h0right", "input_l_x_plus_axis": "+0", "input_r_y_minus_axis": "-4"}
    got = {key: value.strip('"') for key, value in values(xbox).items()}
    check("Xbox buttons in RetroArch", {key: got.get(key) for key in want} == want, got)
    got = {key: value.strip('"') for key, value in values(sony).items()}
    check("PlayStation buttons in RetroArch", (got["input_x_btn"], got["input_y_btn"]) == ("2", "3"), got)

    dolphin = config.config_root / "dolphin-user/Config/GCPadNew.ini"
    text = dolphin.read_text()
    check("the controller joins the keys in Dolphin", "Buttons/A = `X` | `evdev/0/Microsoft X-Box 360 pad:Button 0`\n" in text and
          "Triggers/L = `Q` | `evdev/0/Microsoft X-Box 360 pad:Full Axis 2+`" in text and
          "D-Pad/Up = `T` | `evdev/0/Microsoft X-Box 360 pad:Axis 7-`" in text, text)
    check("a second player gets the second controller", "[GCPad2]\nButtons/A = `evdev/0/Wireless Controller:Button 0`" in text, text)
    common.prepare_controllers(config)
    check("the same again changes nothing", dolphin.read_text() == text)
    plug(SONY)
    common.prepare_controllers(config)
    first = dolphin.read_text().split("[GCPad2]")[0]
    check("another controller takes over", "Buttons/A = `X` | `evdev/0/Wireless Controller:Button 0`\n" in first and "X-Box" not in first, first)
    dolphin.write_text("[GCPad1]\nDevice = SDL/0/My Pad\nButtons/A = `Button E`\n[GCPad2]\nDevice = evdev/0/iqs550\n")
    common.prepare_controllers(config)
    check("a controller set up in Dolphin stays", "Buttons/A = `Button E`\n" in dolphin.read_text() and "Wireless" not in dolphin.read_text())
    mine = xbox.read_text().replace(pads.MARK + "\n", "").replace('input_a_btn = "1"', 'input_a_btn = "5"')
    xbox.write_text(mine)
    plug(XBOX)
    common.prepare_controllers(config)
    check("a profile someone changed stays", xbox.read_text() == mine)

    # SDL knows this one better than the kernel's rules: an old joystick with its own order.
    pads.sdl_lookup = lambda guid: "id,Old,a:b2,b:b1,x:b3,y:b0,back:b8,start:b9,leftx:a0,lefty:a1,dpup:-a1,lefttrigger:b6,platform:Linux,"
    plug(OTHERS)
    old = pads.connected()[0]
    got = dict(re.findall(r'(\w+) = "(.*)"', pads.retroarch_profile(old, pads.mapping(old))))
    check("a joystick from SDL's list", (got["input_b_btn"], got["input_select_btn"], got["input_up_axis"], got["input_l_y_plus_axis"]) ==
          ("2", "8", "-1", "+1"), got)
    check("SDL's number for a controller", old.guid == "03000000341200000100000010010000", old.guid)

    pads.sdl_lookup = lambda guid: ""
    plug(XBOX)
    held = set()
    old_pressed, pads.pressed = pads.pressed, lambda path: held if path == "/dev/input/event8" else set()
    watch = pads.LeaveWatch()
    steps = []
    for now, buttons in ((0, {0x13a}), (5, {0x13a, 0x13b}), (6.5, {0x13a, 0x13b}), (6.8, {0x13b}), (7, {0x13a, 0x13b}),
                         (8.9, {0x13a, 0x13b}), (9.1, {0x13a, 0x13b, 0x130})):
        held = buttons
        steps.append(watch.check(now))
    check("Select + Start for two seconds leaves the game, less doesn't", steps == [False] * 6 + [True], steps)
    pads.pressed, pads.sdl_lookup = old_pressed, real
    pads.DEVICES = TMP / "no-devices"
    shutil.rmtree(config.config_root / "dolphin-user")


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


def refused(call, *args):
    try:
        call(*args)
    except common.GamingError as exc:
        return str(exc)
    return ""


def deleting(config):
    folder, conn = config.rom_root / "psx", common.connect_db(config)
    put(folder / "Set/Alone.cue", b'FILE "Alone.bin" BINARY\nFILE "Shared.bin" BINARY\nFILE "notes.txt" BINARY')
    put(folder / "Set/Other.cue", b'FILE "Shared.bin" BINARY')
    put(folder / "Single/Only.chd")
    for name in ("Alone.bin", "Shared.bin", "notes.txt"):
        put(folder / "Set" / name)
    outside = put(config.rom_root / "snes/Keep.sfc")
    (folder / "Set/Trick.bin").symlink_to(outside)
    put(folder / "Set/Trick.cue", b'FILE "Trick.bin" BINARY\nFILE "../../snes/Keep.sfc" BINARY')
    save = put(config.saves_root / "PCSX-ReARMed/Alone.srm", b"save")
    common.scan_library(config)

    def ident(title):
        row = conn.execute("SELECT id FROM games WHERE title=? AND missing=0", (title,)).fetchone()
        return row[0] if row else ""
    names = lambda: {path.name for path in folder.rglob("*") if path.is_file() or path.is_symlink()}  # noqa: E731
    alone = ident("Alone")
    conn.execute("UPDATE games SET play_count=3 WHERE id=?", (alone,))

    server.session_state = lambda: {"active": True}
    check("nothing is deleted while a game runs", "running" in refused(server.delete_game, config, alone) and "Alone.cue" in names())
    server.session_state = lambda: {"active": False}

    rename, calls = os.rename, []

    def failing(old, new):
        calls.append(old)
        if len(calls) == 2:
            raise PermissionError(13, "Permission denied")
        rename(old, new)
    os.rename, before = failing, names()
    try:
        message = refused(server.delete_game, config, alone)
    finally:
        os.rename = rename
    check("a game is deleted whole or not at all", "Permission" in message and names() == before and ident("Alone") == alone,
          (message, before ^ names()))

    server.delete_game(config, alone)
    gone = before - names()
    check("a game goes with its own tracks", gone == {"Alone.cue", "Alone.bin"}, gone)
    check("saves stay", save.read_bytes() == b"save")
    check("it is gone from the library", not ident("Alone"))
    put(folder / "Set/Alone.cue", b'FILE "Alone.bin" BINARY')
    common.scan_library(config)
    check("added again, it is still known", conn.execute("SELECT play_count FROM games WHERE id=? AND missing=0", (alone,)).fetchone()[0] == 3)
    server.delete_game(config, ident("Trick"))
    check("nothing outside the game's folder is deleted", outside.is_file() and (folder / "Set/Trick.bin").is_symlink())
    server.delete_game(config, ident("Listed"))
    check("a disc list goes with its discs", not [name for name in names() if name.lower().startswith("listed")], names())
    server.delete_game(config, ident("Only"))
    check("its empty folder goes, the system's stays", not (folder / "Single").exists() and folder.is_dir())
    check("an unknown game is refused", refused(server.delete_game, config, "0" * 24) and refused(server.delete_game, config, ""))
    check("nothing half deleted is left", not list(config.rom_root.rglob("*.deleting")))
    conn.close()


def pictures(config):
    conn = common.connect_db(config)
    jpg, png = b"\xff\xd8\xff\xe0 one", b"\x89PNG\r\n\x1a\n two"
    game = conn.execute("SELECT id FROM games WHERE title='Dr. Example' AND missing=0").fetchone()[0]
    folder = config.artwork_root / "snes"
    files = lambda: sorted(path.name for path in folder.iterdir())  # noqa: E731
    row = server.set_picture(config, game, jpg)
    check("a picture is kept under the game's name", files() == ["Dr. Example (USA).jpg"], files())
    os.utime(folder / "Dr. Example (USA).jpg", (1, 1))  # an older picture: both can fall in the same clock tick here
    first = server.artwork_url(row, config)
    second = server.artwork_url(server.set_picture(config, game, png), config)
    check("a new one takes its place", files() == ["Dr. Example (USA).png"] and first and second != first, (files(), first, second))
    common.scan_library(config)
    check("it stays after a scan", server.game_row(conn, game)["artwork_relpath"] == "artwork/snes/Dr. Example (USA).png")
    check("only pictures are taken", refused(server.set_picture, config, game, b"<svg onload=x>") and files() == ["Dr. Example (USA).png"])
    check("the Gaming backup has it", "artwork_root" in pathlib.Path(server.__file__).read_text().split("def create_state_backup")[1][:700])
    check("removing it", server.artwork_url(server.set_picture(config, game, None), config) == "" and not files())
    shared = put(folder / "Twin.png", png)
    for name in ("Twin (USA).sfc", "Twin (Europe).sfc", "Own.sfc"):
        put(config.rom_root / "snes" / name)
    common.scan_library(config)
    twins = [row[0] for row in conn.execute("SELECT id FROM games WHERE title='Twin' AND missing=0")]
    own = conn.execute("SELECT id FROM games WHERE title='Own'").fetchone()[0]
    server.set_picture(config, own, jpg)
    server.delete_game(config, twins[0])
    server.delete_game(config, own)
    check("a deleted game takes only its own picture", len(twins) == 2 and shared.is_file() and files() == ["Twin.png"], files())
    conn.close()


def stop_from_elsewhere(config):
    calls = []
    server.helper_request = lambda command, args=None, timeout=0: calls.append(command) or {"ok": True}
    api = server.GamingServer(("127.0.0.1", 0), config)
    threading.Thread(target=api.serve_forever, daemon=True).start()

    def post(headers, path="stop", body=b"{}", method="POST"):
        request = urllib.request.Request(f"http://127.0.0.1:{api.server_port}/api/{path}", body, headers, method=method)
        try:
            return urllib.request.urlopen(request, timeout=5).status
        except urllib.error.HTTPError as exc:
            return exc.code
    phone = {"X-Bothy-Proxy": "gaming-v1", "X-Bothy-Client-IP": "192.168.1.5"}
    check("another device can't stop a game without the PIN", post(phone) == 403 and not calls)
    check("a wrong gateway token neither", post({**phone, "X-Bothy-Gateway": "wrong"}) == 403 and not calls)
    check("through the Settings gateway it can", post({"X-Bothy-Gateway": "check-token"}) == 200 and calls == ["stop"], calls)
    gateway = (ROOT / "services/api-gateway/bothy-api-gateway.py").read_text()
    check("the gateway has the routes", all(f'"/api/gaming/{name}": Route("POST"' in gateway for name in ("stop", "delete", "picture/remove")))
    conn = common.connect_db(config)
    game = conn.execute("SELECT id FROM games WHERE title='Dr. Example' AND missing=0").fetchone()[0]
    ask, token = json.dumps({"id": game}).encode(), {"X-Bothy-Gateway": "check-token"}
    server.UPLOAD_SPARE = 0  # this is not about how full the disk is
    picture = f"upload?system=picture&game={game}&name=p.jpg"
    check("deleting and pictures need the PIN, on the Bothy itself too",
          [post(who, path, ask, method) for who in ({}, phone) for path, method in
           (("delete", "POST"), ("picture/remove", "POST"), (picture, "PUT"))] == [403] * 6)
    check("a picture through the gateway", post(token, picture, b"\xff\xd8\xff\xe0 x", "PUT") == 201 and
          post(token, f"{picture}&check=1&size={5 * 1024**2}", b"", "PUT") == 400 and
          post(token, picture.replace(game, "f" * 24), b"\xff\xd8\xff\xe0 x", "PUT") == 400)
    check("deleting through the gateway", post(token, "delete", ask) == 200 and
          not (config.rom_root / "snes/Dr. Example (USA).sfc").exists() and not (config.artwork_root / "snes/Dr. Example (USA).jpg").exists())
    conn.close()
    api.shutdown()


try:
    config = common.load_config(put(TMP / "gaming.json", json.dumps({"data_root": str(DATA), "rom_root": str(DATA / "roms")}).encode()))
    common.ensure_layout(config)
    common.self_test()
    saves(config)
    stopping()
    controllers(config)
    library(config)
    usb(config)
    results(config)
    deleting(config)
    pictures(config)
    stop_from_elsewhere(config)
finally:
    shutil.rmtree(TMP, ignore_errors=True)
print("Games:", f"{failures} problem(s)" if failures else "all good")
sys.exit(bool(failures))
