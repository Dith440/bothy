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

check("an entry with parts needs a newer Bothy", bp.uses_entry_parts(ENTRY) and bp.uses_entry_parts(structure))
check("a how-to without a kind doesn't", not bp.uses_entry_parts(old) and not bp.uses_entry_parts(s2))

print(f"{failures} failure(s)")
sys.exit(1 if failures else 0)
