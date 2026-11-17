"""Terminal branding shared by the installer and device menu."""

from itertools import zip_longest
import os
import shutil
import sys

DANGER = "38;2;255;157;157"
AMBER = "38;2;247;196;114"
TEAL = "38;2;98;222;205"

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
    labels = ("", "", style("B O T H Y", "1;" + TEAL, color), style(title.upper(), "1", color),
              "Raspberry Pi field computer", "", detail)
    width = max(map(len, LOGO))
    rule = style("  " + "-" * 46, TEAL, color)
    print("\n" + rule)
    for art, label in zip_longest(LOGO, labels, fillvalue=""):
        if label:
            print(f"  {style(art.ljust(width), AMBER, color)}    {label}")
        else:
            print(f"  {style(art, AMBER, color)}")
    print(rule)
