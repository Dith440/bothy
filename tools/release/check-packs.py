#!/usr/bin/env python3
"""Checks the knowledge-pack format: a made-up Knowledge category and Medical protocol, covering every field
variant the real content uses, are written as packs and read back; both must come back exactly the same.

    check-packs.py [REPO]

Exit status is the number of failures.
"""
import json
import os
import sys
import tempfile

repo = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "../.."))
sys.path.insert(0, os.path.join(repo, "services/knowledge-packs"))
import bothy_packs  # noqa: E402

L = lambda en, de: {"en": en, "de": de}

GUIDE_FULL = {
    "id": "boil-water", "sectionId": "purification", "title": L("Boil water", "Wasser abkochen"),
    "summary": L("Kill germs by boiling.", "Keime durch Kochen abtöten."), "outcome": L("Safe water.", "Sicheres Wasser."),
    "time": L("15 min", "15 Min."), "level": L("Beginner", "Einsteiger"), "risk": "general",
    "figures": [
        {"src": "/knowledge/assets/water/boil.svg", "alt": L("A pot: boiling", "Ein Topf: kochend"), "kind": "diagram",
         "legend": [L("Bring to a rolling boil", "Sprudelnd aufkochen"), L("Let it cool", "Abkühlen lassen")]},
        {"src": "/knowledge/source-images/water/book.webp", "alt": L("Book page [crop]", "Buchseite [Ausschnitt]"),
         "kind": "page", "page": 42, "sourceId": "water-book"},
    ],
    "tools": [L("Pot", "Topf"), L("Heat source", "Wärmequelle")],
    "warning": {"title": L("Not for chemicals", "Nicht bei Chemikalien"), "text": L("Boiling won't remove fuel.", "Kochen entfernt keinen Kraftstoff.")},
    "steps": [{"title": L("Heat", "Erhitzen"), "body": L("Bring water to a boil: 1 minute.", "Wasser 1 Minute kochen.")},
              {"title": L("Cool", "Abkühlen"), "body": L("", "")}],
    "checks": [L("Bubbles rise", "Blasen steigen")], "mistakes": [L("Too short", "Zu kurz")],
    "sourceRefs": [{"sourceId": "water-book", "pages": "40-42", "page": 40, "note": L("Boiling times", "Kochzeiten")},
                   {"sourceId": "water-book", "pages": "x", "page": "x", "note": L("", "")}],
    "externalRefs": [{"sourceId": "who", "note": L("WHO guidance", "WHO-Leitfaden")}],
    "keywords": {"en": ["boil", "germs"], "de": ["kochen"]},
    "categoryId": "water",
    "parameters": [{"name": L("Time", "Zeit"), "value": L("1 min: sea level", "1 Min.: Meereshöhe"), "meaning": L("Minimum", "Mindestens")}],
    "commands": [{"title": L("Timer", "Timer"), "code": "sleep 60 && echo done", "note": L("Shell", "Shell")}],
    "actions": [{"label": L("Open calculator", "Rechner öffnen"), "href": "/tools/#units", "external": False}],
}
GUIDE_PLAIN = {k: v for k, v in GUIDE_FULL.items() if k not in ("parameters", "commands", "actions", "categoryId")}
GUIDE_PLAIN = dict(GUIDE_PLAIN, id="store-water", figures=[], sourceRefs=[], externalRefs=[], keywords=["water", "storage"])
GUIDE_PAIRS = dict(GUIDE_PLAIN, id="rain-water", keywords=[L("rain", "Regen"), L("roof", "Dach")])

CONTENT = {
    "schemaVersion": 13, "release": "TEST", "generated": "2026-11-03", "publishedCategoryIds": ["water"],
    "sources": [{"id": "water-book", "title": L("Water", "Wasser"), "year": 2020}],
    "verificationSources": [{"id": "who", "title": L("WHO", "WHO"), "url": "https://who.int"}],
    "categories": {"water": {
        "id": "water", "intro": L("Water", "Wasser"), "startGuideId": "boil-water",
        "sections": {"purification": {"description": L("Make it safe", "Sicher machen"), "guideIds": ["boil-water"]}},
        "guides": [GUIDE_FULL, GUIDE_PLAIN, GUIDE_PAIRS],
        "lexicon": [{"id": "potable", "title": L("Potable", "Trinkbar"), "definition": L("Safe", "Sicher")}],
        "references": [{"id": "table", "type": "table", "rows": [[1, 2]]}], "sourceIds": ["water-book"],
    }},
}
MEDICAL = {
    "docs": [{"id": "guide", "code": "S3", "file": "guide.pdf", "pages": 10}],
    "visuals": [{"id": "fig", "doc": "guide", "page": 2, "image": "assets/figures/fig.webp", "thumb": "assets/figures/thumbs/fig.webp",
                 "title": L("Figure", "Abbildung")}],
    "protocols": [{"id": "cpr", "icon": "CPR", "category": "arrest", "severity": "priority", "professional": False,
                   "title": L("CPR", "Reanimation"), "summary": L("Push hard.", "Fest drücken."),
                   "red": {"en": ["Not breathing"], "de": ["Keine Atmung"]},
                   "steps": {"en": ["Call for help: 112.", "Push."], "de": ["Hilfe rufen: 112.", "Drücken."]},
                   "avoid": {"en": [], "de": []}, "sources": [{"doc": "guide", "page": 3}], "visuals": ["fig"]}],
}

failures = 0
with tempfile.TemporaryDirectory() as tmp:
    def copy(src, dest):
        with open(dest, "w") as fh:
            fh.write(src)

    bothy_packs.pack_from_content(CONTENT, os.path.join(tmp, "k"), {"id": "test", "private": False},
                                  copy, lambda src: {"licence": "CC0"})
    problems = bothy_packs.check_round_trip(CONTENT, os.path.join(tmp, "k"))
    exact = json.dumps(CONTENT) == json.dumps(bothy_packs.read_pack(os.path.join(tmp, "k")))
    print(f"knowledge pack: {len(problems)} difference(s), key order {'kept' if exact else 'changed'}")
    for p in problems:
        print("  FAIL", p)
    failures += len(problems) + (0 if exact else 1)

    compiled = bothy_packs.compile_packs([os.path.join(tmp, "k")])
    src = compiled["categories"]["water"]["guides"][0]["figures"][0]["src"]
    ok = src == "/knowledge/packs/test/water/boil-water/images/boil.svg"
    print(f"compiled figure URL: {src} ({'ok' if ok else 'FAIL'})")
    failures += 0 if ok else 1

    bothy_packs.medical_pack_from_content(MEDICAL, os.path.join(tmp, "m"), {"id": "med"}, copy, lambda src: {})
    problems = bothy_packs.diff(MEDICAL, bothy_packs.read_medical_pack(os.path.join(tmp, "m")))
    print(f"medical pack: {len(problems)} difference(s)")
    for p in problems:
        print("  FAIL", p)
    failures += len(problems)

js = "[\n    {id:'a', n:3, ok:true, x:null, t:{en:'It\\'s \"fine\"',de:'\\u00fc'}, l:[1, -2.5,]}, // note\n  ]"
parsed = bothy_packs.js_literal(js)
ok = parsed == [{"id": "a", "n": 3, "ok": True, "x": None, "t": {"en": "It's \"fine\"", "de": "ü"}, "l": [1, -2.5]}]
print(f"script reader: {'ok' if ok else 'FAIL ' + repr(parsed)}")
failures += 0 if ok else 1

print(f"{failures} failure(s)")
sys.exit(min(failures, 100))
