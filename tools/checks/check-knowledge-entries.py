#!/usr/bin/env python3
"""Checks the Knowledge entry format (kinds and the modules beyond how-tos) against bothy_packs.

An entry with every new part (kind, quick facts, key facts, a table, callouts, see-also links) is written to its
files and read back unchanged; the Markdown reads as documented in docs/knowledge-packs.md; and what can't be
stored is refused.

    python3 tools/checks/check-knowledge-entries.py
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "services", "knowledge-packs"))
import bothy_packs as bp  # noqa: E402

failures = 0


def check(name, ok):
    global failures
    print(("PASS " if ok else "FAIL ") + name)
    failures += 0 if ok else 1


def p(en, de=""):
    return {"en": en, "de": de}


ENTRY = {
    "id": "chanterelle", "sectionId": "edible", "kind": "profile",
    "title": p("Chanterelle", "Pfifferling"), "summary": p("A yellow funnel-shaped mushroom.", "Ein gelber Trichterpilz."),
    "facts": [{"label": p("Season", "Saison"), "value": p("June–October", "Juni–Oktober")},
              {"label": p("Edible", "Essbar"), "value": p("Yes, cooked", "")}],
    "factSheets": [{"title": p("Identification", "Bestimmung"),
                    "rows": [{"label": p("Cap"), "value": p("3–10 cm, egg-yellow")},
                             {"label": p("Underside"), "value": p("")}]}],
    "tables": [{"title": p("Look-alikes"),
                "header": [p("Species"), p("Gills"), p("Smell")],
                "rows": [[p("Chanterelle"), p("False ridges, forked"), p("Fruity, apricot")],
                         [p("False chanterelle"), p("True gills | thin", "Echte Lamellen"), p("")]]}],
    "callouts": [{"type": "danger", "title": p("Never eat on one feature"), "text": p("Check every feature.\nIf in doubt, leave it.")},
                 {"type": "tip", "title": p(""), "text": p("Cook them dry first.")}],
    "links": [{"title": p("See also"), "items": [{"to": "guide:mushrooms/false-chanterelle", "label": p("False chanterelle")},
                                                 {"to": "https://example.org/fungi", "label": p("Fungi atlas")}]}],
    "notes": [{"title": p("Where it grows"), "text": p("### Woods\nUnder beech and spruce.\n- mossy ground\n- **acid** soil")}],
    "layout": [{"module": "factsheet", "wide": False}, {"module": "table", "wide": True}, {"module": "callout", "wide": False},
               {"module": "note", "wide": True}, {"module": "callout", "wide": False}, {"module": "links", "wide": True}],
}

structure, texts = bp.guide_to_files(ENTRY, lambda src: src)
back = bp.files_to_guide(structure, texts, lambda meta: meta.get("src"))
check("an entry with every new part reads back unchanged", back == ENTRY)
check("the kind is kept in guide.json", structure.get("kind") == "profile")
check("callout types and link targets are in guide.json",
      structure["callouts"] == [{"type": "danger"}, {"type": "tip"}] and structure["links"][0]["items"][1]["to"] == "https://example.org/fungi")
md = texts["en"]
check("quick facts are written as **Label:** value", "## Quick facts\n\n- **Season:** June–October\n- **Edible:** Yes, cooked" in md)
check("a key-facts row without a value is written without one", "   - **Underside:**\n" in md)
check("a table is written as a Markdown table", "   | Species | Gills | Smell |\n   | --- | --- | --- |" in md)
check("a | in a cell is escaped", "True gills \\| thin" in md)
check("a callout's further lines are indented", "1. **Never eat on one feature** Check every feature.\n   If in doubt, leave it." in md)
check("German headings in the German file", "## Kurzinfo" in texts["de"] and "## Steckbrief" in texts["de"] and "## Siehe auch" in texts["de"])

old = {"id": "boil", "sectionId": "s", "title": p("Boil water"), "steps": [{"title": p("Heat"), "body": p("Boil it.")}]}
s2, t2 = bp.guide_to_files(old, lambda src: src)
check("an entry without a kind stays without one (older guides are how-tos)",
      "kind" not in s2 and bp.files_to_guide(s2, t2, lambda m: m) == old)


def refused(change):
    entry = {**ENTRY, **change}
    try:
        bp.guide_to_files(entry, lambda src: src)
    except bp.PackError:
        return True
    return False


check("an unknown kind is refused", refused({"kind": "poem"}))
s3, t3 = bp.guide_to_files({**ENTRY, "kind": "comparison"}, lambda src: src)
check("a retired kind is stored as the nearest kind there is", s3["kind"] == "reference")
check("a retired kind is read as the nearest kind there is",
      bp.files_to_guide({**structure, "kind": "report"}, texts, lambda m: m.get("src"))["kind"] == "explainer")
check("an unknown callout type is refused", refused({"callouts": [{"type": "shout", "title": p("x"), "text": p("y")}]}))
check("a table row with the wrong number of cells is refused",
      refused({"tables": [{"title": p("t"), "header": [p("a"), p("b")], "rows": [[p("1")]]}]}))
check("a table with more than 8 columns is refused",
      refused({"tables": [{"title": p("t"), "header": [p(str(i)) for i in range(9)], "rows": []}]}))
check("a label with ** is refused", refused({"facts": [{"label": p("a**b"), "value": p("c")}]}))
check("a fact on two lines is refused", refused({"facts": [{"label": p("a"), "value": p("b\nc")}]}))

# Release 2: Q&A, quotes, features, look-alikes, season calendar, comparisons, media, places.
PIC = "/knowledge/packs/x/water/chanterelle/images/cap.webp"
PROFILE = {
    "id": "chanterelle-2", "sectionId": "edible", "kind": "profile", "title": p("Chanterelle", "Pfifferling"),
    "figures": [{"src": PIC, "alt": p("The cap", "Der Hut"), "credit": "Own photo"}],
    "qas": [{"title": p("Questions"), "items": [{"q": p("Can I eat it raw?"), "a": p("No. Cook it first.\nAt least 15 minutes.")},
                                                 {"q": p("Does it keep?"), "a": p("")}]}],
    "quotes": [{"source": p("Field guide, p. 112"), "text": p("Never eat a mushroom you can't name.\nNot even a little.")}],
    "features": [{"title": p("Features"), "rows": [{"label": p("Cap"), "value": p("Egg-yellow"), "picture": PIC},
                                                  {"label": p("Smell"), "value": p("Apricot")}]}],
    "lookalikes": [{"title": p("Look-alikes"), "items": [{"name": p("False chanterelle"), "text": p("True gills.\n- thin\n- orange"),
                                                          "picture": PIC},
                                                         {"name": p("Jack-o'-lantern"), "text": p("Grows in clusters on wood.")}]}],
    "seasons": [{"title": p("Season"), "rows": [{"label": p("Fruiting", "Fruchtkörper"), "months": [6, 7, 8, 9, 10]},
                                                {"label": p("Best"), "months": []}]}],
    "comparisons": [{"title": p("Which filter?"), "options": [
        {"name": p("Pump"), "what": p("A hand pump"), "good": p("Groups"), "bad": p("Heavy"), "when": p("Base camp")},
        {"name": p("Straw"), "what": p(""), "good": p("One person"), "bad": p("Slow"), "when": p("Day trips")}]}],
    "media": [{"title": p("Clips"), "items": [{"file": "Cleaning chanterelles.mp4", "label": p("Cleaning")},
                                              {"file": "call.mp3", "label": p("")}]}],
    "places": [{"title": p("Where I found them"), "items": [{"name": p("Beech wood"), "note": p("North slope"), "lat": 47.5, "lon": 9.25},
                                                            {"name": p("Spring"), "note": p(""), "lat": -33, "lon": 151.2}]}],
    "layout": [{"module": "qa", "wide": True}, {"module": "quote", "wide": False}, {"module": "features", "wide": False},
               {"module": "lookalike", "wide": True}, {"module": "season", "wide": True}, {"module": "comparison", "wide": True},
               {"module": "media", "wide": True}, {"module": "place", "wide": False}],
}
s4, t4 = bp.guide_to_files(PROFILE, lambda src: src.rsplit("/", 1)[1])
back4 = bp.files_to_guide(s4, t4, lambda meta: PIC if meta.get("file") == "images/cap.webp" else None)
check("an entry with every release 2 part reads back unchanged", back4 == PROFILE)
check("pictures of features and look-alikes name the entry's picture file",
      s4["features"][0]["rows"] == [{"picture": "images/cap.webp"}, {}] and s4["lookalikes"][0]["items"][0] == {"picture": "images/cap.webp"})
check("months, clip files and coordinates are in guide.json",
      s4["seasons"][0]["rows"][0]["months"] == [6, 7, 8, 9, 10] and s4["media"][0]["items"][1] == {"file": "call.mp3"}
      and s4["places"][0]["items"][1] == {"lat": -33, "lon": 151.2})
md4 = t4["en"]
check("Q&A: the question in bold, the answer's lines indented", "## Questions\n\n1. **Questions**\n   - **Can I eat it raw?** No. Cook it first.\n     At least 15 minutes." in md4)
check("a season row lists its months by name", "   - **Fruiting:** Jun, Jul, Aug, Sep, Oct" in md4 and "   - **Fruchtkörper:** Jun, Jul, Aug, Sep, Okt" in t4["de"])
check("a comparison's option has its four fields under it",
      "   - **Pump**\n     - **What it is:** A hand pump\n     - **Good for:** Groups\n     - **Downsides:** Heavy\n     - **Choose it when:** Base camp" in md4)
check("a look-alike's text may hold a list", "   - **False chanterelle** True gills.\n     - thin\n     - orange" in md4)
check("a place without a note is just its name", "   - **Spring**\n" in md4)
check("German section names", all(f"## {w}" in t4["de"] for w in ("Fragen", "Zitate", "Merkmale", "Verwechslungen", "Jahreskalender", "Vergleiche", "Video und Audio", "Orte")))


def refused4(change):
    try:
        bp.guide_to_files({**PROFILE, **change}, lambda src: src.rsplit("/", 1)[1])
    except bp.PackError:
        return True
    return False


check("a picture that isn't one of the entry's is refused",
      refused4({"features": [{"title": p("F"), "rows": [{"label": p("a"), "value": p("b"), "picture": "/elsewhere.webp"}]}]}))
check("months out of order or out of range are refused",
      refused4({"seasons": [{"title": p("S"), "rows": [{"label": p("a"), "months": [8, 6]}]}]})
      and refused4({"seasons": [{"title": p("S"), "rows": [{"label": p("a"), "months": [13]}]}]}))
check("a comparison with five options is refused",
      refused4({"comparisons": [{"title": p("C"), "options": [PROFILE["comparisons"][0]["options"][0]] * 5}]}))
check("a clip that isn't a media file is refused",
      refused4({"media": [{"title": p("M"), "items": [{"file": "../etc/passwd", "label": p("")}]}]})
      and refused4({"media": [{"title": p("M"), "items": [{"file": "notes.txt", "label": p("")}]}]}))
check("a place off the globe is refused", refused4({"places": [{"title": p("P"), "items": [{"name": p("x"), "note": p(""), "lat": 91, "lon": 0}]}]}))
check("a question with ** is refused", refused4({"qas": [{"title": p("Q"), "items": [{"q": p("a**b"), "a": p("c")}]}]}))

# An album: a pictures module with a look of its own. Its pictures are part of the entry's one list.
PICS = [f"/packs/x/images/{n}.webp" for n in ("a", "b", "c")]
ALBUM = {"id": "tour", "sectionId": "edible", "title": p("A tour", "Eine Tour"),
         "figures": [{"src": src, "alt": p(f"Picture {n}", f"Bild {n}")} for n, src in enumerate(PICS)],
         "layout": [{"module": "figures", "wide": False, "count": 1},
                    {"module": "figures", "wide": True, "count": 2, "look": "album", "title": p("The way up", "Der Aufstieg")}]}
s5, t5 = bp.guide_to_files(ALBUM, lambda src: src.rsplit("/", 1)[1])
back5 = bp.files_to_guide(s5, t5, lambda meta: "/packs/x/" + meta["file"])
check("an album reads back unchanged", back5 == ALBUM)
check("an album alone needs no newer Bothy", not bp.uses_entry_parts(ALBUM) and not bp.uses_entry_parts(s5))

check("an entry with parts needs a newer Bothy", bp.uses_entry_parts(ENTRY) and bp.uses_entry_parts(structure))
check("release 2 parts need it too", bp.uses_entry_parts({"id": "x", "fieldOrder": ["places"]}))
check("a how-to without a kind doesn't", not bp.uses_entry_parts(old) and not bp.uses_entry_parts(s2))

# BOTHY_KNOWLEDGE_FIXED_SECTIONS_V1: a Bothy makes no shelves or sections of its own, so the community can take any
# entry; the ones made before 0.1.19 can still be renamed and deleted. The community website, which uses the same page,
# keeps suggesting a section with an entry.
REPO = os.path.join(HERE, "..", "..")
editor = open(os.path.join(REPO, "services", "knowledge-editor", "server.py"), encoding="utf-8").read()
page = open(os.path.join(REPO, "web", "knowledge", "assets", "knowledge-edit-mode-v1.js"), encoding="utf-8").read()
check("no route makes a shelf or a section", '"/shelf/create"' not in editor and '"/section/create"' not in editor)
check("the ones made before can be changed and deleted",
      all(f'"/{what}/{do}"' in editor for what in ("shelf", "section") for do in ("update", "delete")))
check("the page offers a new section on the community website only", "/shelf/create" not in page
      and page.count("'/section/create'") == 1 and "mayAddSection = Boolean(window.BothyCommunity?.stateBadge)" in page)

# The Status dropdown next to the title shows what the page counted (bothy-icons.js moves the panel there).
shell = open(os.path.join(REPO, "web", "knowledge", "assets", "knowledge-hub-shell-v1.js"), encoding="utf-8").read()
html = open(os.path.join(REPO, "web", "knowledge", "index.html"), encoding="utf-8").read()
icons = open(os.path.join(REPO, "web", "assets", "case-ui", "bothy-icons.js"), encoding="utf-8").read()
check("the Status dropdown gets Knowledge's numbers", html.count('id="khStatusPanel"') == 1
      and "$('#khStatusPanel')" in shell and "into: ['#khStatusPanel']" in icons)

print(f"{failures} failure(s)")
sys.exit(1 if failures else 0)
