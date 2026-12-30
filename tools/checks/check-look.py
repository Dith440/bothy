#!/usr/bin/env python3
"""The device's design and theme (services/common/bothy_look.py, bothy look) and the places that must agree on
the designs: the look script the pages run, the native browser, nginx, the install list and every page.

    python3 tools/checks/check-look.py

node tools/checks/check-look.js runs the look script itself (which look a browser starts with, design switches).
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
check("Ranger starts with Forest", bothy_look.clean("ranger", "") == ("ranger", "forest"))
check("Starlight is a Ranger theme", bothy_look.clean("ranger", "starlight") == ("ranger", "starlight"))
check("Signal starts with Amber", bothy_look.clean("signal", "") == ("signal", "amber"))
check("Red is a Signal theme", bothy_look.clean("signal", "red") == ("signal", "red"))
check("Rugged's Signal theme stays Rugged's", bothy_look.clean("signal", "signal") == ("signal", "amber"))
check("Hearth starts with Lamplight", bothy_look.clean("hearth", "") == ("hearth", "lamplight"))
check("Ember is a Hearth theme", bothy_look.clean("hearth", "ember") == ("hearth", "ember"))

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

    # The look the device's own screen reports (the boot splash follows it), over the device's.
    screen = os.path.join(tmp, "lib/screen-look.json")
    bothy_look.apply("rugged", "signal", conf, page)
    check("no screen look yet: the device's is shown",
          bothy_look.screen(screen) is None and bothy_look.shown(conf, screen) == {"design": "rugged", "theme": "signal"})
    check("a screen look is written", bothy_look.write_screen("classic", "night", screen) == ("classic", "night", True))
    check("the screen's own look is shown over the device's",
          bothy_look.shown(conf, screen) == {"design": "classic", "theme": "night"})
    stamp = os.stat(screen).st_mtime_ns
    check("the same screen look again is not written",
          bothy_look.write_screen("classic", "night", screen)[2] is False and os.stat(screen).st_mtime_ns == stamp)
    check("an empty design clears it: the device's look again",
          bothy_look.write_screen("", "", screen)[2] is True and bothy_look.shown(conf, screen)["design"] == "rugged")
    check("clearing twice changes nothing", bothy_look.write_screen("", "", screen)[2] is False)
    Path(screen).write_text('{"design": "neon"}', encoding="utf-8")
    check("an unknown screen design is no screen look", bothy_look.screen(screen) is None)

# ---- everything else agrees ------------------------------------------------------------------------------
watch = (REPO / "install/systemd/bothy-boot-look.path").read_text(encoding="utf-8")
check("the boot splash redraws for the device's look and the screen's own",
      "PathChanged=/var/lib/bothy/look.js" in watch and "PathChanged=/var/lib/bothy/screen-look.json" in watch)
check("the boot splash follows the look the screen shows",
      "bothy_look.shown()" in (REPO / "install/bothy_boot.py").read_text(encoding="utf-8"))
check("the screen look's path is the one the kiosk reads",
      bothy_look.SCREEN_FILE in (REPO / "kiosk/bin/bothy-kiosk").read_text(encoding="utf-8"))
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

# ---- only the design in use is loaded (web/assets/cabin/design-styles-v1.js) ------------------------------
loader = (REPO / "web/assets/cabin/design-styles-v1.js").read_text(encoding="utf-8")
sheets = dict(re.findall(r"^    (\w+): '(/assets/[^'?]+\.css)\?v=\w{10}'", loader, re.M))
check("design-styles-v1.js knows every design's stylesheet",
      sheets == {d: f"/assets/{d}/{d}.css" for d in bothy_look.DESIGNS if d != "classic"}, sheets)
for page in pages:
    text = page.read_text(encoding="utf-8", errors="replace")
    check(f"{page.relative_to(REPO)} loads the design's stylesheet right after cabin.css, and no other design's",
          re.search(r'href="/assets/cabin/cabin\.css\?v=\w+"[^>]*>\s*<script src="/assets/cabin/design-styles-v1\.js\?v=\w+"', text)
          and not re.search(r"<link[^>]*(rugged|ranger|signal|hearth)\.css", text))
cabin_css = (REPO / "web/assets/cabin/cabin.css").read_text(encoding="utf-8")
hidden = re.search(r"^:is\(([^)]*)\) \{ display: none; \}$", cabin_css, re.M)
check("cabin.css hides what only one design shows", hidden and sorted(hidden.group(1).split(", ")) ==
      ["#hh-hut", "#rg-strip", "#rn-day", "#rn-sky", "#sg-radio"] and " .rg-more-link:not(#rg-x):not(#rg-y) { display: none !important; }" in cabin_css)
for design, sheet in sheets.items():
    # Outside its design a stylesheet isn't there: a rule for the other designs belongs in cabin.css.
    css = re.sub(r"/\*.*?\*/", "", (REPO / "web" / sheet.lstrip("/")).read_text(encoding="utf-8"), flags=re.S)
    depth, start, loose = 0, 0, []
    for at, char in enumerate(css):
        if char == "{":
            head = css[start:at].strip()
            if depth == 0 and not head.startswith("@") and f'"{design}"' not in head:
                loose.append(head)
            depth, start = depth + 1, at + 1
        elif char == "}":
            depth, start = depth - 1, at + 1
    check(f"{design}.css only has rules for its own design", depth == 0 and not loose, loose[:3])
bothy_ui = (REPO / "web/assets/case-ui/bothy-ui.css").read_text(encoding="utf-8")
SHIPPED = {"Figtree", "JetBrains Mono", "Chakra Petch", "Barlow Condensed", "Fraunces", "Nunito"}
for name, css in [("cabin", cabin_css)] + [(d, (REPO / "web" / s.lstrip("/")).read_text(encoding="utf-8")) for d, s in sheets.items()]:
    # Another design's stylesheet isn't there to lend its font.
    named = {f for f in SHIPPED if f'"{f}"' in re.sub(r"@font-face \{[^}]*\}|/\*.*?\*/", "", css, flags=re.S)}
    there = set(re.findall(r'@font-face \{ font-family: "([^"]+)"', cabin_css + css))
    check(f"{name}.css finds every font it names", named <= there, sorted(named - there))
check("the browser may keep every font bothy-ui.css names", not re.search(r'/assets/fonts/[\w-]+\.ttf"', bothy_ui))

# ---- Rugged (web/assets/rugged) ---------------------------------------------------------------------------
def luminance(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    c = [v / 12.92 if v <= .03928 else ((v + .055) / 1.055) ** 2.4 for v in c]
    return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]


def ratio(a, b):
    x, y = luminance(a), luminance(b)
    return (max(x, y) + .05) / (min(x, y) + .05)


# ---- every design's faint text (counts, hints, placeholders) ---------------------------------------------
for design in bothy_look.DESIGNS:
    sheet = "cabin" if design == "classic" else design
    css = (REPO / f"web/assets/{sheet}/{sheet}.css").read_text(encoding="utf-8")
    blocks = re.findall(r"\{[^{}]*--cab-faint: #[^{}]*\}", css)
    check(f"{design}: one faint text colour per theme", len(blocks) == len(bothy_look.DESIGNS[design][2]), len(blocks))
    for block in blocks:
        colours = dict(re.findall(r"--cab-([\w-]+): (#[0-9A-Fa-f]{6})", block))
        low = min((ratio(colours["faint"], colours[bg]), bg) for bg in ("bg", "surface", "sunken"))
        check(f"{design}: faint text {colours['faint']} reads at 4.5:1", low[0] >= 4.5, low)


rugged_css = (REPO / "web/assets/rugged/rugged.css").read_text(encoding="utf-8")
rugged_js = (REPO / "web/assets/rugged/rugged.js").read_text(encoding="utf-8")
blocks = dict(re.findall(r'\[data-bothy-theme="(\w+)"\] \{(.*?)\}', rugged_css, re.S))
for theme in bothy_look.DESIGNS["rugged"][2]:
    palette = dict(re.findall(r"--(?:cab|rg)-([\w-]+):\s*(#[0-9A-Fa-f]{6})", blocks.get(theme, "")))
    check(f"rugged.css has the palette for {theme}", palette)
    if not palette:
        continue
    low = sorted((round(ratio(palette[fg], palette[bg]), 2), fg, bg)
                 for fg in ("ink", "muted0", "sub", "ok", "warn", "danger")
                 for bg in ("bg", "surface", "sunken", "rail", "strip", "hover"))
    check(f"{theme}: every text colour reads at 4.5:1 on every background", low[0][0] >= 4.5, low[0])
    check(f"{theme}: the warning chip reads at 4.5:1", ratio(palette["warn"], palette["warn-bg"]) >= 4.5)
    # look-v1.js checks the accent against this surface, so it must be the one the page draws.
    js_surface = re.search(rf"^\s*{theme}:\s*\{{ surface: '(#[0-9A-Fa-f]{{6}})'", look_js, re.M)
    check(f"{theme}: look-v1.js checks the accent against rugged.css's surface",
          js_surface and js_surface.group(1).upper() == palette["surface"].upper(), js_surface and js_surface.group(1))

css_fonts = dict(re.findall(r'src: url\("(/assets/fonts/ChakraPetch-\w+\.ttf)\?v=(\w+)"\)', rugged_css))
js_fonts = dict(re.findall(r"'(/assets/fonts/ChakraPetch-\w+\.ttf)\?v=(\w+)'", rugged_js))
check("rugged.js names the same Chakra Petch files as rugged.css", css_fonts and css_fonts == js_fonts, (css_fonts, js_fonts))
files_tsv = (REPO / "install/files.tsv").read_text(encoding="utf-8")
credits = (REPO / "CREDITS.md").read_text(encoding="utf-8")
for name in ("rugged/rugged.css", "rugged/rugged.js", "fonts/ChakraPetch-Medium.ttf", "fonts/ChakraPetch-SemiBold.ttf",
             "fonts/ChakraPetch-Bold.ttf", "fonts/JetBrainsMono.ttf", "fonts/LICENSE-ChakraPetch.txt", "fonts/LICENSE-JetBrainsMono.txt"):
    check(f"web/assets/{name} is there and installed", (REPO / "web/assets" / name).is_file()
          and f"web/assets/{name}\t/var/www/html/assets/{name}\t" in files_tsv)
check("CREDITS.md lists both Rugged fonts", "LICENSE-ChakraPetch.txt" in credits and "LICENSE-JetBrainsMono.txt" in credits)

# ---- Ranger (web/assets/ranger) ---------------------------------------------------------------------------
ranger_css = (REPO / "web/assets/ranger/ranger.css").read_text(encoding="utf-8")
ranger_js = (REPO / "web/assets/ranger/ranger.js").read_text(encoding="utf-8")
blocks = dict(re.findall(r'\[data-bothy-design="ranger"\]\[data-bothy-theme="(\w+)"\] \{(.*?)\}', ranger_css, re.S))
for theme in bothy_look.DESIGNS["ranger"][2]:
    palette = dict(re.findall(r"--(?:cab|rn)-([\w-]+):\s*(#[0-9A-Fa-f]{6})", blocks.get(theme, "")))
    check(f"ranger.css has the palette for {theme}", palette)
    if not palette:
        continue
    low = sorted((round(ratio(palette[fg], palette[bg]), 2), fg, bg)
                 for fg in ("ink", "muted0", "sub", "ok", "warn", "danger")
                 for bg in ("bg", "surface", "sunken", "bar", "hover"))
    check(f"{theme}: every text colour reads at 4.5:1 on every background", low[0][0] >= 4.5, low[0])
    check(f"{theme}: the warning chip reads at 4.5:1", ratio(palette["warn"], palette["warn-bg"]) >= 4.5)
    js_surface = re.search(rf"^\s*{theme}:\s*\{{ surface: '(#[0-9A-Fa-f]{{6}})'", look_js, re.M)
    check(f"{theme}: look-v1.js checks the accent against ranger.css's surface",
          js_surface and js_surface.group(1).upper() == palette["surface"].upper(), js_surface and js_surface.group(1))
check("ranger.css loads Barlow Condensed", len(re.findall(r'url\("/assets/fonts/BarlowCondensed-\w+\.ttf\?v=\w+"\)', ranger_css)) == 3)
for name in ("ranger/ranger.css", "ranger/ranger.js", "fonts/BarlowCondensed-Medium.ttf", "fonts/BarlowCondensed-SemiBold.ttf",
             "fonts/BarlowCondensed-Bold.ttf", "fonts/LICENSE-BarlowCondensed.txt"):
    check(f"web/assets/{name} is there and installed", (REPO / "web/assets" / name).is_file()
          and f"web/assets/{name}	/var/www/html/assets/{name}	" in files_tsv)
check("CREDITS.md lists Barlow Condensed", "LICENSE-BarlowCondensed.txt" in credits)
home = (REPO / "web/index.html").read_text(encoding="utf-8")
check("Home loads the GPS helper Ranger's compass uses",
      re.search(r'protected-api-v1\.js[^>]*></script>\s*<script src="/assets/bothy-core/gps-v1\.js', home))
check("ranger.js never stores or sends the position",
      not re.search(r"localStorage|sessionStorage|fetch\(|XMLHttpRequest|sendBeacon", ranger_js))

# ---- Signal (web/assets/signal) ---------------------------------------------------------------------------
signal_css = (REPO / "web/assets/signal/signal.css").read_text(encoding="utf-8")
signal_js = (REPO / "web/assets/signal/signal.js").read_text(encoding="utf-8")
blocks = dict(re.findall(r'\[data-bothy-design="signal"\]\[data-bothy-theme="(\w+)"\] \{(.*?)\}', signal_css, re.S))
for theme in bothy_look.DESIGNS["signal"][2]:
    palette = dict(re.findall(r"--(?:cab|sg)-([\w-]+):\s*(#[0-9A-Fa-f]{6})", blocks.get(theme, "")))
    check(f"signal.css has the palette for {theme}", palette)
    if not palette:
        continue
    low = sorted((round(ratio(palette[fg], palette[bg]), 2), fg, bg)
                 for fg in ("ink", "muted0", "sub", "ok", "warn", "danger")
                 for bg in ("bg", "surface", "sunken", "bar", "hover"))
    check(f"{theme}: every text colour reads at 4.5:1 on every background", low[0][0] >= 4.5, low[0])
    js_surface = re.search(rf"^\s*{theme}:\s*\{{ surface: '(#[0-9A-Fa-f]{{6}})'", look_js, re.M)
    check(f"{theme}: look-v1.js checks the accent against signal.css's surface",
          js_surface and js_surface.group(1).upper() == palette["surface"].upper(), js_surface and js_surface.group(1))
    js_glow = re.search(rf"^\s*{theme}:.*glow: '(#[0-9A-Fa-f]{{6}})'", look_js, re.M)
    check(f"{theme}: the glow accent is the theme's own ink",
          js_glow and js_glow.group(1).upper() == palette["ink"].upper(), js_glow and js_glow.group(1))
for name in ("signal/signal.css", "signal/signal.js"):
    check(f"web/assets/{name} is there and installed", (REPO / "web/assets" / name).is_file()
          and f"web/assets/{name}	/var/www/html/assets/{name}	" in files_tsv)
check("signal.js never stores or sends anything",
      not re.search(r"localStorage|sessionStorage|fetch\(|XMLHttpRequest|sendBeacon", signal_js))
check("CREDITS.md says Signal uses JetBrains Mono", re.search(r"JetBrains Mono[^|]*Signal", credits))

# ---- Hearth (web/assets/hearth) ---------------------------------------------------------------------------
hearth_css = (REPO / "web/assets/hearth/hearth.css").read_text(encoding="utf-8")
hearth_js = (REPO / "web/assets/hearth/hearth.js").read_text(encoding="utf-8")
blocks = dict(re.findall(r'\[data-bothy-design="hearth"\]\[data-bothy-theme="(\w+)"\] \{(.*?)\}', hearth_css, re.S))
for theme in bothy_look.DESIGNS["hearth"][2]:
    palette = dict(re.findall(r"--(?:cab|hh)-([\w-]+):\s*(#[0-9A-Fa-f]{6})", blocks.get(theme, "")))
    check(f"hearth.css has the palette for {theme}", palette)
    if not palette:
        continue
    low = sorted((round(ratio(palette[fg], palette[bg]), 2), fg, bg)
                 for fg in ("ink", "muted0", "sub", "ok", "warn", "danger")
                 for bg in ("bg", "surface", "sunken", "bar", "hover", "card"))
    check(f"{theme}: every text colour reads at 4.5:1 on every background", low[0][0] >= 4.5, low[0])
    check(f"{theme}: what needs attention reads at 4.5:1 on its ground", ratio(palette["warn"], palette["warn-bg"]) >= 4.5,
          round(ratio(palette["warn"], palette["warn-bg"]), 2))
    wool = min((round(ratio(palette["wool-ink"], palette[f"wool-{n}"]), 2), n) for n in (1, 2, 3, 4))
    check(f"{theme}: the icons on the wool badges read at 4.5:1", wool[0] >= 4.5, wool)
    js_surface = re.search(rf"^\s*{theme}:\s*\{{ surface: '(#[0-9A-Fa-f]{{6}})'", look_js, re.M)
    check(f"{theme}: look-v1.js checks the accent against hearth.css's surface",
          js_surface and js_surface.group(1).upper() == palette["surface"].upper(), js_surface and js_surface.group(1))
for name in ("hearth/hearth.css", "hearth/hearth.js", "fonts/Fraunces.ttf", "fonts/Nunito.ttf",
             "fonts/LICENSE-Fraunces.txt", "fonts/LICENSE-Nunito.txt"):
    check(f"web/assets/{name} is there and installed", (REPO / "web/assets" / name).is_file()
          and f"web/assets/{name}	/var/www/html/assets/{name}	" in files_tsv)
for font in ("Fraunces", "Nunito"):
    check(f"hearth.css loads {font} and CREDITS.md lists it",
          re.search(rf'url\("/assets/fonts/{font}\.ttf\?v=\w+"\)', hearth_css) and font in credits)
check("hearth.js never stores or sends anything, and never reads the position",
      not re.search(r"localStorage|sessionStorage|fetch\(|XMLHttpRequest|sendBeacon|BothyGPS|\.lat\b|\.lon\b", hearth_js))
check("ranger.js tells Hearth the light's times, not the position",
      all(not re.search(r"lat|lon|place", call) for call in re.findall(r"\btell\((\{.*?\})\);", ranger_js))
      and re.search(r"\btell\(\{", ranger_js))

# ---- the boot splash: each design's own pictures, picked the same way everywhere -------------------------
sys.path.insert(0, str(REPO / "install"))
import bothy_boot  # noqa: E402
boot_page = (REPO / "web/boot/index.html").read_text(encoding="utf-8")
kiosk = (REPO / "kiosk/bin/bothy-kiosk").read_text(encoding="utf-8")
for name, (folder, colour) in bothy_boot.VARIANTS.items():
    if not folder:
        continue
    pictures = REPO / "install/boot-screen" / folder
    check(f"the {name} splash has its pictures", (pictures / "watermark.png").is_file() and (pictures / "spinner.png").is_file()
          and len(list(pictures.glob("throbber-*.png"))) == 30)
    block = re.search(r':root\[data-splash="' + re.escape(name) + r'"\] \{([^}]*)\}', boot_page)
    check(f"the loading page has the {name} splash on its background",
          block and f"--bothy-bg: #{colour[2:]};".lower() in block.group(1).lower())
    check(f"bothy-kiosk knows the {name} splash", f"SPLASH_VARIANT={name} SPLASH_BG=\"#{colour[2:]}\"".lower() in kiosk.lower())
for design, (_, _, themes) in bothy_look.DESIGNS.items():
    for theme in themes:
        check(f"{design} {theme} gets a splash", bothy_boot.variant(design, theme) in bothy_boot.VARIANTS)
check("Starlight and Red light get the red splashes",
      bothy_boot.variant("ranger", "starlight") == "ranger-red" and bothy_boot.variant("rugged", "redlight") == "rugged-red")
check("Signal's three themes get their own splashes",
      [bothy_boot.variant("signal", t) for t in ("amber", "green", "red")] == ["signal", "signal-green", "signal-red"])
check("Hearth gets its own splash, red under Ember",
      [bothy_boot.variant("hearth", t) for t in ("lamplight", "birch", "ember")] == ["hearth", "hearth", "hearth-red"])

# ---- Settings › Appearance (web/assets/cabin/appearance-v1.js) ------------------------------------------
panel = (REPO / "web/assets/cabin/appearance-v1.js").read_text(encoding="utf-8")
swatches = re.search(r"var THEME_SWATCH = \{(.*?)\n  \};", panel, re.S)
words = {lang: re.search(rf"\n    {lang}: \{{(.*?)\n    \}}", panel, re.S) for lang in ("en", "de")}
check("appearance-v1.js has its swatches and both languages", swatches and all(words.values()))
js_accents = {design: re.findall(r"'(\w+)'", block)
              for design, block in re.findall(r"(\w+):\s*\{ themes: \[[^\]]*\], theme: '\w+',\s*accents: \[([^\]]*)\]", look_js)}
for design, (_, _, themes) in bothy_look.DESIGNS.items():
    for lang, block in words.items():
        text = block.group(1) if block else ""
        check(f"Appearance names the design {design} ({lang})", re.search(rf"\b{design}: \['", text))
        for theme in themes:
            check(f"Appearance names the theme {theme} ({lang})", re.search(rf"\b{theme}: \['", text))
        for accent in js_accents.get(design, []):
            check(f"Appearance names the accent {accent} ({lang})", re.search(rf"\b{accent}: '", text))
    for theme in themes:
        check(f"Appearance has a swatch for {theme}", swatches and re.search(rf"\b{theme}: \{{ bg: '#", swatches.group(1)))
check("Appearance sends the look-default action the settings API takes",
      "action: 'look-default'" in panel
      and 'action == "look-default"' in (REPO / "services/settings/settings-api.py").read_text(encoding="utf-8"))
settings_page = (REPO / "web/settings/index.html").read_text(encoding="utf-8")
check("Settings loads the PIN helper before the Appearance panel",
      re.search(r'protected-api-v1\.js[^>]*></script>\s*<script src="/assets/cabin/appearance-v1\.js', settings_page))

for page in pages:
    text = page.read_text(encoding="utf-8", errors="replace")
    look = re.search(r'<script src="/assets/cabin/look-v1\.js[^>]*></script>\s*<script src="/assets/rugged/rugged\.js[^>]*></script>'
                     r'\s*<script src="/assets/ranger/ranger\.js[^>]*></script>\s*<script src="/assets/signal/signal\.js[^>]*></script>'
                     r'\s*<script src="/assets/hearth/hearth\.js', text)
    check(f"{page.relative_to(REPO)} runs rugged.js, ranger.js, signal.js and hearth.js right after the look script", look)

print(f"\n{len(failures)} failure(s)")
sys.exit(1 if failures else 0)
