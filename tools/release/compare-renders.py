#!/usr/bin/env python3
"""Compares two render-check runs (for example the original deck and a fresh install) screenshot by screenshot.

    compare-renders.py DECK_RUN NEW_RUN OUT_DIR

For every screenshot both runs have, it measures the share of pixels that differ noticeably and writes
OUT_DIR/img/<shot>.webp: the deck on the left, the new install in the middle, the differences in red on the
right. OUT_DIR/parity.json lists every shot with its difference plus each page's console errors, layout shift
and failures from both runs. Needs python3-pil.
"""
import json
import os
import sys

from PIL import Image, ImageChops

THRESHOLD = 24     # per-channel change that counts as different (ignores anti-aliasing and compression noise)
SCALE = 0.5        # composite images at half size


def load(run):
    data = json.load(open(os.path.join(run, "results.json")))
    return data, {p["key"]: p for p in data["pages"]}


def compare(a_path, b_path, out_path):
    a, b = Image.open(a_path).convert("RGB"), Image.open(b_path).convert("RGB")
    w, h = max(a.width, b.width), max(a.height, b.height)
    canvas_a, canvas_b = Image.new("RGB", (w, h)), Image.new("RGB", (w, h))
    canvas_a.paste(a), canvas_b.paste(b)
    delta = ImageChops.difference(canvas_a, canvas_b).convert("L").point(lambda v: 255 if v > THRESHOLD else 0)
    changed = sum(1 for v in delta.getdata() if v)
    share = 100.0 * changed / (w * h)
    overlay = Image.blend(canvas_b, Image.new("RGB", (w, h), (0, 0, 0)), 0.65)
    overlay.paste(Image.new("RGB", (w, h), (235, 64, 52)), mask=delta)
    sw, sh = int(w * SCALE), int(h * SCALE)
    strip = Image.new("RGB", (sw * 3 + 16, sh), (20, 28, 26))
    for i, im in enumerate((canvas_a, canvas_b, overlay)):
        strip.paste(im.resize((sw, sh), Image.LANCZOS), (i * (sw + 8), 0))
    strip.save(out_path, "WEBP", quality=72, method=5)
    return round(share, 2)


def main():
    deck_run, new_run, out = sys.argv[1:4]
    os.makedirs(os.path.join(out, "img"), exist_ok=True)
    deck, deck_pages = load(deck_run)
    new, new_pages = load(new_run)
    pages = []
    for key in [p["key"] for p in deck["pages"]] + [k for k in new_pages if k not in deck_pages]:
        d, n = deck_pages.get(key, {}), new_pages.get(key, {})
        shots = []
        for shot in dict.fromkeys(d.get("shots", []) + n.get("shots", [])):
            if shot.endswith(".early"):
                continue
            a = os.path.join(deck_run, "shots", shot + ".png")
            b = os.path.join(new_run, "shots", shot + ".png")
            if os.path.isfile(a) and os.path.isfile(b):
                shots.append({"shot": shot, "diff": compare(a, b, os.path.join(out, "img", shot + ".webp"))})
            else:
                shots.append({"shot": shot, "diff": None, "only": "deck" if os.path.isfile(a) else "new"})
        pages.append({
            "key": key, "path": d.get("path") or n.get("path"), "shots": shots,
            "deck": {k: d.get(k) for k in ("errors", "cls", "fail")},
            "new": {k: n.get(k) for k in ("errors", "cls", "fail")},
        })
        print(f"{key:<15} " + "  ".join(f"{s['shot'].split('.', 1)[-1] if '.' in s['shot'] else 'main'}:"
                                         f"{s['diff'] if s['diff'] is not None else '-'}" for s in shots))
    with open(os.path.join(out, "parity.json"), "w") as fh:
        json.dump({"deck": deck["meta"], "new": new["meta"], "pages": pages}, fh, indent=1)


if __name__ == "__main__":
    main()
