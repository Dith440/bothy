#!/usr/bin/env python3
"""Checks the knowledge-pack format: a made-up Knowledge category and Medical protocol, covering every field
variant the real content uses, are written as packs and read back; both must come back exactly the same.
Then pack files: a backup export installs back unchanged, a shareable export leaves out every picture without an
open licence, and harmful pack files (unsafe paths, links, scripts, other file types) are refused.

    check-packs.py [REPO]

Exit status is the number of failures.
"""
import base64
import json
import os
import sys
import tempfile
import zipfile

repo = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "../.."))
sys.path.insert(0, os.path.join(repo, "services/knowledge-packs"))
import bothy_packs  # noqa: E402
import bothy_pack_files  # noqa: E402

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")
SVG = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>'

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
        "visualGuides": [{"id": "crop", "image": "/knowledge/source-images/water/visual.webp", "title": L("Crop", "Ausschnitt")},
                         {"id": "drawn", "image": "/knowledge/assets/water/visual.svg", "title": L("Drawn", "Gezeichnet")}],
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
        with open(dest, "wb") as fh:
            fh.write(SVG if dest.endswith(".svg") else PNG)

    def licence(src):  # drawn pictures are open, crops from books aren't
        return {"licence": "CC0" if "/assets/" in src else "unknown: private use only, not shareable"}

    bothy_packs.pack_from_content(CONTENT, os.path.join(tmp, "k"), {"id": "test", "private": False, "licence": "CC BY-SA 4.0"},
                                  copy, licence)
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
    visual = compiled["categories"]["water"]["visualGuides"][0]["image"]
    ok = visual == "/knowledge/packs/test/water/_images/visual.webp"
    print(f"compiled category picture URL: {visual} ({'ok' if ok else 'FAIL'})")
    failures += 0 if ok else 1

    def check(name, ok, detail=""):
        global failures
        print(f"{name}: {'ok' if ok else 'FAIL ' + str(detail)}")
        failures += 0 if ok else 1

    out, root, stage = (os.path.join(tmp, x) for x in ("out", "packs", "stage"))
    backup = bothy_pack_files.export(os.path.join(tmp, "k"), out)
    installed = bothy_pack_files.install(backup["file"], root, stage)
    check("backup export installs back unchanged",
          not bothy_packs.diff(bothy_packs.read_pack(os.path.join(tmp, "k")), bothy_packs.read_pack(os.path.join(root, installed["id"]))))
    share = bothy_pack_files.export(os.path.join(tmp, "k"), out, shareable=True, new_id="test-shared")
    bothy_pack_files.install(share["file"], root, stage)
    shared_dir = os.path.join(root, "test-shared")
    content = bothy_packs.read_pack(shared_dir, "pack", "/knowledge/packs/test-shared")
    cat = content["categories"]["water"]
    check("shareable export keeps only open pictures",
          all(bothy_pack_files.is_open(p["licence"]) for p in bothy_pack_files.pictures(shared_dir))
          and len(share["leftOut"]) == 2, share["leftOut"])
    check("shareable export drops what shows them",
          [v["id"] for v in cat["visualGuides"]] == ["drawn"] and len(cat["guides"][0]["figures"]) == 1,
          (cat["visualGuides"], cat["guides"][0]["figures"]))
    check("shareable pack is marked shareable", json.load(open(os.path.join(shared_dir, "pack.json")))["private"] is False)
    one = bothy_pack_files.export(os.path.join(tmp, "k"), out, guides=["water/rain-water"], new_id="one-guide")
    got = bothy_pack_files.install(one["file"], root, stage)
    check("one-guide export", got["summary"]["guides"] == 1 and got["summary"]["categories"] == 1, got["summary"])
    try:
        bothy_pack_files.install(backup["file"], root, stage)
        check("installing over an existing pack is refused", False)
    except bothy_packs.PackError:
        check("installing over an existing pack is refused", True)
    check("replace keeps the old pack aside", bool(bothy_pack_files.install(backup["file"], root, stage, mode="replace")["replaced"]))

    def bad_zip(name, entries, link=None):
        path = os.path.join(tmp, name + ".zip")
        with zipfile.ZipFile(path, "w") as zf:
            for arc, data in entries.items():
                zf.writestr(arc, data)
            if link:
                info = zipfile.ZipInfo(link)
                info.external_attr = 0o120777 << 16
                zf.writestr(info, "/etc/passwd")
        return path

    good = {"evil/pack.json": json.dumps({"format": bothy_packs.FORMAT, "kind": "knowledge", "id": "evil", "categoryOrder": [],
                                          "content": {}, "contentOrder": ["categories"]}), "evil/sources.json": "{}"}
    harmful = {
        "path outside the pack": bad_zip("a", {**good, "evil/../../etc/cron.d/x.json": "{}"}),
        "absolute path": bad_zip("b", {**good, "/etc/x.json": "{}"}),
        "link": bad_zip("c", good, link="evil/link.json"),
        "two folders": bad_zip("d", {**good, "other/pack.json": "{}"}),
        "program file": bad_zip("e", {**good, "evil/run.sh": "rm -rf /"}),
        "SVG with a script": bad_zip("f", {**good, "evil/x/_images/a.svg": "<svg onload='alert(1)'/>"}),
        "folder and id differ": bad_zip("g", {k.replace("evil/", "other/"): v for k, v in good.items()}),
        "not a zip": os.path.join(tmp, "k", "pack.json"),
    }
    for name, path in harmful.items():
        result = bothy_pack_files.inspect(path, root, stage)
        check(f"harmful pack file refused ({name})", not result["ok"], result)
    check("a clean minimal pack file is accepted", bothy_pack_files.inspect(bad_zip("h", good), root, stage)["ok"])
    dups = []
    merged = bothy_packs.compile_packs([os.path.join(root, n) for n in sorted(os.listdir(root))], duplicates=dups)
    ids = [g["id"] for g in merged["categories"]["water"]["guides"]]
    check("a guide in two packs is shown once, and reported", len(ids) == len(set(ids)) and len(dups) > 0, (ids, dups))
    community = os.path.join(root, "aaa-community")  # sorts first by name, but is from the community collection
    import shutil
    shutil.copytree(os.path.join(root, "test"), community)
    meta = json.load(open(os.path.join(community, "pack.json")))
    meta.update({"id": "aaa-community", "readOnly": True, "origin": {"catalogue": "https://example.org/catalogue.json"}})
    json.dump(meta, open(os.path.join(community, "pack.json"), "w"))
    report = bothy_packs.build(root, os.path.join(tmp, "build"))
    shown = {d["shown"] for d in report.get("duplicates", []) if d["guide"] == "water/boil-water"}
    check("your own pack wins over a community pack with the same guide", "aaa-community" not in shown and shown, report.get("duplicates"))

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
