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
    "warning": {"title": L("Not for chemicals", "Nicht bei Chemikalien"), "text": L("Boiling won't remove fuel.\nOr salt.", "Kochen entfernt keinen Kraftstoff.")},
    "steps": [{"title": L("Heat", "Erhitzen"), "body": L("Bring water to a boil: 1 minute.\n- at sea level\n2. then wait", "Wasser 1 Minute kochen.\nDann warten.")},
              {"title": L("Cool", "Abkühlen"), "body": L("", "")}],
    "notes": [{"title": L("At altitude", "In der Höhe"), "text": L("Boil 3 minutes.\nAbove 2,000 m.", "3 Minuten kochen.")},
              {"title": L("", ""), "text": L("", "")},
              {"title": L("Kit", "Ausrüstung"), "icon": "backpack", "text": L("Pot\nLid", "Topf"), "color": "amber", "style": "list"}],
    "checks": [L("Bubbles rise", "Blasen steigen")], "mistakes": [L("Too short", "Zu kurz")],
    "sourceRefs": [{"sourceId": "water-book", "pages": "40-42", "page": 40, "note": L("Boiling times", "Kochzeiten")},
                   {"sourceId": "water-book", "pages": "x", "page": "x", "note": L("", "")}],
    "externalRefs": [{"sourceId": "who", "note": L("WHO guidance", "WHO-Leitfaden")}],
    "keywords": {"en": ["boil", "germs"], "de": ["kochen"]},
    "categoryId": "water",
    "parameters": [{"name": L("Time", "Zeit"), "value": L("1 min: sea level", "1 Min.: Meereshöhe"), "meaning": L("Minimum", "Mindestens")}],
    "commands": [{"title": L("Timer", "Timer"), "code": "sleep 60 && echo done", "note": L("Shell", "Shell")}],
    "actions": [{"label": L("Open calculator", "Rechner öffnen"), "href": "/tools/#units", "external": False}],
    "layout": [{"module": "steps", "wide": True}, {"module": "note", "wide": False}, {"module": "warning", "wide": True}],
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
    # Values the pages put into their markup: a pack can't bring code in them (each case changes one value of good content).
    def refused(content):
        try:
            bothy_packs.check_values(content)
            return False
        except bothy_packs.PackError:
            return True
    bad = 'x"><img src=x onerror=alert(1)>'
    protocol, guide = MEDICAL["protocols"][0], GUIDE_FULL
    for name, content in {
        "a protocol's severity": {"protocols": [dict(protocol, severity=bad)]},
        "a protocol's id": {"protocols": [dict(protocol, id=bad)]},
        "a document's status": {"docs": [dict(MEDICAL["docs"][0], status=bad)]},
        "a guide's section": {"categories": {"water": {"guides": [dict(guide, sectionId=bad)]}}},
        "a category's id": {"categories": {bad: {"guides": []}}},
        "an own section's colour": {"guides": [dict(guide, notes=[dict(guide["notes"][2], color=bad)])]},
        "a document's address": {"docs": [dict(MEDICAL["docs"][0], url="java\tscript:alert(1)")]},
        "an action's address": {"guides": [dict(guide, actions=[{"label": L("x", "x"), "href": "JavaScript:alert(1)"}])]},
    }.items():
        check(f"code in {name} is refused", refused(content))
    check("ordinary content, with < and quotes in its texts, is accepted", not refused(
        {**CONTENT, "extra": {"title": L('Water < 5 °C: "cold"', "Wasser < 5 °C")}}) and not refused(MEDICAL))
    evil = os.path.join(tmp, "evil-medical")
    bothy_packs.medical_pack_from_content({**MEDICAL, "protocols": [dict(protocol, severity=bad)]}, evil,
                                          {"id": "evil-medical", "title": L("x", "x"), "version": "1"}, copy, lambda s: {})
    try:
        bothy_pack_files._validate(evil)
        check("the import refuses a medical pack with code in it", False)
    except bothy_packs.PackError:
        check("the import refuses a medical pack with code in it", True)
    check("a clean minimal pack file is accepted", bothy_pack_files.inspect(bad_zip("h", good), root, stage)["ok"])
    dups = []
    merged = bothy_packs.compile_packs([os.path.join(root, n) for n in sorted(os.listdir(root))], duplicates=dups)
    ids = [g["id"] for g in merged["categories"]["water"]["guides"]]
    # A document (PDF) a source points to: in the pack's _files/, with its licence.
    pdf_pack = os.path.join(root, "test")
    os.makedirs(os.path.join(pdf_pack, "_files"), exist_ok=True)
    with open(os.path.join(pdf_pack, "_files", "book.pdf"), "wb") as fh:
        fh.write(b"%PDF-1.4\n%test\n")
    json.dump({"origin": "/_files/book.pdf", "author": "A", "source": "S", "licence": "All rights reserved"},
              open(os.path.join(pdf_pack, "_files", "book.json"), "w"))
    srcs = json.load(open(os.path.join(pdf_pack, "sources.json"), encoding="utf-8"))
    srcs["sources"][0]["localPath"] = "/_files/book.pdf"
    json.dump(srcs, open(os.path.join(pdf_pack, "sources.json"), "w", encoding="utf-8"))
    linked = bothy_packs.read_pack(pdf_pack, "pack", "/knowledge/packs/test")["sources"][0]["localPath"]
    check("a source's PDF points into the pack", linked == "/knowledge/packs/test/_files/book.pdf", linked)
    pdf_share = bothy_pack_files.export(pdf_pack, out, shareable=True, new_id="pdf-shared")
    bothy_pack_files.install(pdf_share["file"], root, stage)
    shared_src = json.load(open(os.path.join(root, "pdf-shared", "sources.json"), encoding="utf-8"))["sources"][0]
    check("sharing leaves out a PDF that isn't free, and keeps the source cited",
          shared_src["localPath"] == "" and shared_src["id"] == "water-book"
          and not os.path.exists(os.path.join(root, "pdf-shared", "_files", "book.pdf")), shared_src)

    # Every PDF that comes in with a pack is rewritten without active content (bothy_pdf_clean); one that can't be
    # opened stops the import.
    try:
        import pikepdf
    except ImportError:
        pikepdf = None
        print("PDF cleaning: skipped (python3-pikepdf is missing)")
    if pikepdf:
        import io
        import shutil
        N = pikepdf.Name

        def pdf_bytes(risky=False, password=None):
            doc = pikepdf.new()
            doc.add_blank_page()
            if risky:
                doc.Root.OpenAction = pikepdf.Dictionary(S=N.JavaScript, JS=pikepdf.String("app.alert(1)"))
                spec = pikepdf.Dictionary(Type=N.Filespec, F=pikepdf.String("a.exe"),
                                          EF=pikepdf.Dictionary(F=doc.make_stream(b"embedded program")))
                doc.Root.Names = pikepdf.Dictionary(EmbeddedFiles=pikepdf.Dictionary(Names=pikepdf.Array([pikepdf.String("a.exe"), spec])))
                link = lambda uri: pikepdf.Dictionary(Type=N.Annot, Subtype=N.Link, Rect=[0, 0, 10, 10],
                                                      A=pikepdf.Dictionary(S=N.URI, URI=pikepdf.String(uri)))
                doc.pages[0].Annots = doc.make_indirect(pikepdf.Array([link("https://example.org/"), link("javascript:alert(1)")]))
            buf = io.BytesIO()
            doc.save(buf, encryption=pikepdf.Encryption(owner="o", user=password) if password else False)
            return buf.getvalue()

        def pdf_pack_file(data, new_id):
            src = os.path.join(tempfile.mkdtemp(), "test")
            shutil.copytree(pdf_pack, src)
            with open(os.path.join(src, "_files", "book.pdf"), "wb") as fh:
                fh.write(data)
            json.dump({"origin": "/_files/book.pdf", "author": "A", "source": "S", "licence": "CC BY 4.0"},
                      open(os.path.join(src, "_files", "book.json"), "w"))
            return bothy_pack_files.export(src, out, shareable=True, new_id=new_id)["file"]

        got = bothy_pack_files.install(pdf_pack_file(pdf_bytes(risky=True), "pdf-risky"), root, stage)
        kept = open(os.path.join(root, "pdf-risky", "_files", "book.pdf"), "rb").read()
        with pikepdf.open(io.BytesIO(kept)) as doc:
            uris = [str(a.A.get("/URI", "")) for a in doc.pages[0].Annots]
            left = [k for k in ("/OpenAction", "/Names") if k in doc.Root and (k != "/Names" or "/EmbeddedFiles" in doc.Root.Names)]
        check("an installed pack's PDF loses its script, attached file and javascript: link, and keeps its web link",
              got["pdfsCleaned"] == 1 and not left and b"app.alert" not in kept and uris == ["https://example.org/", ""],
              (got.get("pdfsCleaned"), left, uris))
        plain = pdf_bytes()
        got = bothy_pack_files.install(pdf_pack_file(plain, "pdf-plain"), root, stage)
        check("a PDF without active content is installed as it was", got["pdfsCleaned"] == 0
              and open(os.path.join(root, "pdf-plain", "_files", "book.pdf"), "rb").read() == plain, got.get("pdfsCleaned"))
        for data, new_id, reason, what in ((pdf_bytes(password="secret"), "pdf-locked", "password-protected", "a locked PDF"),
                                           (b"%PDF-1.4\n%test\n", "pdf-broken", "isn't a readable PDF", "a broken PDF")):
            try:
                bothy_pack_files.install(pdf_pack_file(data, new_id), root, stage)
                problem = "installed"
            except bothy_pack_files.PackError as exc:
                problem = str(exc)
            check(f"a pack with {what} isn't installed",
                  reason in problem and not os.path.exists(os.path.join(root, new_id)), problem)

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
    # A small pack of your own that sorts first must not hide what a bigger pack says about the same category.
    small = os.path.join(tmp, "merge", "aa-small")
    bothy_packs.pack_from_content({"schemaVersion": 13, "release": "x", "publishedCategoryIds": ["water"], "sources": [],
                                   "verificationSources": [], "categories": {"water": {
                                       "id": "water", "intro": L("", ""), "sections": {"storage": {"description": L("", "")}},
                                       "guides": [dict(GUIDE_PLAIN, id="my-own-guide", sectionId="storage")],
                                       "lexicon": [], "references": []}}},
                                  small, {"id": "aa-small", "private": True}, copy, licence)
    merged = bothy_packs.compile_packs([small, os.path.join(tmp, "k")])
    water = merged["categories"]["water"]
    # A shelf of your own, with a section of its own and a free page with pictures.
    shelf_pack = os.path.join(tmp, "shelf", "shelf-pack")
    bothy_packs.pack_from_content({"schemaVersion": 13, "release": "x", "publishedCategoryIds": ["fishing"], "sources": [],
                                   "verificationSources": [], "categories": {"fishing": {
                                       "id": "fishing", "title": L("Fishing", "Fischen"), "icon": "water", "group": "essentials",
                                       "custom": True, "intro": L("", ""),
                                       "sections": {"knots-and-lines": {"title": L("Knots and lines", "Knoten und Schnüre"),
                                                                        "description": L("", ""), "custom": True}},
                                       "pages": [{"id": "seasons", "title": L("Seasons", "Saison"), "blocks": [
                                           {"type": "heading", "text": L("Spring", "Frühling")},
                                           {"type": "text", "text": L("Trout\nand pike.", "Forelle\nund Hecht.")},
                                           {"type": "image", "src": "/_images/fishing/mine.webp", "alt": L("Mine", "Meins")},
                                           {"type": "image", "src": "/_images/fishing/book.webp", "alt": L("Book", "Buch")}]}],
                                       "guides": [dict(GUIDE_PLAIN, id="tie-a-hook", sectionId="knots-and-lines")],
                                       "lexicon": [], "references": []}}},
                                  shelf_pack, {"id": "shelf-pack", "private": False, "licence": "CC BY-SA 4.0"}, copy,
                                  lambda src: {"author": "T", "source": "S", "licence": "CC0" if "mine" in src else "private"})
    fishing = bothy_packs.compile_packs([shelf_pack])["categories"]["fishing"]
    blocks = fishing["pages"][0]["blocks"]
    check("a shelf of your own keeps its name, section and page",
          fishing["title"]["de"] == "Fischen" and fishing["sections"]["knots-and-lines"]["title"]["en"] == "Knots and lines"
          and [b["type"] for b in blocks] == ["heading", "text", "image", "image"], fishing.keys())
    check("page pictures point into the pack", blocks[2]["src"] == "/knowledge/packs/shelf-pack/fishing/_images/mine.webp", blocks[2])
    shared = bothy_pack_files.export(shelf_pack, out, shareable=True, new_id="shelf-shared")
    bothy_pack_files.install(shared["file"], root, stage)
    shared_blocks = bothy_packs.read_pack(os.path.join(root, "shelf-shared"))["categories"]["fishing"]["pages"][0]["blocks"]
    check("sharing leaves out a page's private picture, and keeps the rest",
          [b.get("alt", {}).get("en") for b in shared_blocks if b["type"] == "image"] == ["Mine"] and len(shared_blocks) == 3, shared_blocks)
    one_guide = bothy_pack_files.export(shelf_pack, out, guides=["fishing/tie-a-hook"], new_id="hook-guide")
    got = bothy_packs.read_pack(os.path.join(root, bothy_pack_files.install(one_guide["file"], root, stage)["id"]))["categories"]["fishing"]
    check("sharing one guide takes its shelf's name and its section's name along",
          got.get("title", {}).get("en") == "Fishing" and got["sections"]["knots-and-lines"]["title"]["en"] == "Knots and lines", got.keys())

    check("merging keeps the bigger pack's category texts, lists and sections",
          water["intro"] == CONTENT["categories"]["water"]["intro"] and len(water["visualGuides"]) == 2
          and len(water["lexicon"]) == 1 and {"storage", "purification"} <= set(water["sections"])
          and {g["id"] for g in water["guides"]} >= {"my-own-guide", "boil-water"}, water.get("intro"))

    bothy_packs.medical_pack_from_content(MEDICAL, os.path.join(tmp, "m"), {"id": "med"}, copy, lambda src: {})
    # A pack without medications.json reads back with empty medication lists (the Medication tab's shape).
    expected = {**{key: [] for key in bothy_packs.MEDICATION_KEYS}, **MEDICAL}
    problems = bothy_packs.diff(expected, bothy_packs.read_medical_pack(os.path.join(tmp, "m")))
    print(f"medical pack: {len(problems)} difference(s)")
    for p in problems:
        print("  FAIL", p)
    failures += len(problems)

# The community catalogue: signed by the collection, checked by every Bothy; packs for a newer Bothy are marked.
def catalogue_checks():
    import base64
    import pathlib
    import bothy_pack_files
    try:
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
        from cryptography.hazmat.primitives import serialization
    except ImportError:
        print("catalogue signature: skipped (python3-cryptography is missing)")
        return 0
    bad = 0
    def say(name, ok, detail=""):
        nonlocal bad
        print(("  ok   " if ok else "  FAIL ") + name + ("" if ok else f": {detail}"))
        bad += 0 if ok else 1
    tmp = tempfile.mkdtemp()
    key = Ed25519PrivateKey.generate()
    public = base64.b64encode(key.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)).decode()
    other = base64.b64encode(Ed25519PrivateKey.generate().public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)).decode()
    entry = {"id": "test", "kind": "knowledge", "version": "1.0.0", "file": "packs/test-1.0.0.bothy-pack.zip",
             "sha256": "0" * 64, "size": 10}
    catalogue = {"format": bothy_pack_files.CATALOGUE_FORMAT, "name": "test", "updated": "",
                 "packs": [entry, dict(entry, id="later", minBothy="99.0.0")]}
    path = pathlib.Path(tmp, "catalogue.json")
    raw = json.dumps(catalogue).encode()
    path.write_bytes(raw)
    url = path.as_uri()
    sig = pathlib.Path(tmp, "catalogue.json.sig")

    def reads(k):
        try:
            return bool(bothy_pack_files.read_catalogue(url, key=k)["packs"])
        except Exception:
            return False
    say("an unsigned catalogue is refused when a key is set", not reads(public))
    sig.write_text(base64.b64encode(key.sign(raw)).decode())
    say("a signed catalogue is accepted", reads(public))
    say("a signature from another key is refused", not reads(other))
    path.write_bytes(raw.replace(b'"test"', b'"tast"'))
    say("a changed catalogue is refused", not reads(public))
    say("another collection without a key is read unsigned", reads(None))
    say("the collection's own address needs its key", bothy_pack_files.catalogue_key(bothy_pack_files.DEFAULT_CATALOGUE) == bothy_pack_files.CATALOGUE_KEY)
    say("another address uses the configured key, or none", bothy_pack_files.catalogue_key("https://x.example/c.json", "K") == "K"
        and bothy_pack_files.catalogue_key("https://x.example/c.json") is None)
    states = {e["id"]: e["state"] for e in bothy_pack_files.catalogue_status(catalogue, tempfile.mkdtemp(), this_bothy=(0, 1, 1))}
    say("a pack for a newer Bothy is marked, an ordinary one is new", states == {"test": "new", "later": "newer"}, states)

    # Packs the collection withdrew: removed from Bothys that installed them from it, never from anyone's own packs.
    withdrawn = {"format": bothy_pack_files.CATALOGUE_FORMAT, "name": "test", "updated": "", "packs": [entry],
                 "withdrawn": [{"id": "gone", "kind": "knowledge", "version": "1.0.2", "withdrawn": "2026-11-24"},
                               {"id": "mine", "kind": "knowledge", "version": "1.0.2"}, {"id": "../bad", "kind": "x"}]}
    raw = json.dumps(withdrawn).encode()
    path.write_bytes(raw)
    sig.write_text(base64.b64encode(key.sign(raw)).decode())
    read = bothy_pack_files.read_catalogue(url, key=public)
    say("the catalogue's withdrawn packs are read, bad entries skipped", [w["id"] for w in read["withdrawn"]] == ["gone", "mine"], read["withdrawn"])
    packs = tempfile.mkdtemp()
    for pid, origin in (("gone", {"catalogue": url, "version": "1.0.1"}), ("mine", None), ("elsewhere", {"catalogue": "https://x.example/c.json"})):
        os.makedirs(os.path.join(packs, pid))
        meta = {"id": pid, "kind": "knowledge", "version": "1.0.1", **({"origin": origin} if origin else {})}
        pathlib.Path(packs, pid, "pack.json").write_text(json.dumps(meta))
    read["withdrawn"].append({"id": "elsewhere", "kind": "knowledge", "version": "1.0.2"})
    states = {e["id"]: e["state"] for e in bothy_pack_files.catalogue_status(read, packs, this_bothy=(0, 1, 1))}
    say("an installed pack the collection withdrew is offered for removal, own and other packs are not",
        states == {"test": "new", "gone": "withdrawn"}, states)
    kept = os.path.join(tempfile.mkdtemp(), "kept")
    result = bothy_pack_files.withdraw_entry({"id": "gone"}, packs, kept)
    say("removing it moves it aside instead of deleting it",
        not os.path.exists(os.path.join(packs, "gone")) and os.path.isfile(os.path.join(result["kept"], "pack.json")))
    try:
        bothy_pack_files.withdraw_entry({"id": "mine"}, packs, kept)
        say("an own pack is never removed", False, "it was removed")
    except bothy_pack_files.PackError:
        say("an own pack is never removed", os.path.isdir(os.path.join(packs, "mine")))
    print(f"catalogue signature: {bad} failure(s)")
    return bad


failures += catalogue_checks()

js = "[\n    {id:'a', n:3, ok:true, x:null, t:{en:'It\\'s \"fine\"',de:'\\u00fc'}, l:[1, -2.5,]}, // note\n  ]"
parsed = bothy_packs.js_literal(js)
ok = parsed == [{"id": "a", "n": 3, "ok": True, "x": None, "t": {"en": "It's \"fine\"", "de": "ü"}, "l": [1, -2.5]}]
print(f"script reader: {'ok' if ok else 'FAIL ' + repr(parsed)}")
failures += 0 if ok else 1

print(f"{failures} failure(s)")
sys.exit(min(failures, 100))
