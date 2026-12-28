"""Terminal branding shared by the installer, the device menu and the USB stick's launcher, first start and copy onto a PC.

Plain ASCII only: a Windows console (PuTTY/plink, PowerShell) decodes the device's UTF-8 with an old code page,
which turns box drawing and Braille spinners into mojibake and makes live lines wrap."""

from itertools import zip_longest
import os
import shutil
import sys
import threading
import time

DANGER = "38;2;255;157;157"
AMBER = "38;2;247;196;114"
BLUE = "38;2;120;153;220"   # the dashboard's accent (Cabin --ui-accent #7899DC)
WHITE = "38;2;232;231;226"  # the dashboard's text colour
DIM = "2"
if os.environ.get("TERM") == "linux":
    # A PC's text console has 16 colours and would turn the accent into white: take the nearest of its own.
    # console_colors() gives these exactly the shades above.
    DANGER, AMBER, BLUE, WHITE = "91", "93", "94", "97"
TEAL = BLUE  # older name for the accent
SPINNER = "|/-\\"
BAR_WIDTH = 30

# The roof, open book and ribbon from the Bothy dashboard mark.
LOGO = (
    "         /\\",
    "       .'  '.",
    "     .'      '.",
    "   .'          '.",
    "  /              \\",
    "    .----. .----.",
    r"  | |     V  |\ | |",
    "  | |     |  |/ | |",
    "  | '----.|.----' |",
    "   '----._V_.----'",
)


def color_enabled():
    return (sys.stdout.isatty() and os.environ.get("TERM") != "dumb" and not os.environ.get("NO_COLOR")
            and (os.name != "nt" or windows_colors()))


def windows_colors():
    """The older console window of Windows only follows colour codes after a program asks for it."""
    return windows_console(-11, on=0x4)


def windows_console(handle, on=0, off=0):
    """Switch modes of this program's console window: handle -10 is its input, -11 its output."""
    import ctypes
    from ctypes import wintypes
    kernel = ctypes.WinDLL("kernel32")
    kernel.GetStdHandle.restype = wintypes.HANDLE
    kernel.GetConsoleMode.argtypes = (wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD))
    kernel.SetConsoleMode.argtypes = (wintypes.HANDLE, wintypes.DWORD)
    console, mode = kernel.GetStdHandle(wintypes.DWORD(handle)), wintypes.DWORD()
    return bool(kernel.GetConsoleMode(console, ctypes.byref(mode)) and kernel.SetConsoleMode(console, (mode.value | on) & ~off))


def console_colors():
    """On a PC's text console: Bothy's own shades for the colours used here, until the console is reset."""
    if color_enabled() and os.environ.get("TERM") == "linux":
        shades = {"0": "161a19", "7": "c9cfcb", "8": "8b918d", "9": "ff9d9d", "b": "f7c472", "c": "7899dc", "f": "e8e7e2"}
        sys.stdout.write("".join(f"\033]P{number}{shade}" for number, shade in shades.items()))


def style(text, code, color):
    return f"\033[{code}m{text}\033[0m" if color else text


def banner(title, detail, *, plain=False):
    if plain or not sys.stdout.isatty() or shutil.get_terminal_size().columns < 52:
        print(f"Bothy {title if title[:2].isupper() else title.lower()}")
        print(f"  {detail}")
        return

    color = color_enabled()
    labels = ("", "", "", style("B O T H Y", "1;" + WHITE, color), style(title, WHITE, color),
              style(detail, DIM, color))
    width = max(map(len, LOGO))
    rule = style("  " + "-" * 46, DIM, color)
    print("\n" + rule)
    for art, label in zip_longest(LOGO, labels, fillvalue=""):
        if label:
            print(f"  {style(art.ljust(width), BLUE, color)}    {label}")
        else:
            print(f"  {style(art, BLUE, color)}")
    print(rule)


def heading(text):
    """The banner in one line, for a page or a command with more to show than fits below the logo."""
    color = color_enabled()
    rule = style("  " + "-" * 46, DIM, color)
    print(f"{rule}\n  {style('B O T H Y', '1;' + BLUE, color)}   {style(text, WHITE, color)}\n{rule}")


def fancy(plain=False):
    """Whether bars and live lines can be drawn; otherwise everything is plain lines."""
    return not plain and color_enabled() and shutil.get_terminal_size().columns >= 52


def bar(part):
    """====>-----, with this part (0 to 1) of it done."""
    done = round(BAR_WIDTH * part)
    return style("=" * done, BLUE, True) + style(">", WHITE, True) + style("-" * (BAR_WIDTH - done), DIM, True)


def step(number, total, title, pretty):
    if pretty:
        print(f"\n  {bar((number - 1) / max(total - 1, 1))}  {style(f'{number}/{total}', DIM, True)}\n  {style(title, '1', True)}", flush=True)
    else:
        print(f"\n== [{number:02}/{total:02}] {title}", flush=True)


def finished(message, detail, pretty):
    if pretty:
        print(f"\n  {style('=' * (BAR_WIDTH + 1), BLUE, True)}  {style('done', DIM, True)}\n")
    ok(style(message, "1", pretty) + (f"   {style(detail, DIM, pretty)}" if detail else ""), pretty)


def ok(text, pretty):
    print(f"  {style('OK', '1;' + BLUE, True)}  {text}" if pretty else f"  {text}", flush=True)


def problem(text, pretty):
    print(f"  {style('x' if pretty else 'Problem:', '1;' + DANGER, pretty)}  {text}", flush=True)


def note(text, pretty):
    print(f"  {style('-', AMBER, pretty)}  {text}", flush=True)


def rows(pairs, pretty):
    width = max(len(label) for label, _ in pairs) + 3
    for label, value in pairs:
        print(f"  {style(label.ljust(width), BLUE, pretty)}{value}", flush=True)


def clock(seconds):
    return f"{int(seconds) // 60}:{int(seconds) % 60:02}"


def live(frame, seconds, text):
    """One line that is drawn over again: spinner, time, what it's doing."""
    room = max(shutil.get_terminal_size().columns - len(clock(seconds)) - 9, 10)
    text = text if len(text) <= room else text[:room - 3] + "..."
    sys.stdout.write(f"\r\033[2K  {style(SPINNER[frame % len(SPINNER)], BLUE, True)}  {style(clock(seconds), DIM, True)}"
                     f"  {style(text, DIM, True)}")
    sys.stdout.flush()


class Working:
    """with Working("Copying", pretty) as line: ... shows a live line meanwhile, and takes it away at the end.
    line.text can change on the way; a function there is asked each time."""

    def __init__(self, text, pretty):
        self.text, self.pretty = text, pretty
        self.ended = threading.Event()
        self.began = time.monotonic()
        self.thread = threading.Thread(target=self.draw, daemon=True)

    def draw(self):
        frame = 0
        while not self.ended.wait(0.1):
            try:
                live(frame, time.monotonic() - self.began, self.text() if callable(self.text) else self.text)
            except OSError:  # the window is gone, or a drive is just being made: the work goes on
                pass
            frame += 1

    def __enter__(self):
        if self.pretty:
            self.thread.start()
        elif not callable(self.text):
            print(f"  {self.text}", flush=True)
        return self

    def __exit__(self, *_):
        self.ended.set()
        if self.pretty:
            self.thread.join()
            sys.stdout.write("\r\033[2K")
            sys.stdout.flush()

    @property
    def took(self):
        return clock(time.monotonic() - self.began)
