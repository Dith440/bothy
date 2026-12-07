#!/usr/bin/env python3
"""Draw the Rugged, Ranger, Signal and Hearth boot splash pictures in install/boot-screen/ (run it again after changing them).

The boot splash (install/bothy_boot.py, Plymouth's two-step) shows a mark (watermark.png, 261 x 76) and a
spinner (throbber-0001.png ... throbber-0030.png, 32 x 32, played at 30 frames a second). Classic's are the
Bothy wordmark and Plymouth's own spinner; Rugged, Ranger and Hearth get their own here, in two colourings each,
and Signal in three:

    rugged/       Field kit: the hexagon in the hazard accent, the name in Field kit's text colour
    rugged-red/   Red light: everything red on black, for eyes used to the dark
    ranger/       Forest: the round badge in the blaze accent, the name in Forest's text colour
    ranger-red/   Starlight: everything red on black
    signal/       Amber: amber on black
    signal-green/ Green: green on black
    signal-red/   Red: red on black
    hearth/       Lamplight: the round badge in the lamp accent, the name in Lamplight's text colour
    hearth-red/   Ember: everything red on black

The mark is the hexagon of the Rugged side rail with the house and book of Bothy's mark inside, and BOTHY in
Chakra Petch. The spinner is a hexagon turning once a second: spinner.png is its first frame, which the kiosk's
loading page (web/boot/) turns with CSS at the same speed, so nothing jumps from one to the other. Ranger's
mark is a round badge (a compass ring) with the same house and book, and BOTHY in Barlow Condensed; its
spinner a ring with a third of it lit. Signal's mark is the house and book drawn in lines in a square frame, and
BOTHY in JetBrains Mono over a row of meter segments; its spinner a dial of twelve ticks with three of them lit.
Hearth's mark is a wool badge with the house and book, and Bothy in Fraunces over a strip of its blanket; its spinner
a ring of eight dots that fade, like embers.

Needs rsvg-convert (librsvg2-bin) and Chakra Petch, Barlow Condensed, JetBrains Mono and Fraunces where fontconfig finds them, so it runs in Debian:
    tar -cf - tools/release/make-boot-screens.py web/assets/fonts | docker run --rm -i -v "$PWD/install/boot-screen:/out" \\
      debian:trixie sh -c 'apt-get -qq update && apt-get -qq install -y librsvg2-bin python3 >/dev/null &&
      mkdir /r && tar -xf - -C /r && mkdir -p /usr/local/share/fonts && cp /r/web/assets/fonts/ChakraPetch-Bold.ttf
      /r/web/assets/fonts/BarlowCondensed-Bold.ttf /r/web/assets/fonts/JetBrainsMono.ttf /r/web/assets/fonts/Fraunces.ttf /usr/local/share/fonts/ && fc-cache && python3 /r/tools/release/make-boot-screens.py /out'
"""
import math
import os
import subprocess
import sys
import tempfile

# Bothy's mark (web/assets/case-ui/bothy-ui.css, the header's house and book), on a 32 x 32 grid.
GLYPH = ('<g fill="none" stroke="{c}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'
         '<path d="m3.5 11.5 12.5-8 12.5 8"/>'
         '<path d="M5.5 15c4-1.3 7.5-.7 10.5 1.7 3-2.4 6.5-3 10.5-1.7v9.5c-4-1.3-7.5-.7-10.5 1.7-3-2.4-6.5-3-10.5-1.7Z"/>'
         '<path d="M16 16.7v9.5"/></g>'
         '<path d="M3 18v9c5-1.2 9.3-.4 13 2.3 3.7-2.7 8-3.5 13-2.3v-9" fill="none" stroke="{c}" stroke-width="1.35" '
         'stroke-linecap="round" stroke-linejoin="round"/>'
         '<path d="M20.2 14.6q1.9-.45 3.8-.15v7.35l-1.9-1.5-1.9 1.5Z" fill="{c}"/>')

COLOURINGS = {
    # accent (hexagon), on accent (the house and book), name, dim (the spinner's track)
    "rugged": ("#F5A524", "#0D0F0B", "#E6E8DC", "#3A4431"),
    "rugged-red": ("#FF7A6B", "#000000", "#FF7A6B", "#4A1510"),
    "ranger": ("#FF7A2F", "#142019", "#ECE7D6", "#2D4436"),
    "ranger-red": ("#FF7A6B", "#000000", "#FF7A6B", "#4A1510"),
    "signal": ("#FFB000", "#000000", "#FFB000", "#3A2900"),
    "signal-green": ("#5BFF7A", "#000000", "#5BFF7A", "#163A1C"),
    "signal-red": ("#FF5A47", "#000000", "#FF5A47", "#3A0F0B"),
    "hearth": ("#F2A65A", "#1F1712", "#F3E6D3", "#4A3628"),
    "hearth-red": ("#FF7A6B", "#000000", "#FF7A6B", "#4A1510"),
}
FRAMES = 30


def hexagon(cx, cy, r):
    """A hexagon with a point at the top, as the rail's mark."""
    return " ".join(f"{cx + r * math.cos(math.radians(a)):.2f},{cy + r * math.sin(math.radians(a)):.2f}"
                    for a in range(-90, 270, 60))


def mark(accent, on_accent, name):
    # The hexagon: 66 high, its middle at (33, 38); the mark inside at 36 x 36.
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="261" height="76" viewBox="0 0 261 76">'
            f'<polygon points="{hexagon(33, 38, 33)}" fill="{accent}"/>'
            f'<g transform="translate(15 19) scale(1.125)">{GLYPH.format(c=on_accent)}</g>'
            f'<text x="80" y="53" font-family="Chakra Petch" font-weight="700" font-size="40" letter-spacing="6" '
            f'fill="{name}">BOTHY</text>'
            f'<rect x="81" y="63" width="26" height="3" fill="{accent}"/>'
            f'</svg>')


def spinner(accent, dim, turn):
    # A hexagon track with two of its six sides lit, turned by `turn` degrees.
    points = [(16 + 12 * math.cos(math.radians(a)), 16 + 12 * math.sin(math.radians(a))) for a in range(-90, 270, 60)]
    track = " ".join(f"{x:.2f},{y:.2f}" for x, y in points)
    lit = " ".join(f"{x:.2f},{y:.2f}" for x, y in points[:3])
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">'
            f'<g transform="rotate({turn:.3f} 16 16)">'
            f'<polygon points="{track}" fill="none" stroke="{dim}" stroke-width="3" stroke-linejoin="miter"/>'
            f'<polyline points="{lit}" fill="none" stroke="{accent}" stroke-width="3" stroke-linejoin="miter" '
            f'stroke-linecap="square"/></g></svg>')


def ranger_mark(accent, on_accent, name):
    # The badge: a disc 66 across, its middle at (33, 38), inside a thin ring; the mark inside at 36 x 36.
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="261" height="76" viewBox="0 0 261 76">'
            f'<circle cx="33" cy="38" r="31.5" fill="none" stroke="{accent}" stroke-width="3"/>'
            f'<circle cx="33" cy="38" r="26" fill="{accent}"/>'
            f'<g transform="translate(17.5 22) scale(.97)">{GLYPH.format(c=on_accent)}</g>'
            f'<text x="80" y="56" font-family="Barlow Condensed" font-weight="700" font-size="50" letter-spacing="7" '
            f'fill="{name}">BOTHY</text>'
            f'<rect x="81" y="63" width="30" height="4" rx="2" fill="{accent}"/>'
            f'</svg>')


def ranger_spinner(accent, dim, turn):
    # A ring with a third of it lit (round ends), turned by `turn` degrees.
    r, c = 12, 2 * math.pi * 12
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">'
            f'<circle cx="16" cy="16" r="{r}" fill="none" stroke="{dim}" stroke-width="3"/>'
            f'<g transform="rotate({turn - 90:.3f} 16 16)"><circle cx="16" cy="16" r="{r}" fill="none" stroke="{accent}" '
            f'stroke-width="3" stroke-linecap="round" stroke-dasharray="{c / 3:.3f} {c:.3f}"/></g></svg>')


def signal_mark(accent, on_accent, name):
    # A square frame 62 across, its middle at (33, 38), with the mark in lines inside; BOTHY over a row of
    # meter segments, three of five lit.
    segments = "".join(f'<rect x="{82 + i * 22}" y="62" width="18" height="5" fill="{accent if i < 3 else on_accent}" '
                       f'stroke="{accent}" stroke-width="1"/>' for i in range(5))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="261" height="76" viewBox="0 0 261 76">'
            f'<rect x="3" y="8" width="60" height="60" fill="none" stroke="{accent}" stroke-width="3"/>'
            f'<g transform="translate(15 19) scale(1.125)">{GLYPH.format(c=accent)}</g>'
            f'<text x="80" y="50" font-family="JetBrains Mono" font-weight="700" font-size="36" letter-spacing="7" '
            f'fill="{name}">BOTHY</text>{segments}'
            f'</svg>')


def signal_spinner(accent, dim, turn):
    # A dial of twelve ticks, three of them lit, turned by `turn` degrees.
    ticks = "".join(f'<path d="M16 3.5v6" stroke="{accent if i < 3 else dim}" transform="rotate({i * 30} 16 16)"/>'
                    for i in range(12))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">'
            f'<g transform="rotate({turn:.3f} 16 16)" stroke-width="3" stroke-linecap="butt">{ticks}</g></svg>')


def hearth_mark(accent, on_accent, name):
    # The badge: a disc 66 across, its middle at (33, 38), with a ring of stitching inside and the mark at 32 x 32;
    # the name over a strip of the blanket, in shades of the accent.
    weave = "".join(f'<rect x="{82 + x}" y="64" width="{w}" height="5" fill="{accent}" fill-opacity="{o}"/>'
                    for k in range(3) for x, w, o in ((k * 40, 18, 1), (k * 40 + 18, 6, .35), (k * 40 + 24, 16, .6)))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="261" height="76" viewBox="0 0 261 76">'
            f'<circle cx="33" cy="38" r="33" fill="{accent}"/>'
            f'<circle cx="33" cy="38" r="28" fill="none" stroke="{on_accent}" stroke-opacity=".55" stroke-width="1.6"/>'
            f'<g transform="translate(17 21.5)">{GLYPH.format(c=on_accent)}</g>'
            f'<text x="80" y="52" font-family="Fraunces" font-weight="600" font-size="50" fill="{name}">Bothy</text>{weave}'
            f'</svg>')


def hearth_spinner(accent, dim, turn):
    # Eight dots on a ring, each a little fainter than the one before it, turned by `turn` degrees.
    dots = "".join(f'<circle cx="16" cy="4.5" r="2.6" fill="{accent}" fill-opacity="{1 - i * .125:.3f}" transform="rotate({-i * 45} 16 16)"/>'
                   for i in range(8))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">'
            f'<circle cx="16" cy="16" r="11.5" fill="none" stroke="{dim}" stroke-width="1"/>'
            f'<g transform="rotate({turn:.3f} 16 16)">{dots}</g></svg>')


DRAWINGS = {"rugged": (mark, spinner), "ranger": (ranger_mark, ranger_spinner), "signal": (signal_mark, signal_spinner),
            "hearth": (hearth_mark, hearth_spinner)}


def render(svg, path):
    with tempfile.NamedTemporaryFile("w", suffix=".svg", delete=False) as fh:
        fh.write(svg)
    try:
        subprocess.run(["rsvg-convert", "-f", "png", "-o", path, fh.name], check=True)
    finally:
        os.unlink(fh.name)


def main(out):
    only = sys.argv[2:]   # folder names to draw; all of them without
    for folder, (accent, on_accent, name, dim) in COLOURINGS.items():
        if only and folder not in only:
            continue
        draw_mark, draw_spinner = DRAWINGS[folder.split("-")[0]]
        target = os.path.join(out, folder)
        os.makedirs(target, exist_ok=True)
        render(draw_mark(accent, on_accent, name), os.path.join(target, "watermark.png"))
        for i in range(FRAMES):
            render(draw_spinner(accent, dim, 360 * i / FRAMES), os.path.join(target, f"throbber-{i + 1:04d}.png"))
        render(draw_spinner(accent, dim, 0), os.path.join(target, "spinner.png"))
        print("drew", target)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "../../install/boot-screen"))
