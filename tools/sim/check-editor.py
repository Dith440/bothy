#!/usr/bin/env python3
"""Checks the Knowledge editor end to end on a test device (the simulator): run as root inside it.

    python3 check-editor.py [--roundtrip]

Uses its own throwaway packs (zz-editor-check, zz-editor-med) and removes them afterwards, with the pack files it
exports into the Files inbox. With --roundtrip it also
copies every installed knowledge pack to a throwaway pack, saves each guide through the editor unchanged and
checks that the files come out the same. It makes a Settings session itself (root can read the session key), so
no PIN is typed. Don't run it on a device you use: it rebuilds the Knowledge content several times.
"""
import base64
import hashlib
import hmac
import io
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, "/usr/local/lib/bothy")
import bothy_conf  # noqa: E402

BASE = "http://127.0.0.1/api/settings/gateway/knowledge-editor"
DIRECT = "http://127.0.0.1:8101/api/knowledge-editor"
PACKS = bothy_conf.content("knowledge/packs")
OUT = "/var/lib/bothy-knowledge"
TEST_PACK, TEST_MED, COPY_PREFIX = "zz-editor-check", "zz-editor-med", "zz-roundtrip-"
INBOX = os.path.join(bothy_conf.content("bothy-transfer"), "inbox")
KEPT = os.path.join(os.path.dirname(PACKS), ".replaced")
TRASH_PACKS = os.path.join(os.path.dirname(PACKS), ".trash-packs")  # removed packs, restorable from Files › Packs
STARTED = time.time()  # trash entries the check itself makes are newer than this
failures = []


def b64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def session():
    sec = json.load(open("/etc/bothy-settings/security.json"))
    secret = base64.urlsafe_b64decode(sec["session_secret"] + "=" * (-len(sec["session_secret"]) % 4))
    now = int(time.time())
    payload = {"v": 1, "ip": "127.0.0.1", "local": True, "csrf": b64url(secrets.token_bytes(24)), "iat": now,
               "exp": now + 900, "nonce": b64url(secrets.token_bytes(16))}
    encoded = b64url(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode())
    sig = b64url(hmac.new(secret, encoded.encode(), hashlib.sha256).digest())
    return f"{encoded}.{sig}", payload["csrf"]


COOKIE, CSRF = session()
TOKEN = open("/etc/bothy-api-gateway/knowledge-editor.env").read().strip().split("=", 1)[1]


def call(path, body=None, query="", cookie=True, csrf=True, direct=False, token=True):
    url = (DIRECT if direct else BASE) + path + (("?" + query) if query else "")
    headers = {"Origin": "http://127.0.0.1"}
    if cookie:
        headers["Cookie"] = f"bothy_settings_session={COOKIE}"
    if csrf:
        headers["X-Bothy-CSRF"] = CSRF
    if direct and token:
        headers["X-Bothy-Gateway"] = TOKEN
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    for attempt in range(3):
        req = urllib.request.Request(url, data=data, headers=headers, method="POST" if body is not None else "GET")
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            raw = e.read()
            try:
                answer = json.loads(raw)
            except ValueError:
                return e.code, {"raw": raw[:200].decode("utf-8", "replace")}
            # The gateway's rate limit is part of what's checked elsewhere; here the checks just wait for it.
            if e.code == 429 and attempt < 2:
                time.sleep(min(int(answer.get("retry_after") or 5), 70) + 1)
                continue
            return e.code, answer


def check(name, cond, detail=""):
    print(("  ok    " if cond else "  FAIL  ") + name + ("" if cond else f"  -> {detail}"))
    if not cond:
        failures.append(name)


def png(color=(200, 80, 40), size=(2400, 1200)):
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, "PNG")
    return base64.b64encode(buf.getvalue()).decode()


def own_shelf(cat, title, sections=None):
    """A shelf of one's own, as Bothy made them until 0.1.18: no route makes them any more."""
    path = os.path.join(PACKS, "my-guides")
    if not os.path.isdir(path):
        call("/packs/create", {"id": "my-guides", "kind": "knowledge", "title": "My entries", "licence": "CC BY-SA 4.0"})
    owner = os.stat(path)
    info = {"id": cat, "intro": {"en": "", "de": ""}, "sourceIds": [], "guideOrder": [],
            "sections": {sid: {"title": {"en": name, "de": ""}, "custom": True} for sid, name in (sections or {}).items()},
            "title": {"en": title, "de": ""}, "description": {"en": "", "de": ""}, "icon": "water", "group": "essentials",
            "custom": True}
    info["fieldOrder"] = [k for k in info if k != "guideOrder"] + ["guides", "lexicon", "references"]
    meta = json.load(open(os.path.join(path, "pack.json"), encoding="utf-8"))
    meta["categoryOrder"].append(cat)
    meta["content"].setdefault("publishedCategoryIds", []).append(cat)
    os.makedirs(os.path.join(path, cat))
    for name, value in (("category.json", info), ("lexicon.json", []), ("references.json", []), ("../pack.json", meta)):
        with open(os.path.join(path, cat, name), "w", encoding="utf-8") as f:
            json.dump(value, f, ensure_ascii=False, indent=1)
        os.chown(os.path.join(path, cat, name), owner.st_uid, owner.st_gid)
    os.chown(os.path.join(path, cat), owner.st_uid, owner.st_gid)
    return call("/shelf/update", {"category": cat, "intro": "Made before 0.1.19", "lang": "en"})


def compiled():
    text = open(os.path.join(OUT, "knowledge.js"), encoding="utf-8").read()
    return json.loads(text[text.index("=") + 1:].rstrip().rstrip(";"))


def compiled_medical():
    text = open(os.path.join(OUT, "medical.js"), encoding="utf-8").read()
    return json.loads(text[text.index("=") + 1:].rstrip().rstrip(";"))


def same_review(saved, original, key):
    """The saved structure file is the original one, and its review record kept the state, name and note: only the
    time of the save ("at") is new, and a file without a record comes back as a draft."""
    saved, original = dict(saved), dict(original)
    record = {k: v for k, v in (saved.pop(key, None) or {}).items() if k != "at"}
    before = {k: v for k, v in (original.pop(key, None) or {"state": "draft"}).items() if k != "at"}
    return saved == original and record == before


def same_text(path_a, path_b):
    """The same text file; a Windows line end (CRLF, from a checkout made on Windows) counts as the LF the editor
    writes."""
    read = lambda p: open(p, "rb").read().replace(b"\r\n", b"\n")
    return read(path_a) == read(path_b)


def cleanup():
    for name in os.listdir(PACKS):
        if name in (TEST_PACK, TEST_MED) or name.startswith(COPY_PREFIX):
            shutil.rmtree(os.path.join(PACKS, name))
    shutil.rmtree(os.path.join(OUT, "history", TEST_PACK), ignore_errors=True)
    shutil.rmtree(os.path.join(OUT, "history", TEST_MED), ignore_errors=True)
    for name in os.listdir(os.path.join(OUT, "history")):
        if name.startswith(COPY_PREFIX):
            shutil.rmtree(os.path.join(OUT, "history", name))
    for box in (INBOX, os.path.join(os.path.dirname(INBOX), "trash")):  # the test's pack files, and their older copies
        for item in os.listdir(box) if os.path.isdir(box) else []:
            meta_path = os.path.join(box, item, "metadata.json")
            if os.path.exists(meta_path) and json.load(open(meta_path)).get("name", "").startswith("zz-"):
                shutil.rmtree(os.path.join(box, item))
    for name in os.listdir(KEPT) if os.path.isdir(KEPT) else []:
        if name.startswith("zz-"):
            shutil.rmtree(os.path.join(KEPT, name))
    for name in os.listdir(TRASH_PACKS) if os.path.isdir(TRASH_PACKS) else []:
        path = os.path.join(TRASH_PACKS, name)
        # The check's own packs, and the empty My guides it made (and removed) when the device had none.
        made_here = (name.startswith("my-guides-") and os.path.getmtime(path) >= STARTED
                     and not any("guide.json" in files for _, _, files in os.walk(path)))
        if name.startswith("zz-") or made_here:
            shutil.rmtree(path)
    registry = os.path.join(os.path.dirname(PACKS), "shared-releases.json")  # the test's shared releases
    if os.path.isfile(registry):
        releases = json.load(open(registry))
        kept = {k: v for k, v in releases.items() if not json.loads(k)[0].startswith("zz-")}
        if kept != releases:
            json.dump(kept, open(registry, "w"), indent=1)


def guide_body(gid, section, title="Test guide", figures=()):
    pair = lambda en, de: {"en": en, "de": de}
    return {"id": gid, "sectionId": section, "title": pair(title, "Testleitfaden"),
            "summary": pair("A short test.", "Ein kurzer Test."), "outcome": pair("It works.", "Es geht."),
            "time": pair("5 min", "5 Min."), "level": pair("Beginner", "Einsteiger"), "risk": "normal",
            "figures": list(figures), "tools": [pair("A pot", "Ein Topf")],
            "warning": {"title": pair("Hot", "Heiß"), "text": pair("Mind the steam.", "Vorsicht, Dampf.")},
            "steps": [{"title": pair("Heat", "Erhitzen"), "body": pair("Bring to a boil.\nThen wait.", "Aufkochen.")}],
            "checks": [pair("Bubbles", "Blasen")], "mistakes": [], "sourceRefs": [], "externalRefs": [],
            "keywords": {"en": ["boil"], "de": ["kochen"]}}


def main():
    cleanup()
    print("Access")
    status, _ = call("/packs", cookie=False, csrf=False)
    check("no session: refused (401)", status == 401, status)
    status, _ = call("/packs", direct=True, token=False)
    check("editor port without gateway token: refused (403)", status == 403, status)
    status, _ = call("/packs/create", {"id": TEST_PACK}, csrf=False)
    check("save without CSRF token: refused (403)", status == 403, status)
    out = subprocess.run(["ss", "-ltn"], capture_output=True, text=True).stdout
    check("editor listens only on 127.0.0.1", "127.0.0.1:8101" in out and "0.0.0.0:8101" not in out and "*:8101" not in out, out)
    status, res = call("/packs")
    check("pack list", status == 200 and res.get("ok"), res)
    before = compiled()
    count_before = sum(len(c.get("guides", [])) for c in before["categories"].values())

    print("Packs")
    status, res = call("/packs/create", {"id": TEST_PACK, "kind": "knowledge", "title": "Editor check", "author": "Test"})
    check("create knowledge pack", status == 200, res)
    status, res = call("/packs/create", {"id": TEST_PACK, "kind": "knowledge"})
    check("same pack again: refused", status == 400, res)
    status, res = call("/packs/create", {"id": "Bad Name"})
    check("bad pack id: refused", status == 400, res)
    status, res = call("/packs/create", {"id": TEST_MED, "kind": "medical", "title": "Editor check medical", "licence": "private"})
    check("create medical pack", status == 200, res)

    structure = call("/structure")[1]["structure"]
    cat = "water" if "water" in structure else next(iter(structure))
    section, section2 = structure[cat][0], structure[cat][-1]
    other_cat = next(c for c in structure if c != cat)

    print("Pictures")
    status, res = call("/image/upload", {"pack": TEST_PACK, "category": cat, "guide": "editor-check", "name": "Big Photo.png",
                                        "data": png(), "author": "Test", "source": "Made for this check", "licence": "CC0"})
    check("upload photo", status == 200 and res.get("file", "").endswith(".webp"), res)
    pic = res.get("file", "")
    path = os.path.join(PACKS, TEST_PACK, cat, "editor-check", pic)
    if os.path.exists(path):
        from PIL import Image
        size = Image.open(path).size
        check("photo shrunk to 1600 px", max(size) == 1600, size)
        meta = json.load(open(os.path.splitext(path)[0] + ".json"))
        check("picture licence stored", meta.get("licence") == "CC0" and meta.get("shareable") is True, meta)
    status, res = call("/image/upload", {"pack": TEST_PACK, "category": cat, "guide": "editor-check", "name": "x.png",
                                        "data": png(), "author": "Test", "source": "", "licence": "CC0"})
    check("picture without source: refused", status == 400, res)
    svg = base64.b64encode(b'<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>').decode()
    status, res = call("/image/upload", {"pack": TEST_PACK, "category": cat, "guide": "editor-check", "name": "x.svg",
                                        "data": svg, "author": "T", "source": "S", "licence": "CC0"})
    check("SVG with a script: refused", status == 400, res)
    status, res = call("/image/upload", {"pack": TEST_PACK, "category": cat, "guide": "editor-check", "name": "x.png",
                                        "data": base64.b64encode(b"not a picture").decode(), "author": "T",
                                        "source": "S", "licence": "CC0"})
    check("not a picture: refused", status == 400, res)

    print("Guides")
    figure = {"file": pic, "alt": {"en": "A test picture", "de": "Ein Testbild"}, "kind": "original-diagram"}
    status, res = call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": guide_body("editor-check", section, figures=[figure])})
    check("save new guide", status == 200 and res.get("build", {}).get("packs"), res)
    ids = {g["id"] for g in compiled()["categories"].get(cat, {}).get("guides", [])}
    check("guide appears in the Knowledge content", "editor-check" in ids, sorted(ids)[:5])
    status, res = call("/guide", query=f"pack={TEST_PACK}&category={cat}&id=editor-check")
    g = res.get("guide", {})
    check("read guide back", status == 200 and g.get("title", {}).get("de") == "Testleitfaden", res)
    check("a line break in a step's text is kept", g.get("steps", [{}])[0].get("body", {}).get("en") == "Bring to a boil.\nThen wait.", g.get("steps"))
    check("a line break in a title becomes a space", call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": {
        **guide_body("zz-title-lines", section), "title": {"en": "Two\nlines", "de": ""}}})[0] == 200
        and call("/guide", query=f"pack={TEST_PACK}&category={cat}&id=zz-title-lines")[1].get("guide", {}).get("title", {}).get("en") == "Two lines")
    call("/guide/delete", {"pack": TEST_PACK, "category": cat, "id": "zz-title-lines"})
    check("figure has its licence", g.get("figures", [{}])[0].get("licence", {}).get("licence") == "CC0", g.get("figures"))
    g["summary"]["en"] = "Changed summary."
    status, res = call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": g, "review": {"state": "ready"}})
    check("save a change", status == 200, res)
    status, res = call("/history", query=f"pack={TEST_PACK}&category={cat}&id=editor-check")
    check("previous version kept", status == 200 and len(res.get("versions", [])) == 1, res)
    first_version = (res.get("versions") or [{}])[0].get("version")
    status, res = call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": g, "review": {"state": "reviewed"}})
    check("reviewed without a name: refused", status == 400, res)
    bad = json.loads(json.dumps(g))
    bad["sectionId"] = "no-such-section"
    status, res = call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": bad})
    check("unknown section: refused", status == 400, res)
    bad = json.loads(json.dumps(g))
    bad["figures"][0]["file"] = "images/missing.webp"
    status, res = call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": bad})
    check("missing picture file: refused", status == 400, res)
    bad = json.loads(json.dumps(g))
    bad["figures"][0]["file"] = "../../../etc/passwd"
    status, res = call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": bad})
    check("picture path outside the guide: refused", status == 400, res)
    status, res = call("/guide", query=f"pack={TEST_PACK}&category=..&id=editor-check")
    check("folder outside the pack: refused", status == 400, res)

    renamed = json.loads(json.dumps(g))
    renamed["id"] = "editor-check-renamed"
    status, res = call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": renamed, "originalId": "editor-check"})
    check("rename guide", status == 200 and os.path.isdir(os.path.join(PACKS, TEST_PACK, cat, "editor-check-renamed"))
          and not os.path.exists(os.path.join(PACKS, TEST_PACK, cat, "editor-check")), res)
    status, res = call("/guide/move", {"pack": TEST_PACK, "category": cat, "id": "editor-check-renamed", "toCategory": cat, "toSection": section2})
    check("move to another section", status == 200, res)
    status, res = call("/guide/move", {"pack": TEST_PACK, "category": cat, "id": "editor-check-renamed",
                                       "toCategory": other_cat, "toSection": structure[other_cat][0]})
    check("move to another shelf", status == 200 and os.path.isdir(os.path.join(PACKS, TEST_PACK, other_cat, "editor-check-renamed")), res)
    moved = {g["id"]: g for g in compiled()["categories"].get(other_cat, {}).get("guides", [])}.get("editor-check-renamed")
    check("moved guide is on the new shelf, with its picture", bool(moved) and moved["figures"][0]["src"].endswith(".webp"), moved and moved.get("figures"))
    status, res = call("/guide/delete", {"pack": TEST_PACK, "category": other_cat, "id": "editor-check-renamed"})
    check("delete guide", status == 200 and not os.path.exists(os.path.join(PACKS, TEST_PACK, other_cat, "editor-check-renamed")), res)
    status, res = call("/history", query=f"pack={TEST_PACK}&category={other_cat}&id=editor-check-renamed")
    deleted = [v for v in res.get("versions", []) if v.get("deleted")]
    check("deleted guide kept in history", len(deleted) == 1, res)
    status, res = call("/deleted", query=f"pack={TEST_PACK}")
    check("deleted guide listed for its pack", status == 200 and any(
        g["category"] == other_cat and g["id"] == "editor-check-renamed" for g in res.get("guides", [])), res)
    if deleted:
        status, res = call("/history/restore", {"pack": TEST_PACK, "category": other_cat, "id": "editor-check-renamed", "version": deleted[0]["version"]})
        restored = os.path.join(PACKS, TEST_PACK, other_cat, "editor-check-renamed")
        check("restore deleted guide, with its picture", status == 200 and os.path.exists(os.path.join(restored, pic)), res)
        status, res = call("/deleted", query=f"pack={TEST_PACK}")
        check("a restored guide isn't listed as deleted", status == 200 and not any(
            g["id"] == "editor-check-renamed" for g in res.get("guides", [])), res)
    if first_version:
        status, res = call("/history/restore", {"pack": TEST_PACK, "category": cat, "id": "editor-check", "version": first_version})
        check("restore an older version", status == 200 and "A short test." in open(os.path.join(PACKS, TEST_PACK, cat, "editor-check", "guide.en.md")).read(), res)
    if os.path.exists(os.path.join(PACKS, "private-deck", "pack.json")):
        meta = json.load(open(os.path.join(PACKS, "private-deck", "pack.json")))
        if meta.get("readOnly"):
            status, res = call("/guide/save", {"pack": "private-deck", "category": cat, "guide": guide_body("x", section)})
            check("read-only pack: refused", status == 400, res)

    print("Pack files")
    status, res = call("/image/upload", {"pack": TEST_PACK, "category": cat, "guide": "editor-check", "name": "crop.png",
                                        "data": png((10, 10, 10), (400, 300)), "author": "A book", "source": "Page 3",
                                        "licence": "All rights reserved"})
    g = call("/guide", query=f"pack={TEST_PACK}&category={cat}&id=editor-check")[1]["guide"]
    g["figures"].append({"file": res.get("file"), "alt": {"en": "A crop", "de": "Ein Ausschnitt"}})
    status, res = call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": g})
    check("guide with an open and a private picture", status == 200 and len(g["figures"]) == 2, res)
    status, res = call("/export", {"pack": TEST_PACK, "scope": "pack", "mode": "backup", "toFiles": True})
    check("export a backup into Files", status == 200 and res.get("download") and res.get("leftOut") == 0, res)
    backup_name = res.get("name", "")
    if res.get("download"):
        with urllib.request.urlopen("http://127.0.0.1" + res["download"], timeout=30) as r:
            body = r.read()
        check("the pack file downloads from Files", body[:2] == b"PK" and len(body) == res.get("size"), len(body))
    status, res = call("/export", {"pack": TEST_PACK, "scope": "guide", "category": cat, "guide": "editor-check",
                                   "mode": "shareable", "title": "Zz shared guide", "toFiles": True})
    check("shareable export leaves out the private picture", status == 200 and res.get("leftOut") == 1
          and res.get("summary", {}).get("pictures") == 1 and res.get("summary", {}).get("guides") == 1, res)
    # A shared pack takes its id from its name (plus a random part) and counts its releases: 1.0.1, 1.0.2 …
    shared_name = res.get("name", "")
    check("a shared pack is named after its title, as its first release",
          re.fullmatch(r"zz-shared-guide-[0-9a-f]{32}-1\.0\.\d+\.bothy-pack\.zip", shared_name), shared_name)
    status, res = call("/export", {"pack": TEST_MED, "mode": "shareable", "title": "Zz shared med", "toFiles": True})
    check("shareable export without an open text licence: refused", status == 400, res)
    status, res = call("/files")
    # The editor's own exports are listed apart from files that arrived (Files keeps them under Packs).
    found = {f["name"]: f for f in res.get("files", []) + res.get("exports", [])}
    check("exports come with their download link", all(f.get("download") for f in res.get("exports", [])), res.get("exports"))
    check("the exports are listed for import", backup_name in found and shared_name in found, sorted(found))
    if backup_name in found:
        # Exports are imported the way any pack file arrives: a copy in the Inbox, as an upload puts it there.
        upload_id = "1" * 32
        os.makedirs(os.path.join(INBOX, upload_id), exist_ok=True)
        shutil.copyfile(os.path.join(INBOX, found[backup_name]["id"], "content"), os.path.join(INBOX, upload_id, "content"))
        json.dump({"id": upload_id, "name": backup_name, "size": os.path.getsize(os.path.join(INBOX, upload_id, "content")),
                   "created_utc": "2026-01-01T00:00:00Z"}, open(os.path.join(INBOX, upload_id, "metadata.json"), "w"))
        status, res = call("/import/inspect", {"source": "files", "id": found[backup_name]["id"]})
        check("an export itself is not imported (download and upload it)", status == 400, res)
        source = {"source": "files", "id": upload_id}
        status, res = call("/import/inspect", source)
        check("inspect: the pack is already installed", status == 200 and res.get("exists") is True
              and res.get("summary", {}).get("guides") == 2, res)
        status, res = call("/import/install", {**source, "mode": "new"})
        check("import over the installed pack without choosing: refused", status == 400, res)
        status, res = call("/import/install", {**source, "mode": "copy", "newId": "zz-editor-copy"})
        check("import as a copy", status == 200 and os.path.isdir(os.path.join(PACKS, "zz-editor-copy")), res)
        ids = {gg["id"] for c in compiled()["categories"].values() for gg in c.get("guides", [])}
        check("the copy's guide is in the Knowledge content", "editor-check" in ids)
        status, res = call("/import/install", {**source, "mode": "replace"})
        check("import replacing the pack (old one kept aside)", status == 200 and res.get("keptOld") is True, res)
        status, res = call("/packs/remove", {"pack": "zz-editor-copy"})
        check("remove a pack (it goes to the packs' trash)", status == 200 and not os.path.exists(os.path.join(PACKS, "zz-editor-copy"))
              and any(n.startswith("zz-editor-copy-") for n in os.listdir(TRASH_PACKS)), res)
    bad_id = "0" * 32
    os.makedirs(os.path.join(INBOX, bad_id), exist_ok=True)
    import zipfile
    with zipfile.ZipFile(os.path.join(INBOX, bad_id, "content"), "w") as zf:
        zf.writestr("zz-bad/../../evil.json", "{}")
    json.dump({"id": bad_id, "name": "zz-bad.zip", "size": 1, "created_utc": "2026-01-01T00:00:00Z"},
              open(os.path.join(INBOX, bad_id, "metadata.json"), "w"))
    status, res = call("/import/inspect", {"source": "files", "id": bad_id})
    check("harmful pack file: refused", status == 400 and "unsafe path" in res.get("error", ""), res)
    status, res = call("/import/inspect", {"source": "files", "id": "../../etc"})
    check("file outside the inbox: refused", status == 400, res)

    print("On-page editing")
    had_mine = os.path.isdir(os.path.join(PACKS, "my-guides"))
    status, res = call("/guide/create", {"category": "water", "section": "purification", "title": "Zz editor check", "lang": "de"})
    check("add a guide from a section page (makes My guides if needed)", status == 200 and res.get("pack") == "my-guides"
          and os.path.isdir(os.path.join(PACKS, "my-guides", "water", res.get("id", "-"))), res)
    new_id = res.get("id", "zz-editor-check")
    g = call("/guide", query=f"pack=my-guides&category=water&id={new_id}")[1].get("guide", {})
    check("the new guide has the title in the language it was written in", g.get("title") == {"en": "", "de": "Zz editor check"}, g.get("title"))
    shown = {gg["id"]: gg for gg in compiled()["categories"].get("water", {}).get("guides", [])}
    check("the new guide is on its section page", shown.get(new_id, {}).get("sectionId") == "purification")
    sections = compiled()["categories"]["water"].get("sections", {})
    check("its section is listed for the section page", "purification" in sections, list(sections))
    status, res = call("/guide/create", {"category": "water", "section": "purification", "title": "Zz editor check"})
    check("a second guide with the same title gets its own folder", status == 200 and res.get("id") != new_id, res)
    second = res.get("id")
    status, res = call("/locate", query=f"category=water&id={new_id}")
    check("locate says which pack the page shows", res.get("pack") == "my-guides" and res.get("readOnly") is False, res)
    status, res = call("/guide/create", {"category": "water", "section": "no-such-section", "title": "x"})
    check("adding to a section that doesn't exist: refused", status == 400, res)
    status, res = call("/addresses")
    check("the device's network addresses (for QR codes)", status == 200 and isinstance(res.get("addresses"), list), res)
    for gid in (new_id, second):
        call("/guide/delete", {"pack": "my-guides", "category": "water", "id": gid})
    if not had_mine:
        call("/packs/remove", {"pack": "my-guides"})
    shutil.rmtree(os.path.join(OUT, "history", "my-guides", "water", new_id), ignore_errors=True)
    if second:
        shutil.rmtree(os.path.join(OUT, "history", "my-guides", "water", second), ignore_errors=True)
    for name in os.listdir(KEPT) if os.path.isdir(KEPT) else []:
        if name.startswith("my-guides-") and not had_mine:
            shutil.rmtree(os.path.join(KEPT, name))

    print("Shelves, sections and pages")
    had_mine = os.path.isdir(os.path.join(PACKS, "my-guides"))
    status, res = call("/shelf/create", {"title": "Zz check shelf", "group": "essentials", "icon": "water", "lang": "en"})
    check("no new shelves on a Bothy", status == 404, res)
    status, res = call("/section/create", {"category": "water", "title": "Zz bait", "lang": "en"})
    check("no new sections on a Bothy", status == 404, res)
    shelf_id, section_id = "zz-check-shelf", "zz-bait"
    status, res = own_shelf(shelf_id, "Zz check shelf", {section_id: "Zz bait"})
    check("a shelf made before stays", status == 200, res)
    content = compiled()["categories"].get(shelf_id, {})
    check("the shelf reaches the Knowledge pages with its name, icon and group",
          content.get("title", {}).get("en") == "Zz check shelf" and content.get("icon") == "water" and content.get("group") == "essentials", list(content))
    status, res = call("/shelves")
    listed = {x["id"]: x for x in res.get("shelves", [])}
    check("the shelf is listed for the + New assistant", listed.get(shelf_id, {}).get("custom") is True and len(listed) >= 25, len(listed))
    status, res = call("/section/update", {"category": "mushrooms", "section": "toxic-species", "title": "Renamed", "lang": "en"})
    check("a built-in section can't be renamed", status == 400, res)
    status, res = call("/section/update", {"category": shelf_id, "section": section_id, "title": "Zz bait and hooks", "lang": "en"})
    check("a section made before can be renamed", status == 200, res)
    status, res = call("/guide/create", {"category": shelf_id, "section": section_id, "title": "Zz worms", "lang": "en"})
    check("write a guide in its section", status == 200, res)
    guide_id = res.get("id")
    status, res = call("/section/delete", {"category": shelf_id, "section": section_id})
    check("a section with a guide in it can't be deleted", status == 400, res)
    status, res = call("/shelf/delete", {"category": shelf_id})
    check("a shelf with a guide on it can't be deleted", status == 400, res)
    status, res = call("/page/create", {"category": shelf_id, "title": "Zz seasons", "lang": "en"})
    check("add a page (tab) to the shelf", status == 200, res)
    page_id = res.get("page", "zz-seasons")
    up = call("/page/image", {"category": shelf_id, "name": "fish.png", "data": png((20, 90, 160), (800, 500)), "author": "T",
                              "source": "Made for this check", "licence": "CC0"})[1]
    status, res = call("/page/save", {"category": shelf_id, "page": {"id": page_id, "title": {"en": "Zz seasons", "de": ""}, "blocks": [
        {"type": "heading", "text": {"en": "Spring", "de": "Frühling"}},
        {"type": "text", "text": {"en": "Trout\nand pike", "de": ""}},
        {"type": "image", "src": up.get("src", ""), "alt": {"en": "A fish", "de": ""}}]}})
    check("save the page with a heading, text and picture", status == 200, res)
    page = (compiled()["categories"][shelf_id].get("pages") or [{}])[0]
    check("the page reaches the Knowledge pages, line breaks and picture included",
          page.get("blocks", [{}, {}])[1].get("text", {}).get("en") == "Trout\nand pike"
          and page["blocks"][2]["src"].startswith(f"/knowledge/packs/my-guides/{shelf_id}/_images/"), page)
    status, res = call("/page/save", {"category": shelf_id, "page": {"id": page_id, "title": {}, "blocks": [
        {"type": "image", "src": "/etc/passwd", "alt": {}}]}})
    check("a picture from outside the shelf: refused", status == 400, res)
    status, res = call("/export", {"pack": "my-guides", "scope": "category", "category": shelf_id, "mode": "shareable",
                                   "id": "zz-shelf-share", "title": "Zz shelf", "toFiles": True})
    check("share the whole shelf, page included", status == 200 and res.get("summary", {}).get("guides", 0) >= 1, res)
    call("/guide/delete", {"pack": "my-guides", "category": shelf_id, "id": guide_id})
    for sid in (section_id,):
        status, res = call("/section/delete", {"category": shelf_id, "section": sid})
    check("delete the empty section", status == 200, res)
    status, res = call("/page/delete", {"category": shelf_id, "id": page_id})
    check("delete the page", status == 200, res)
    status, res = call("/shelf/delete", {"category": shelf_id})
    check("delete the empty shelf", status == 200 and shelf_id not in compiled()["categories"], res)
    shutil.rmtree(os.path.join(OUT, "history", "my-guides", shelf_id), ignore_errors=True)
    if not had_mine:
        call("/packs/remove", {"pack": "my-guides"})

    print("Fields, sources and lexicon")
    pair = lambda en, de: {"en": en, "de": de}
    body = guide_body("zz-fields", section)
    del body["tools"], body["mistakes"], body["outcome"]
    body["notes"] = [{"title": pair("At altitude", "In der Höhe"), "text": pair("Boil three minutes.", "Drei Minuten kochen.")}]
    call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": body})  # a new guide gets the usual fields to start with
    status, res = call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": body, "originalId": "zz-fields"})
    check("save a guide with a section of its own and some fields taken out", status == 200, res)
    g = call("/guide", query=f"pack={TEST_PACK}&category={cat}&id=zz-fields")[1].get("guide", {})
    check("it reads back the same: own section kept, left-out fields stay out",
          g.get("notes") == body["notes"] and "tools" not in g and "mistakes" not in g and "outcome" not in g, list(g))
    shown = {x["id"]: x for x in compiled()["categories"][cat]["guides"]}.get("zz-fields", {})
    check("the Knowledge pages get the own section and not the left-out fields",
          shown.get("notes") == body["notes"] and "tools" not in shown, list(shown))
    layout = [{"module": "note", "wide": False}, {"module": "warning", "wide": False}, {"module": "steps", "wide": True}]
    status, res = call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": {**body, "layout": layout}, "originalId": "zz-fields"})
    g = call("/guide", query=f"pack={TEST_PACK}&category={cat}&id=zz-fields")[1].get("guide", {})
    shown = {x["id"]: x for x in compiled()["categories"][cat]["guides"]}.get("zz-fields", {})
    check("the order and width of the page's modules are kept", status == 200 and g.get("layout") == layout
          and shown.get("layout") == layout, res)
    status, res = call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": {**body, "layout": [{"module": "<script>", "wide": 1}]},
                                       "originalId": "zz-fields"})
    check("a layout with unknown modules: refused", status == 400, res)
    copies = [{"module": "tools", "wide": False, "count": 1}, {"module": "steps", "wide": True},
              {"module": "tools", "wide": False, "count": 0, "title": {"en": "On the way", "de": "Unterwegs"}}]
    status, res = call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": {**body, "layout": copies}, "originalId": "zz-fields"})
    shown = {x["id"]: x for x in compiled()["categories"][cat]["guides"]}.get("zz-fields", {})
    check("a module can be on the page more than once, with its own share and heading", status == 200 and shown.get("layout") == copies, res)
    for bad in ({"module": "tools", "wide": False, "count": -1}, {"module": "tools", "wide": False, "title": {"xx": "x"}},
                {"module": "tools", "wide": False, "count": "2"}):
        status, res = call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": {**body, "layout": [bad]}, "originalId": "zz-fields"})
        check(f"a layout entry {bad}: refused", status == 400, res)
    styled = {**body, "notes": [{"title": pair("Tips", "Tipps"), "text": pair("Lid on\nFilter first", "Deckel drauf"),
                                 "icon": "lightbulb", "color": "blue", "style": "list"}]}
    status, res = call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": styled, "originalId": "zz-fields"})
    shown = {x["id"]: x for x in compiled()["categories"][cat]["guides"]}.get("zz-fields", {})
    check("a module of one's own keeps its icon, colour and form", status == 200 and shown.get("notes") == styled["notes"], shown.get("notes"))
    status, res = call("/guide/save", {"pack": TEST_PACK, "category": cat, "originalId": "zz-fields",
                                       "guide": {**body, "notes": [{"title": pair("x", ""), "text": pair("", ""), "icon": "../../etc"}]}})
    check("an unknown icon: refused", status == 400, res)
    lined = {**body, "steps": [{"title": pair("Heat", "Erhitzen"), "body": pair("Fill the pot.\n  \nPut the lid on.  ", "Topf füllen.")}],
             "warning": {"title": pair("Hot", "Heiß"), "text": pair("Steam burns.\nKeep children away.", "Dampf.")}}
    status, res = call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": lined, "originalId": "zz-fields"})
    md = open(os.path.join(PACKS, TEST_PACK, cat, "zz-fields", "guide.en.md"), encoding="utf-8").read()
    shown = {x["id"]: x for x in compiled()["categories"][cat]["guides"]}.get("zz-fields", {})
    check("texts keep their line breaks (empty lines and stray spaces go)", status == 200
          and shown.get("steps", [{}])[0].get("body", {}).get("en") == "Fill the pot.\nPut the lid on."
          and shown.get("warning", {}).get("text", {}).get("en") == "Steam burns.\nKeep children away."
          and "1. **Heat** Fill the pot.\n   Put the lid on.\n" in md, res)
    check("a guide saved from the page is a draft until marked ready", shown.get("reviewState") == "draft", shown.get("reviewState"))
    export = {"pack": TEST_PACK, "scope": "guide", "category": cat, "guide": "zz-fields", "id": "zz-drafts", "toFiles": True}
    status, res = call("/export", export)
    check("sharing says when a guide is still a draft", status == 200 and res.get("drafts") == 1, res)
    call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": lined, "originalId": "zz-fields", "review": {"state": "ready"}})
    shown = {x["id"]: x for x in compiled()["categories"][cat]["guides"]}.get("zz-fields", {})
    status, res = call("/export", export)
    check("marked ready: no longer a draft", shown.get("reviewState") == "ready" and res.get("drafts") == 0, res)
    call("/guide/save", {"pack": TEST_PACK, "category": cat, "guide": body, "originalId": "zz-fields"})
    page = (b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R{}>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n"
            b"3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 10 10]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n")
    pdf = page.replace(b"{}", b"")
    scripted = page.replace(b"{}", b"/OpenAction<</S/JavaScript/JS(app.alert(1))>>")
    file = {"name": "Water Handbook.pdf", "data": base64.b64encode(pdf).decode(), "author": "T", "source": "Made for this check", "licence": "CC0"}
    status, res = call("/source/add", {"pack": TEST_PACK, "category": cat, "guide": "zz-fields", "kind": "document",
                                       "title": "Zz handbook", "author": "T", "year": "2024", "pages": "12-14", "note": "Boiling times",
                                       "lang": "en", "file": {**file, "data": base64.b64encode(b"<html>").decode()}})
    check("a file that isn't a PDF: refused", status == 400, res)
    status, res = call("/source/add", {"pack": TEST_PACK, "category": cat, "guide": "zz-fields", "kind": "document",
                                       "title": "Zz handbook", "lang": "en", "file": {**file, "licence": ""}})
    check("a PDF without its licence: refused", status == 400, res)
    status, res = call("/source/add", {"pack": TEST_PACK, "category": cat, "guide": "zz-fields", "kind": "document",
                                       "title": "Zz handbook", "author": "T", "year": "2024", "pages": "12-14", "note": "Boiling times",
                                       "lang": "en", "file": file})
    check("cite a book with its PDF", status == 200 and res.get("source"), res)
    sid = res.get("source", "")
    data = compiled()
    src = next((x for x in data["sources"] if x["id"] == sid), {})
    check("the source points at the pack's PDF, checksum included",
          src.get("localPath", "").startswith(f"/knowledge/packs/{TEST_PACK}/_files/water-handbook")
          and src.get("expectedSha256") == hashlib.sha256(pdf).hexdigest(), src)
    check("the PDF and its licence note are in the pack's _files folder",
          os.path.exists(os.path.join(PACKS, TEST_PACK, "_files", "water-handbook.pdf"))
          and json.load(open(os.path.join(PACKS, TEST_PACK, "_files", "water-handbook.json"))).get("licence") == "CC0")
    status, res = call("/source/add", {"pack": TEST_PACK, "category": cat, "guide": "zz-fields", "kind": "document",
                                       "title": "Zz scripted", "lang": "en",
                                       "file": {**file, "name": "Scripted.pdf", "data": base64.b64encode(scripted).decode()}})
    stored = open(os.path.join(PACKS, TEST_PACK, "_files", "scripted.pdf"), "rb").read() if status == 200 else b""
    scripted_src = next((x for x in compiled()["sources"] if x["id"] == res.get("source")), {})
    check("a PDF's script is taken out before it is stored, and the checksum is the stored file's",
          stored.startswith(b"%PDF-") and b"app.alert" not in stored and b"/OpenAction" not in stored
          and scripted_src.get("expectedSha256") == hashlib.sha256(stored).hexdigest(), (status, res))
    status, res = call("/source/add", {"pack": TEST_PACK, "category": cat, "guide": "zz-fields", "kind": "document",
                                       "title": "Zz broken", "lang": "en",
                                       "file": {**file, "data": base64.b64encode(b"%PDF-1.4 nothing else").decode()}})
    check("a PDF that can't be read: refused", status == 400 and "readable" in str(res), res)
    shown = {x["id"]: x for x in data["categories"][cat]["guides"]}.get("zz-fields", {})
    check("the guide cites it with pages and note", (shown.get("sourceRefs") or [{}])[0].get("page") == 12
          and shown["sourceRefs"][0].get("note", {}).get("en") == "Boiling times", shown.get("sourceRefs"))
    check("the shelf's Sources tab lists it", sid in data["categories"][cat].get("sourceIds", []))
    status, res = call("/sources", query=f"pack={TEST_PACK}")
    check("the source can be picked again", any(x["id"] == sid and x["pdf"] for x in res.get("sources", [])), res)
    status, res = call("/source/add", {"pack": TEST_PACK, "category": cat, "guide": "zz-fields", "kind": "website",
                                       "title": "Zz site", "url": "file:///etc/passwd", "lang": "en"})
    check("a website without a web address: refused", status == 400, res)
    status, res = call("/source/add", {"pack": TEST_PACK, "category": cat, "guide": "zz-fields", "kind": "website",
                                       "title": "Zz site", "author": "Office", "url": "https://example.org/water", "lang": "en"})
    check("cite a website", status == 200, res)
    web_id = res.get("source", "")
    shown = {x["id"]: x for x in compiled()["categories"][cat]["guides"]}.get("zz-fields", {})
    check("the guide lists the website", [r["sourceId"] for r in shown.get("externalRefs", [])] == [web_id], shown.get("externalRefs"))
    status, res = call("/source/remove", {"pack": TEST_PACK, "category": cat, "guide": "zz-fields", "sourceId": web_id})
    shown = {x["id"]: x for x in compiled()["categories"][cat]["guides"]}.get("zz-fields", {})
    check("remove a source from the guide", status == 200 and not shown.get("externalRefs") and shown.get("sourceRefs"), res)
    had_mine = os.path.isdir(os.path.join(PACKS, "my-guides"))
    lex_shelf = "zz-lexicon-shelf"
    own_shelf(lex_shelf, "Zz lexicon shelf")
    status, res = call("/lexicon/save", {"category": lex_shelf, "entries": [{"title": pair("", ""), "definition": pair("", "")}]})
    check("add an empty lexicon term", status == 200 and len(res.get("entries", [])) == 1, res)
    first = res.get("entries", [{}])[0].get("id")
    status, res = call("/lexicon/save", {"category": lex_shelf, "entries": [{"id": first, "title": pair("Turbidity", ""),
                                                                           "definition": pair("Cloudy  water.", "")}]})
    check("once named, the term's id follows its name", [e["id"] for e in res.get("entries", [])] == ["turbidity"], res)
    lex = compiled()["categories"].get(lex_shelf, {}).get("lexicon", [])
    check("the term reaches the lexicon tab", lex and lex[0]["definition"]["en"] == "Cloudy water.", lex)
    status, res = call("/lexicon/save", {"category": "no-such-shelf", "entries": []})
    check("a lexicon for a shelf that doesn't exist: refused", status == 400, res)
    call("/lexicon/save", {"category": lex_shelf, "entries": []})
    status, res = call("/shelf/delete", {"category": lex_shelf})
    check("the shelf can be deleted again", status == 200, res)
    shutil.rmtree(os.path.join(OUT, "history", "my-guides", lex_shelf), ignore_errors=True)
    if not had_mine:
        call("/packs/remove", {"pack": "my-guides"})

    print("Media service")
    subprocess.run(["systemctl", "stop", "bothy-knowledge-media.service"], check=False)
    status, res = call("/media/restart", {})
    active = subprocess.run(["systemctl", "is-active", "--quiet", "bothy-knowledge-media.service"]).returncode == 0
    check("restart the media service from the Media tab", status == 200 and res.get("running") is True and active, res)
    status, res = call("/media/downloader")
    check("the download helper's install state can be asked", status == 200
          and res.get("state") in ("idle", "starting", "running", "done", "failed"), res)
    out = subprocess.run(["systemctl", "is-enabled", "bothy-knowledge-downloader-install.path"], capture_output=True, text=True).stdout.strip()
    check("the download helper can be installed from the page (its trigger is set up)", out == "enabled", out)
    # Changes only through the Settings gateway (tools/checks/check-knowledge-media-access.py checks the rest).
    def media(url, method, headers=None):
        req = urllib.request.Request(url, method=method, headers={"Origin": "http://127.0.0.1", **(headers or {})})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.status
        except urllib.error.HTTPError as e:
            return e.code
    check("the media list is readable through nginx", media("http://127.0.0.1/api/knowledge-media/api/items", "GET") == 200)
    for method, path in (("POST", "/api/scan?category=zz-check"), ("DELETE", "/api/youtube/auth/cookies")):
        check(f"{method} {path.split('?')[0]} through nginx's reading route: refused",
              media("http://127.0.0.1/api/knowledge-media" + path, method) == 403)
        check(f"{method} {path.split('?')[0]} on the service's port without the gateway token: refused",
              media("http://127.0.0.1:8099" + path, method) == 403)
    session_headers = {"Cookie": f"bothy_settings_session={COOKIE}", "X-Bothy-CSRF": CSRF, "Content-Length": "0"}
    check("ask through the gateway whether an upload would be taken",
          media("http://127.0.0.1/api/settings/gateway/knowledge-media/upload?category=zz-check&name=a.mp4&check=1&size=10",
                "PUT", session_headers) == 200)
    check("the same without a Settings session: refused",
          media("http://127.0.0.1/api/settings/gateway/knowledge-media/upload?category=zz-check&name=a.mp4&check=1&size=10",
                "PUT", {"Content-Length": "0"}) == 401)

    print("Community collection")
    status, res = call("/community")
    entry = next((e for e in res.get("packs", []) if e.get("state") == "new"), None) if res.get("reachable") else None
    if not entry:
        print("  (skipped: no catalogue reachable with a pack that isn't installed; set BOTHY_KNOWLEDGE_CATALOGUE)")
    else:
        pid = entry["id"]
        status, res = call("/community/install", {"id": pid})
        meta = json.load(open(os.path.join(PACKS, pid, "pack.json"))) if status == 200 else {}
        check("install a pack from the collection", status == 200 and meta.get("readOnly") is True
              and (meta.get("origin") or {}).get("version") == entry["version"], res)
        status, res = call("/community")
        check("the collection shows it as installed", {e["id"]: e for e in res.get("packs", [])}.get(pid, {}).get("state") == "installed")
        pack = call("/pack", query=f"id={pid}")[1]
        cat_id = next(iter(pack.get("categories", {})), None)
        if cat_id:
            gid = pack["categories"][cat_id]["guides"][0]["id"]
            g = call("/guide", query=f"pack={pid}&category={cat_id}&id={gid}")[1]["guide"]
            status, res = call("/guide/save", {"pack": pid, "category": cat_id, "guide": g})
            check("a community pack can't be changed in place", status == 400, res)
            had_mine = os.path.isdir(os.path.join(PACKS, "my-guides"))
            status, res = call("/guide/copy", {"pack": pid, "category": cat_id, "id": gid})
            check("copy a community guide to My guides", status == 200, res)
            status, res = call("/locate", query=f"category={cat_id}&id={gid}")
            check("the copy is the one the pages show", res.get("pack") == "my-guides", res)
            call("/guide/delete", {"pack": "my-guides", "category": cat_id, "id": gid})
            if not had_mine:
                call("/packs/remove", {"pack": "my-guides"})
            status, res = call("/packs/copy", {"pack": pid, "newId": "zz-community-copy", "title": "Mine"})
            check("make an editable copy", status == 200, res)
            status, res = call("/guide/save", {"pack": "zz-community-copy", "category": cat_id, "guide": g})
            check("the copy can be changed", status == 200, res)
            copy_meta = json.load(open(os.path.join(PACKS, "zz-community-copy", "pack.json")))
            check("the copy is your own pack", "origin" not in copy_meta and not copy_meta.get("readOnly") and copy_meta["private"] is True)
            call("/packs/remove", {"pack": "zz-community-copy"})
        status, res = call("/community/install", {"id": pid})
        check("installing the same version again: refused", status == 400, res)
        call("/packs/remove", {"pack": pid})
        check("removed again", not os.path.exists(os.path.join(PACKS, pid)))

    print("Medical")
    pair = lambda en, de: {"en": en, "de": de}
    protocol = {"id": "editor-check", "title": pair("Test protocol", "Testprotokoll"), "summary": pair("Short.", "Kurz."),
                "red": pair(["Not breathing"], ["Atmet nicht"]), "steps": pair(["Call for help.", "Start."], ["Hilfe rufen.", "Beginnen."]),
                "avoid": pair([], [])}
    status, res = call("/protocol/save", {"pack": TEST_MED, "protocol": protocol})
    check("save protocol", status == 200, res)
    ids = {p["id"]: p for p in compiled_medical()["protocols"]}
    check("protocol appears in the Medical content", "editor-check" in ids, sorted(ids)[:5])
    status, res = call("/protocol", query=f"pack={TEST_MED}&id=editor-check")
    check("read protocol back", status == 200 and res.get("protocol", {}).get("steps", {}).get("de") == ["Hilfe rufen.", "Beginnen."], res)
    status, res = call("/protocol/save", {"pack": TEST_MED, "protocol": protocol, "review": {"state": "reviewed"}})
    check("medically reviewed without a name: refused", status == 400, res)
    status, res = call("/protocol/save", {"pack": TEST_PACK, "protocol": protocol})
    check("protocol into a knowledge pack: refused", status == 400, res)
    # BOTHY_MEDICAL_EDIT_MODE_V1: sections of its own, modules, history and restore, as the Medical page uses them.
    with_modules = dict(protocol, notes=[{"title": pair("At night", "Nachts"), "text": pair("Use a torch.\nKeep warm.", "Lampe nutzen.\nWarm halten.")},
                                         {"title": pair("Kit", "Ausrüstung"), "text": pair("Gloves\nMask", "Handschuhe\nMaske"), "style": "list"}],
                        layout=[{"module": "steps", "wide": True}, {"module": "note", "wide": False}, {"module": "red", "wide": False},
                                {"module": "note", "wide": True}])
    status, res = call("/protocol/save", {"pack": TEST_MED, "protocol": with_modules})
    check("protocol with its own sections and a layout", status == 200, res)
    status, res = call("/protocol", query=f"pack={TEST_MED}&id=editor-check")
    back = res.get("protocol", {})
    check("its own sections and layout come back as saved", back.get("notes") == with_modules["notes"] and back.get("layout") == with_modules["layout"], back)
    shown = {p["id"]: p for p in compiled_medical()["protocols"]}.get("editor-check", {})
    check("the Medical content has them", shown.get("notes") == with_modules["notes"] and shown.get("layout") == with_modules["layout"], shown)
    status, res = call("/protocol/save", {"pack": TEST_MED, "protocol": dict(protocol, layout=[{"module": "map", "wide": True}])})
    check("an unknown module: refused", status == 400, res)
    status, res = call("/protocol/save", {"pack": TEST_MED, "protocol": dict(protocol, notes=[{"title": pair("a", "b"), "text": pair("", ""), "style": "chart"}])})
    check("an unknown form of an own section: refused", status == 400, res)
    table = [{"title": pair("Dose", "Dosis"), "text": pair("Pat. | Dose\nAdult | 1 mg", "Pat. | Dosis\nErw. | 1 mg"), "style": "table",
              "icon": "list", "color": "teal"}]
    status, res = call("/protocol/save", {"pack": TEST_MED, "protocol": dict(protocol, notes=table, layout=[{"module": "note", "wide": True}])})
    check("a table section: saved", status == 200, res)
    shown = {p["id"]: p for p in compiled_medical()["protocols"]}.get("editor-check", {})
    check("the Medical content has the table", shown.get("notes") == table, shown)
    status, res = call("/protocol/history", query=f"pack={TEST_MED}&id=editor-check")
    versions = res.get("versions", [])
    check("the protocol's earlier versions are listed", status == 200 and len(versions) >= 1, res)
    if versions:
        status, res = call("/protocol/restore", {"pack": TEST_MED, "id": "editor-check", "version": versions[-1]["version"]})
        status2, again = call("/protocol", query=f"pack={TEST_MED}&id=editor-check")
        check("restore an earlier version of a protocol", status == 200 and "notes" not in again.get("protocol", {}), res)
    status, res = call("/protocol/create", {"pack": TEST_MED, "title": "Editor check new", "lang": "en", "category": "trauma"})
    created = res.get("id")
    check("a new protocol from a title", status == 200 and created and created in {p["id"] for p in compiled_medical()["protocols"]}, res)
    status, res = call("/protocol/create", {"pack": TEST_PACK, "title": "Wrong pack"})
    check("a new protocol in a knowledge pack: refused", status == 400, res)
    if created:
        call("/protocol/delete", {"pack": TEST_MED, "id": created})
    status, res = call("/protocol/delete", {"pack": TEST_MED, "id": "editor-check"})
    check("delete protocol", status == 200 and "editor-check" not in {p["id"] for p in compiled_medical()["protocols"]}, res)
    status, res = call("/protocol/deleted", query=f"pack={TEST_MED}")
    gone = [p for p in res.get("protocols", []) if p["id"] == "editor-check"]
    check("deleted protocol listed", status == 200 and len(gone) == 1, res)
    if gone:
        status, res = call("/protocol/restore", {"pack": TEST_MED, "id": "editor-check", "version": gone[0]["version"]})
        check("restore a deleted protocol", status == 200 and "editor-check" in {p["id"] for p in compiled_medical()["protocols"]}, res)
        call("/protocol/delete", {"pack": TEST_MED, "id": "editor-check"})

    print("Pack files")
    status, first = call("/export", {"pack": TEST_MED, "mode": "backup", "toFiles": True})
    status, res = call("/packfiles")
    check("pack files and installed packs listed together", status == 200 and isinstance(res.get("files"), list)
          and any(p["id"] == TEST_PACK for p in res.get("packs", [])), res if status != 200 else "")
    ours = [f for f in res.get("exports", []) if f.get("name") == first.get("name")]
    check("an export is listed under the exports, with its download", len(ours) == 1 and ours[0].get("download"), res.get("exports"))
    status, second = call("/export", {"pack": TEST_MED, "mode": "backup", "toFiles": True})
    status, res = call("/packfiles")
    same_name = [f for f in res.get("files", []) + res.get("exports", []) if f.get("name") == second.get("name")]
    check("exporting the same pack again leaves one file of that name in the Inbox", status == 200 and len(same_name) == 1, same_name)

    if "--roundtrip" in sys.argv:
        print("Round trip: every installed guide saved unchanged")
        for name in sorted(os.listdir(PACKS)):
            meta_path = os.path.join(PACKS, name, "pack.json")
            if name.startswith("zz-") or not os.path.exists(meta_path) or json.load(open(meta_path)).get("kind") != "knowledge":
                continue
            copy = COPY_PREFIX + name
            shutil.copytree(os.path.join(PACKS, name), os.path.join(PACKS, copy))
            subprocess.run(["chown", "-R", f"{bothy_conf.USER}:{bothy_conf.USER}", os.path.join(PACKS, copy)], check=True)
            meta = json.load(open(os.path.join(PACKS, copy, "pack.json")))
            meta["id"], meta["readOnly"] = copy, False
            json.dump(meta, open(os.path.join(PACKS, copy, "pack.json"), "w"), ensure_ascii=False, indent=1)
            differ, total = [], 0
            for cat_id in meta["categoryOrder"]:
                info = json.load(open(os.path.join(PACKS, copy, cat_id, "category.json")))
                for gid in info["guideOrder"]:
                    total += 1
                    src = os.path.join(PACKS, name, cat_id, gid)
                    status, res = call("/guide", query=f"pack={copy}&category={cat_id}&id={gid}", direct=True)
                    if status != 200:
                        differ.append(f"{cat_id}/{gid}: read {res}")
                        continue
                    # as the edit mode saves it: the guide and its review record, as read
                    status, res = call("/guide/save", {"pack": copy, "category": cat_id, "guide": res["guide"],
                                                       "originalId": gid, "review": res["review"]}, direct=True)
                    if status != 200:
                        differ.append(f"{cat_id}/{gid}: save {res}")
                        continue
                    dst = os.path.join(PACKS, copy, cat_id, gid)
                    if not same_review(json.load(open(os.path.join(dst, "guide.json"))),
                                       json.load(open(os.path.join(src, "guide.json"))), "review"):
                        differ.append(f"{cat_id}/{gid}: guide.json")
                    for lang in ("en", "de"):
                        if not same_text(os.path.join(dst, f"guide.{lang}.md"), os.path.join(src, f"guide.{lang}.md")):
                            differ.append(f"{cat_id}/{gid}: guide.{lang}.md")
                    if sorted(os.listdir(os.path.join(src, "images")) if os.path.isdir(os.path.join(src, "images")) else []) != \
                            sorted(os.listdir(os.path.join(dst, "images")) if os.path.isdir(os.path.join(dst, "images")) else []):
                        differ.append(f"{cat_id}/{gid}: pictures")
                if json.load(open(os.path.join(PACKS, copy, cat_id, "category.json"))) != info:
                    differ.append(f"{cat_id}: category.json")
            check(f"{name}: {total} guides saved unchanged", not differ, differ[:8] + ([f"... {len(differ)} in all"] if len(differ) > 8 else []))
        for name in sorted(os.listdir(PACKS)):
            meta_path = os.path.join(PACKS, name, "pack.json")
            if name.startswith("zz-") or not os.path.exists(meta_path) or json.load(open(meta_path)).get("kind") != "medical":
                continue
            copy = COPY_PREFIX + name
            shutil.copytree(os.path.join(PACKS, name), os.path.join(PACKS, copy))
            subprocess.run(["chown", "-R", f"{bothy_conf.USER}:{bothy_conf.USER}", os.path.join(PACKS, copy)], check=True)
            meta = json.load(open(os.path.join(PACKS, copy, "pack.json")))
            meta["id"], meta["readOnly"] = copy, False
            json.dump(meta, open(os.path.join(PACKS, copy, "pack.json"), "w"), ensure_ascii=False, indent=1)
            differ = []
            for pid in meta["protocolOrder"]:
                src, dst = os.path.join(PACKS, name, "protocols", pid), os.path.join(PACKS, copy, "protocols", pid)
                status, res = call("/protocol", query=f"pack={copy}&id={pid}", direct=True)
                if status == 200:
                    status, res = call("/protocol/save", {"pack": copy, "protocol": res["protocol"], "review": res["review"]},
                                       direct=True)
                if status != 200:
                    differ.append(f"{pid}: {res}")
                    continue
                if not same_review(json.load(open(os.path.join(dst, "protocol.json"))),
                                   json.load(open(os.path.join(src, "protocol.json"))), "reviewState"):
                    differ.append(f"{pid}: protocol.json")
                for lang in ("en", "de"):
                    if not same_text(os.path.join(dst, f"protocol.{lang}.md"), os.path.join(src, f"protocol.{lang}.md")):
                        differ.append(f"{pid}: protocol.{lang}.md")
            if json.load(open(os.path.join(PACKS, copy, "pack.json"))) != meta:
                differ.append("pack.json")
            check(f"{name}: {len(meta['protocolOrder'])} protocols saved unchanged", not differ, differ[:8])

    cleanup()
    subprocess.run(["systemctl", "start", "bothy-knowledge-build.service"], check=False)
    after = compiled()
    check("test packs removed, content as before",
          sum(len(c.get("guides", [])) for c in after["categories"].values()) == count_before)
    print(f"\n{'All checks passed' if not failures else str(len(failures)) + ' failed'}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
