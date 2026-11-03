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
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if body is not None else "GET")
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, {"raw": raw[:200].decode("utf-8", "replace")}


def check(name, cond, detail=""):
    print(("  ok    " if cond else "  FAIL  ") + name + ("" if cond else f"  -> {detail}"))
    if not cond:
        failures.append(name)


def png(color=(200, 80, 40), size=(2400, 1200)):
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, "PNG")
    return base64.b64encode(buf.getvalue()).decode()


def compiled():
    text = open(os.path.join(OUT, "knowledge.js"), encoding="utf-8").read()
    return json.loads(text[text.index("=") + 1:].rstrip().rstrip(";"))


def compiled_medical():
    text = open(os.path.join(OUT, "medical.js"), encoding="utf-8").read()
    return json.loads(text[text.index("=") + 1:].rstrip().rstrip(";"))


def cleanup():
    for name in os.listdir(PACKS):
        if name in (TEST_PACK, TEST_MED) or name.startswith(COPY_PREFIX):
            shutil.rmtree(os.path.join(PACKS, name))
    shutil.rmtree(os.path.join(OUT, "history", TEST_PACK), ignore_errors=True)
    shutil.rmtree(os.path.join(OUT, "history", TEST_MED), ignore_errors=True)
    for name in os.listdir(os.path.join(OUT, "history")):
        if name.startswith(COPY_PREFIX):
            shutil.rmtree(os.path.join(OUT, "history", name))
    for item in os.listdir(INBOX) if os.path.isdir(INBOX) else []:
        meta_path = os.path.join(INBOX, item, "metadata.json")
        if os.path.exists(meta_path) and json.load(open(meta_path)).get("name", "").startswith("zz-"):
            shutil.rmtree(os.path.join(INBOX, item))
    for name in os.listdir(KEPT) if os.path.isdir(KEPT) else []:
        if name.startswith("zz-"):
            shutil.rmtree(os.path.join(KEPT, name))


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
    check("line break in a step became a space", g.get("steps", [{}])[0].get("body", {}).get("en") == "Bring to a boil. Then wait.", g.get("steps"))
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
    if deleted:
        status, res = call("/history/restore", {"pack": TEST_PACK, "category": other_cat, "id": "editor-check-renamed", "version": deleted[0]["version"]})
        restored = os.path.join(PACKS, TEST_PACK, other_cat, "editor-check-renamed")
        check("restore deleted guide, with its picture", status == 200 and os.path.exists(os.path.join(restored, pic)), res)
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
                                   "mode": "shareable", "id": "zz-shared-guide", "toFiles": True})
    check("shareable export leaves out the private picture", status == 200 and res.get("leftOut") == 1
          and res.get("summary", {}).get("pictures") == 1 and res.get("summary", {}).get("guides") == 1, res)
    status, res = call("/export", {"pack": TEST_MED, "mode": "shareable", "toFiles": True})
    check("shareable export without an open text licence: refused", status == 400, res)
    status, res = call("/files")
    found = {f["name"]: f for f in res.get("files", [])}
    check("the exports are listed for import", backup_name in found and "zz-shared-guide-1.0.0.bothy-pack.zip" in found, sorted(found))
    if backup_name in found:
        source = {"source": "files", "id": found[backup_name]["id"]}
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
        check("remove a pack (kept aside)", status == 200 and not os.path.exists(os.path.join(PACKS, "zz-editor-copy"))
              and any(n.startswith("zz-editor-copy-") for n in os.listdir(KEPT)), res)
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
    status, res = call("/protocol/delete", {"pack": TEST_MED, "id": "editor-check"})
    check("delete protocol", status == 200 and "editor-check" not in {p["id"] for p in compiled_medical()["protocols"]}, res)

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
                    status, res = call("/guide/save", {"pack": copy, "category": cat_id, "guide": res["guide"]}, direct=True)
                    if status != 200:
                        differ.append(f"{cat_id}/{gid}: save {res}")
                        continue
                    dst = os.path.join(PACKS, copy, cat_id, gid)
                    saved = json.load(open(os.path.join(dst, "guide.json")))
                    saved.pop("review", None)
                    if saved != json.load(open(os.path.join(src, "guide.json"))):
                        differ.append(f"{cat_id}/{gid}: guide.json")
                    for lang in ("en", "de"):
                        if open(os.path.join(dst, f"guide.{lang}.md"), "rb").read() != open(os.path.join(src, f"guide.{lang}.md"), "rb").read():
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
                    status, res = call("/protocol/save", {"pack": copy, "protocol": res["protocol"]}, direct=True)
                if status != 200:
                    differ.append(f"{pid}: {res}")
                    continue
                saved = json.load(open(os.path.join(dst, "protocol.json")))
                saved.pop("reviewState", None)
                if saved != json.load(open(os.path.join(src, "protocol.json"))):
                    differ.append(f"{pid}: protocol.json")
                for lang in ("en", "de"):
                    if open(os.path.join(dst, f"protocol.{lang}.md"), "rb").read() != open(os.path.join(src, f"protocol.{lang}.md"), "rb").read():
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
