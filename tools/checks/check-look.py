#!/usr/bin/env python3
"""The device's design and theme (services/common/bothy_look.py, bothy look) and the places that must agree on
the designs: the look script the pages run, the native browser, nginx, the install list and every page.

    python3 tools/checks/check-look.py
"""
import os
import re
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "services/common"))
import bothy_look  # noqa: E402

failures = []


def check(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"  -> {detail}"))
    if not cond:
        failures.append(name)


# ---- the setting -----------------------------------------------------------------------------------------
check("an empty setting is Classic, Peat", bothy_look.clean("", "") == ("classic", "peat"))
check("Rugged starts with Field kit", bothy_look.clean("rugged", "") == ("rugged", "field"))
check("a theme of the other design falls back", bothy_look.clean("rugged", "stone") == ("rugged", "field"))
check("an unknown design is Classic", bothy_look.clean("neon", "signal") == ("classic", "peat"))
check("case and spaces don't matter", bothy_look.clean(" Rugged ", "SIGNAL") == ("rugged", "signal"))

with tempfile.TemporaryDirectory() as tmp:
    conf, page = os.path.join(tmp, "bothy.conf"), os.path.join(tmp, "lib/look.js")
    Path(conf).write_text("BOTHY_CONTENT=/data\n# Apps\nBOTHY_APPS_OFF=\n", encoding="utf-8")
    os.environ.pop("BOTHY_DESIGN", None)
    os.environ.pop("BOTHY_THEME", None)
    check("no lines yet: Classic", bothy_look.setting(conf) == {"design": "classic", "theme": "peat", "problems": []})
    bothy_look.apply("rugged", "signal", conf, page)
    text = Path(conf).read_text(encoding="utf-8")
    check("apply adds both lines and keeps the rest",
          "BOTHY_DESIGN=rugged\n" in text and "BOTHY_THEME=signal\n" in text and text.startswith("BOTHY_CONTENT=/data\n"),
          text)
    check("the setting reads back", bothy_look.setting(conf)["design"] == "rugged"
          and bothy_look.setting(conf)["theme"] == "signal")
    bothy_look.apply("classic", "", conf, page)
    text = Path(conf).read_text(encoding="utf-8")
    check("apply again replaces the lines in place",
          text.count("BOTHY_DESIGN=") == 1 and "BOTHY_DESIGN=classic\n" in text and "BOTHY_THEME=peat\n" in text, text)
    js = Path(page).read_text(encoding="utf-8")
    check("the pages' copy sets BOTHY_DEVICE_LOOK",
          'window.BOTHY_DEVICE_LOOK = {"design": "classic", "theme": "peat"};' in js, js)
    check("the pages' copy can be read by everyone", (os.stat(page).st_mode & 0o777) == 0o644)
    Path(conf).write_text("BOTHY_DESIGN=rugid\nBOTHY_THEME=signal\n", encoding="utf-8")
    bad = bothy_look.setting(conf)
    check("a typo is reported and falls back", bad["design"] == "classic" and len(bad["problems"]) == 2, bad)

# ---- everything else agrees ------------------------------------------------------------------------------
look_js = (REPO / "web/assets/cabin/look-v1.js").read_text(encoding="utf-8")
for design, (_, _, themes) in bothy_look.DESIGNS.items():
    match = re.search(rf"{design}:\s*\{{\s*themes:\s*\[([^\]]*)\],\s*theme:\s*'(\w+)'", look_js)
    js_themes = re.findall(r"'(\w+)'", match.group(1)) if match else []
    check(f"look-v1.js has {design}'s themes", match and sorted(js_themes) == sorted(themes), js_themes)
    check(f"look-v1.js starts {design} with the same theme", match and match.group(2) == bothy_look.first_theme(design),
          match and match.group(2))
    for theme in themes:
        check(f"look-v1.js has a palette entry for {theme}", re.search(rf"^\s*{theme}:\s*\{{ surface:", look_js, re.M))

browser = (REPO / "services/webbrowser/native/browser_common.py").read_text(encoding="utf-8")
values = re.search(r"CABIN_VALUES = \{.*?^\}", browser, re.S | re.M).group(0)
for design, (_, _, themes) in bothy_look.DESIGNS.items():
    check(f"the native browser accepts {design}", f"'{design}'" in values)
    for theme in themes:
        check(f"the native browser accepts the theme {theme}", f"'{theme}'" in values)
for accent in re.findall(r"accents: \[([^\]]*)\]", look_js):
    for name in re.findall(r"'(\w+)'", accent):
        check(f"the native browser accepts the accent {name}", f"'{name}'" in values)

nginx = (REPO / "nginx/bothy-main.conf").read_text(encoding="utf-8")
check("nginx serves /bothy/look.js from /var/lib/bothy",
      re.search(r"location = /bothy/look\.js \{[^}]*root /var/lib;[^}]*try_files /bothy/look\.js =204;", nginx))
check("the installer installs bothy_look.py",
      "services/common/bothy_look.py\t/usr/local/lib/bothy/bothy_look.py\t" in (REPO / "install/files.tsv").read_text())
check("the default bothy.conf has BOTHY_DESIGN",
      "\nBOTHY_DESIGN=classic\n" in (REPO / "services/common/config/bothy.conf").read_text(encoding="utf-8"))

pages = [p for p in list((REPO / "web").rglob("*.html")) + [REPO / "services/ask/ask-web.py"]
         if 'src="/assets/cabin/look-v1.js' in p.read_text(encoding="utf-8", errors="replace")]
check("pages run the look script", len(pages) >= 20, len(pages))
for page in pages:
    text = page.read_text(encoding="utf-8", errors="replace")
    device, look = text.find('<script src="/bothy/look.js"></script>'), text.find('src="/assets/cabin/look-v1.js')
    check(f"{page.relative_to(REPO)} loads /bothy/look.js right before the look script",
          0 <= device < look and "<script" not in text[device + 10:look - 12])

print(f"\n{len(failures)} failure(s)")
sys.exit(1 if failures else 0)
