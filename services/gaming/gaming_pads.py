#!/usr/bin/env python3
"""Game controllers that work by themselves, and leaving a game with one.

RetroArch and Dolphin both number a controller's buttons and sticks their own way, and neither sets one up without
help here: Debian's RetroArch comes without controller profiles, and Dolphin starts with the keyboard only. So before
a game starts, Bothy works out what each connected controller has and writes it down for both.

Where the buttons are comes from SDL, a library both emulators bring along: it knows about 300 controllers by their
USB or Bluetooth IDs. A controller it doesn't know follows the kernel's rules for gamepads. What neither covers
(some old joysticks) stays as it is and is shown as "needs setting up".

Profiles and settings someone made themselves are never changed.
"""
from __future__ import annotations

import fcntl
import json
import os
import re
import subprocess
import sys
import time
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

DEVICES = Path("/proc/bus/input/devices")
MARK = "# Written by Bothy when a game starts. Remove this line to keep your own changes."
HOLD_SECONDS = 2.0

# Linux input codes (input-event-codes.h)
KEY_UP, KEY_DOWN, BTN_MISC, BTN_JOYSTICK, KEY_MAX = 103, 108, 0x100, 0x120, 0x2ff
SOUTH, EAST, NORTH, WEST, TL, TR, TL2, TR2 = 0x130, 0x131, 0x133, 0x134, 0x136, 0x137, 0x138, 0x139
SELECT, START, THUMBL, THUMBR, DPAD = 0x13a, 0x13b, 0x13d, 0x13e, 0x220
ABS_X, ABS_Y, ABS_Z, ABS_RX, ABS_RY, ABS_RZ, ABS_GAS, ABS_BRAKE, ABS_HAT0X, ABS_HAT3Y = 0, 1, 2, 3, 4, 5, 9, 10, 16, 23
SONY = 0x54c


@dataclass(frozen=True)
class Pad:
    name: str
    bus: int
    vendor: int
    product: int
    version: int
    keys: tuple[int, ...]
    axes: tuple[int, ...]
    handlers: tuple[str, ...] = ()

    @property
    def event(self) -> str | None:
        return next((f"/dev/input/{item}" for item in self.handlers if item.startswith("event")), None)

    @property
    def joystick(self) -> str | None:
        return next((f"/dev/input/{item}" for item in self.handlers if item.startswith("js")), None)

    @property
    def guid(self) -> str:
        """What SDL calls this kind of controller."""
        return b"".join(value.to_bytes(2, "little") + b"\0\0" for value in
                        (self.bus, self.vendor, self.product, self.version)).hex()


def bits(text: str) -> tuple[int, ...]:
    """The numbers of the bits set in a bitmap from /proc/bus/input/devices (64-bit words, highest first)."""
    found = []
    for index, word in enumerate(reversed(text.split())):
        value = int(word, 16)
        found.extend(index * 64 + bit for bit in range(64) if value >> bit & 1)
    return tuple(found)


def connected(path: Path | None = None) -> list[Pad]:
    """The game controllers connected now, in the order the kernel found them."""
    try:
        text = (path or DEVICES).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return []
    pads = []
    for block in text.split("\n\n"):
        lines = dict(re.findall(r"^[A-Z]: (\w+)=(.*)$", block, re.M))
        ids = re.search(r"^I: Bus=(\w+) Vendor=(\w+) Product=(\w+) Version=(\w+)", block, re.M)
        if not ids or "Name" not in lines:
            continue
        maps = dict(re.findall(r"^B: (\w+)=(.*)$", block, re.M))
        keys, axes = bits(maps.get("KEY", "")), bits(maps.get("ABS", ""))
        # Touchpads, motion sensors and remote controls of a controller have neither of these buttons.
        if SOUTH not in keys and not (BTN_JOYSTICK in keys and ABS_X in axes):
            continue
        pads.append(Pad(lines["Name"].strip().strip('"'), *(int(value, 16) for value in ids.groups()), keys, axes,
                        tuple(lines.get("Handlers", "").split())))
    return pads


# Where a button or stick is -------------------------------------------------------------------------------------
# A mapping is {control: source}, with SDL's names for the controls ("a" is the bottom button, "b" the right one,
# "x" the left one, "y" the top one, wherever the maker printed which letter). A source is ("key", code),
# ("axis", code, direction) with direction 0 for a whole stick axis or trigger, or ("hat", code, direction).

def sdl_buttons(pad: Pad) -> list[int]:
    return [k for k in pad.keys if BTN_JOYSTICK <= k < KEY_MAX] + [k for k in pad.keys if k < BTN_JOYSTICK]


def plain_axes(pad: Pad) -> list[int]:
    """SDL and RetroArch count the axes without the direction pads ("hats")."""
    return [a for a in pad.axes if a < 0x28 and not ABS_HAT0X <= a <= ABS_HAT3Y]


def read_sdl(pad: Pad, text: str) -> dict[str, tuple]:
    buttons, axes, mapping = sdl_buttons(pad), plain_axes(pad), {}
    for item in text.split(",")[2:]:
        match = re.fullmatch(r"([a-z0-9]+):([+-]?)(?:b(\d+)|a(\d+)(~?)|h(\d+)\.(\d+))", item.strip())
        if not match:
            continue
        control, half, button, axis, inverted, hat, side = match.groups()
        if button is not None and int(button) < len(buttons):
            mapping[control] = ("key", buttons[int(button)])
        elif axis is not None and int(axis) < len(axes):
            direction = {"+": 1, "-": -1, "": 0}[half]
            mapping[control] = ("axis", axes[int(axis)], direction, bool(inverted))
        elif hat is not None and int(side) in (1, 2, 4, 8):
            code = ABS_HAT0X + 2 * int(hat) + (int(side) in (1, 4))
            if code in pad.axes:
                mapping[control] = ("hat", code, -1 if int(side) in (1, 8) else 1)
    return mapping


def read_kernel(pad: Pad) -> dict[str, tuple]:
    """The kernel's own rules for gamepads, read the way SDL reads them."""
    if SOUTH not in pad.keys:
        return {}
    # Drivers for Xbox-like controllers report the letter (X is NORTH), Sony's the position.
    left, top = (WEST, NORTH) if pad.vendor == SONY else (NORTH, WEST)
    mapping = {name: ("key", code) for name, code in (
        ("a", SOUTH), ("b", EAST), ("x", left), ("y", top), ("back", SELECT), ("start", START), ("leftshoulder", TL),
        ("rightshoulder", TR), ("leftstick", THUMBL), ("rightstick", THUMBR), ("lefttrigger", TL2),
        ("righttrigger", TR2), ("dpup", DPAD), ("dpdown", DPAD + 1), ("dpleft", DPAD + 2), ("dpright", DPAD + 3))
        if code in pad.keys}
    if ABS_HAT0X in pad.axes and ABS_HAT0X + 1 in pad.axes:
        mapping.update(dpup=("hat", ABS_HAT0X + 1, -1), dpdown=("hat", ABS_HAT0X + 1, 1),
                       dpleft=("hat", ABS_HAT0X, -1), dpright=("hat", ABS_HAT0X, 1))
    def whole(**names):
        mapping.update({name: ("axis", code, 0, False) for name, code in names.items() if code in pad.axes})
    whole(leftx=ABS_X, lefty=ABS_Y)
    if ABS_RX in pad.axes and ABS_RY in pad.axes:
        whole(rightx=ABS_RX, righty=ABS_RY, lefttrigger=ABS_Z, righttrigger=ABS_RZ)
    else:
        whole(rightx=ABS_Z, righty=ABS_RZ, lefttrigger=ABS_BRAKE, righttrigger=ABS_GAS)
    return mapping


@lru_cache(maxsize=64)
def sdl_lookup(guid: str) -> str:
    """SDL's line for a controller, or "". In a process of its own: the library stays out of Bothy's services."""
    env = {"PATH": "/usr/bin:/bin", "LANG": "C.UTF-8", "SDL_VIDEODRIVER": "dummy", "SDL_AUDIODRIVER": "dummy",
           "SDL_GAMECONTROLLER_USE_BUTTON_LABELS": "0"}
    try:
        done = subprocess.run([sys.executable or "/usr/bin/python3", "-I", str(Path(__file__).resolve()), guid], env=env,
                              stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=10, check=False)
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return done.stdout.strip() if done.returncode == 0 else ""


def ask_sdl(guid: str) -> str:
    import ctypes

    class Guid(ctypes.Structure):
        _fields_ = [("data", ctypes.c_uint8 * 16)]

    sdl = ctypes.CDLL("libSDL2-2.0.so.0")
    sdl.SDL_GameControllerMappingForGUID.argtypes = [Guid]
    sdl.SDL_GameControllerMappingForGUID.restype = ctypes.c_char_p
    if sdl.SDL_Init(0x2000):  # game controllers only
        return ""
    value = Guid()
    value.data[:] = bytes.fromhex(guid)
    return (sdl.SDL_GameControllerMappingForGUID(value) or b"").decode("utf-8", "replace")


def mapping(pad: Pad) -> dict[str, tuple]:
    known = read_sdl(pad, sdl_lookup(pad.guid))
    # Enough to play with; otherwise the line belongs to another version of this controller.
    return known if {"a", "b", "start"} <= set(known) else read_kernel(pad)


def describe(pads: list[Pad] | None = None) -> list[dict]:
    """For the Games page."""
    result = []
    for pad in connected() if pads is None else pads:
        controls = mapping(pad)
        result.append({"name": pad.name, "handlers": list(pad.handlers), "joystick": pad.joystick, "ready": bool(controls),
                       "can_leave": all(controls.get(name, ("",))[0] == "key" for name in ("back", "start"))})
    return result


# RetroArch --------------------------------------------------------------------------------------------------------
RETROARCH = {"a": "b", "b": "a", "x": "y", "y": "x", "back": "select", "start": "start", "leftshoulder": "l",
             "rightshoulder": "r", "lefttrigger": "l2", "righttrigger": "r2", "leftstick": "l3", "rightstick": "r3",
             "dpup": "up", "dpdown": "down", "dpleft": "left", "dpright": "right"}
STICKS = {"leftx": "l_x", "lefty": "l_y", "rightx": "r_x", "righty": "r_y"}


def retroarch_buttons(pad: Pad) -> list[int]:
    """The order RetroArch's udev driver counts them in: arrows, then everything from 0x100, then the rest."""
    def part(low, high):
        return [k for k in pad.keys if low <= k < high]
    return part(KEY_UP, KEY_DOWN + 1) + part(BTN_MISC, KEY_MAX) + part(0, KEY_UP) + part(KEY_DOWN + 1, BTN_MISC)


def retroarch_profile(pad: Pad, controls: dict[str, tuple]) -> str:
    buttons, axes = retroarch_buttons(pad), plain_axes(pad)
    lines = [MARK, 'input_driver = "udev"', f'input_device = "{pad.name}"', f'input_vendor_id = "{pad.vendor}"',
             f'input_product_id = "{pad.product}"']
    for control, name in RETROARCH.items():
        source = controls.get(control)
        if not source:
            continue
        if source[0] == "key":
            lines.append(f'input_{name}_btn = "{buttons.index(source[1])}"')
        elif source[0] == "hat":
            side = (("left", "right") if source[1] % 2 == 0 else ("up", "down"))[source[2] > 0]
            lines.append(f'input_{name}_btn = "h{(source[1] - ABS_HAT0X) // 2}{side}"')
        else:
            sign = "-" if (source[2] < 0) != source[3] else "+"
            lines.append(f'input_{name}_axis = "{sign}{axes.index(source[1])}"')
    for control, name in STICKS.items():
        source = controls.get(control)
        if source and source[0] == "axis":
            plus, minus = ("-", "+") if source[3] else ("+", "-")
            lines += [f'input_{name}_plus_axis = "{plus}{axes.index(source[1])}"',
                      f'input_{name}_minus_axis = "{minus}{axes.index(source[1])}"']
    return "\n".join(lines) + "\n"


def write_retroarch(folder: Path, pads: list[Pad]) -> list[str]:
    """A profile for each controller in RetroArch's profile folder, unless there is one that isn't Bothy's."""
    others = set()
    for path in folder.rglob("*.cfg") if folder.is_dir() else ():
        text = path.read_text(encoding="utf-8", errors="replace")
        if text.startswith(MARK):
            continue
        values = dict(re.findall(r'^\s*(input_\w+)\s*=\s*"?(.*?)"?\s*$', text, re.M))
        others.add((values.get("input_vendor_id", ""), values.get("input_product_id", "")))
        others.add(values.get("input_device", ""))
    written = []
    for pad in pads:
        controls = mapping(pad)
        if not controls or '"' in pad.name or (str(pad.vendor), str(pad.product)) in others or pad.name in others:
            continue
        label = re.sub(r"[^\w.+ -]+", "_", pad.name, flags=re.ASCII).strip(" .")[:60] or "controller"
        path = folder / "udev" / f"Bothy {label} {pad.vendor:04x}-{pad.product:04x}.cfg"
        if save(path, retroarch_profile(pad, controls)):
            written.append(path.name)
    return written


# Dolphin ----------------------------------------------------------------------------------------------------------
# The GameCube's A is the bottom button, B the left one, X the right one, Y the top one; Z is the right shoulder.
DOLPHIN = {"Buttons/A": "a", "Buttons/B": "x", "Buttons/X": "b", "Buttons/Y": "y", "Buttons/Z": "rightshoulder",
           "Buttons/Start": "start", "D-Pad/Up": "dpup", "D-Pad/Down": "dpdown", "D-Pad/Left": "dpleft",
           "D-Pad/Right": "dpright", "Triggers/L": "lefttrigger", "Triggers/R": "righttrigger",
           "Triggers/L-Analog": "lefttrigger", "Triggers/R-Analog": "righttrigger"}
DOLPHIN_STICKS = {"Main Stick": ("leftx", "lefty"), "C-Stick": ("rightx", "righty")}
# What Dolphin itself starts with, so the keyboard goes on working next to the controller.
DOLPHIN_KEYS = {"Device": "XInput2/0/Virtual core pointer", "Buttons/A": "`X`", "Buttons/B": "`Z`", "Buttons/X": "`C`",
                "Buttons/Y": "`S`", "Buttons/Z": "`D`", "Buttons/Start": "`Return`", "Main Stick/Up": "`Up`",
                "Main Stick/Down": "`Down`", "Main Stick/Left": "`Left`", "Main Stick/Right": "`Right`",
                "Main Stick/Modifier": "`Shift`", "C-Stick/Up": "`I`", "C-Stick/Down": "`K`", "C-Stick/Left": "`J`",
                "C-Stick/Right": "`L`", "C-Stick/Modifier": "`Ctrl`", "Triggers/L": "`Q`", "Triggers/R": "`W`",
                "D-Pad/Up": "`T`", "D-Pad/Down": "`G`", "D-Pad/Left": "`F`", "D-Pad/Right": "`H`"}
ROUND = " ".join(["100.00"] * 8)  # a controller's stick moves in a circle
OWN_PAD = re.compile(r"\b(?:Button [0-9NSEW]|(?:Full )?Axis [0-9]|Pad [0-9NSEW]|Left [XY]|Right [XY]|Shoulder|Trigger [LR]|Thumb [LR])")


def dolphin_bindings(pad: Pad, controls: dict[str, tuple], number: int) -> dict[str, str]:
    buttons, axes = list(pad.keys), list(pad.axes)

    def name(source, direction=0):
        if source[0] == "key":
            control = f"Button {buttons.index(source[1])}"
        else:
            direction = direction or source[2]
            if source[0] == "axis" and source[3]:
                direction = -direction
            index = axes.index(source[1])
            control = f"Axis {index}{'-' if direction < 0 else '+'}" if direction else \
                f"Full Axis {index}{'-' if source[3] else '+'}"
        return f"`evdev/{number}/{pad.name}:{control}`"

    result = {key: name(controls[control]) for key, control in DOLPHIN.items() if control in controls}
    for stick, (across, along) in DOLPHIN_STICKS.items():
        if controls.get(across, ("",))[0] == "axis" and controls.get(along, ("",))[0] == "axis":
            result.update({f"{stick}/Left": name(controls[across], -1), f"{stick}/Right": name(controls[across], 1),
                           f"{stick}/Up": name(controls[along], -1), f"{stick}/Down": name(controls[along], 1),
                           f"{stick}/Calibration": ROUND})
    return result


def write_dolphin(folder: Path, pads: list[Pad]) -> list[str]:
    """Add each controller to Dolphin's own settings, next to the keys that are there. A player whose controller was
    set up in Dolphin stays. Dolphin rewrites this file when it closes, so Bothy's parts are known by their names."""
    path, notes = folder / "GCPadNew.ini", folder / ".bothy-controllers.json"
    try:
        text = path.read_text(encoding="utf-8", errors="surrogateescape")
    except FileNotFoundError:
        text = ""
    try:
        names = [str(item) for item in json.loads(notes.read_text(encoding="utf-8"))]
    except (OSError, ValueError, TypeError):
        names = []
    sections: dict[str, dict[str, str]] = {}
    current: dict[str, str] = {}
    for line in text.splitlines():
        if head := re.fullmatch(r"\s*\[(.+)\]\s*", line):
            current = sections.setdefault(head[1], {})
        elif "=" in line:
            key, value = line.split("=", 1)
            current[key.strip()] = value.strip()
    ours = re.compile(r"(?:\s*\|\s*)?`evdev/\d+/(?:" + "|".join(map(re.escape, names)) + r"):[^`]*`") if names else None

    usable = [(pad, controls) for pad in pads if "`" not in pad.name and (controls := mapping(pad))][:4]
    players = []
    for index, (pad, controls) in enumerate(usable):
        section = f"GCPad{index + 1}"
        values = sections.get(section, {} if index else dict(DOLPHIN_KEYS))
        kept = {key: ours.sub("", value).strip() if ours else value for key, value in values.items()}
        kept = {key: value for key, value in kept.items() if value}
        if any(OWN_PAD.search(value) for key, value in kept.items() if key != "Device"):
            continue  # set up by hand
        number = sum(1 for other in pads[:pads.index(pad)] if other.name == pad.name)
        for key, value in dolphin_bindings(pad, controls, number).items():
            kept[key] = f"{kept[key]} | {value}" if key in kept and not key.endswith("Calibration") else value
        sections[section] = {key: kept[key] for key in [*values, *(key for key in kept if key not in values)] if key in kept}
        players.append(section)
        if pad.name not in names:
            names.append(pad.name)
    if not players:
        return []
    first = folder / "GCPadNew.ini.before-controller"
    if text and not first.exists():
        save(first, text)
    save(notes, json.dumps(names, ensure_ascii=False) + "\n")
    save(path, "".join(f"[{name}]\n" + "".join(f"{key} = {value}\n" for key, value in values.items())
                       for name, values in sections.items()))
    return players


def save(path: Path, text: str) -> bool:
    data = text.encode("utf-8", "surrogateescape")
    try:
        if path.read_bytes() == data:
            return False
    except OSError:
        pass
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + f".new.{os.getpid()}")
    temporary.write_bytes(data)
    os.chmod(temporary, 0o600)
    os.replace(temporary, path)
    return True


# Leaving a game ---------------------------------------------------------------------------------------------------

def pressed(path: str) -> set[int]:
    """The buttons held down on a device now. Asks for the state, so nothing is taken away from the game."""
    buffer = bytearray(KEY_MAX // 8 + 1)
    fd = os.open(path, os.O_RDONLY | os.O_NONBLOCK | os.O_CLOEXEC)
    try:
        fcntl.ioctl(fd, 2 << 30 | len(buffer) << 16 | ord("E") << 8 | 0x18, buffer)  # EVIOCGKEY
    finally:
        os.close(fd)
    return {index * 8 + bit for index, value in enumerate(buffer) for bit in range(8) if value >> bit & 1}


@dataclass
class LeaveWatch:
    """True once Select and Start were held together on one controller for two seconds."""
    hold: float = HOLD_SECONDS
    looked: float = float("-inf")
    buttons: dict[str, set[int]] = field(default_factory=dict)
    since: dict[str, float] = field(default_factory=dict)

    def check(self, now: float | None = None) -> bool:
        now = time.monotonic() if now is None else now
        if now - self.looked >= 3:  # a controller may be connected, or wake up, during the game
            self.looked, self.buttons = now, {}
            for pad in connected():
                controls = mapping(pad)
                pair = {controls[name][1] for name in ("back", "start") if controls.get(name, ("",))[0] == "key"}
                if pad.event and len(pair) == 2:
                    self.buttons[pad.event] = pair
        for path, pair in self.buttons.items():
            try:
                held = pair <= pressed(path)
            except OSError:
                held = False
            if not held:
                self.since.pop(path, None)
            elif now - self.since.setdefault(path, now) >= self.hold:
                return True
        return False


if __name__ == "__main__":
    if len(sys.argv) == 2 and re.fullmatch(r"[0-9a-f]{32}", sys.argv[1]):
        print(ask_sdl(sys.argv[1]))
    else:
        print(json.dumps(describe(), ensure_ascii=False, indent=2))
