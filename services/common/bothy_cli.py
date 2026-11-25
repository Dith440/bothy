"""Terminal branding shared by the installer and device menu.

Plain ASCII only: a Windows console (PuTTY/plink, PowerShell) decodes the device's UTF-8 with an old code page,
which turns box drawing and Braille spinners into mojibake and makes live lines wrap."""

from itertools import zip_longest
import os
import shutil
import sys

DANGER = "38;2;255;157;157"
AMBER = "38;2;247;196;114"
BLUE = "38;2;120;153;220"   # the dashboard's accent (Cabin --ui-accent #7899DC)
WHITE = "38;2;232;231;226"  # the dashboard's text colour
DIM = "2"
TEAL = BLUE  # older name for the accent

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
    return sys.stdout.isatty() and os.environ.get("TERM") != "dumb" and not os.environ.get("NO_COLOR")


def style(text, code, color):
    return f"\033[{code}m{text}\033[0m" if color else text


def banner(title, detail, *, plain=False):
    if plain or not sys.stdout.isatty() or shutil.get_terminal_size().columns < 52:
        print(f"Bothy {title.lower()}")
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
