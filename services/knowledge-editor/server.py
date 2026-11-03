#!/usr/bin/env python3
"""Bothy Knowledge editor: reads and writes guides and protocols in the device's knowledge packs.

Listens only on 127.0.0.1. Browsers reach it through the Settings gateway (/api/settings/gateway/api/
knowledge-editor/...), which checks the Settings PIN session and CSRF token and adds a secret header this service
requires. Every save keeps the previous version, rebuilds the Knowledge and Medical content, and reports problems
in plain words. The file format is described in docs/knowledge-packs.md.
"""
import base64
import datetime
import hmac
import io
import json
import os
import re
import shutil
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, "/usr/local/lib/bothy")
HERE = os.path.dirname(os.path.realpath(__file__))
sys.path.insert(1, os.path.join(HERE, "..", "knowledge-packs"))
sys.path.insert(2, os.path.join(HERE, "..", "common"))
import bothy_conf  # noqa: E402  (deck settings: content folder, desktop user)
import bothy_packs  # noqa: E402
import bothy_pack_files  # noqa: E402

PORT = int(os.environ.get("KNOWLEDGE_EDITOR_PORT", "8101"))
TOKEN = os.environ.get("BOTHY_GATEWAY_TOKEN", "")
PACKS = os.environ.get("KNOWLEDGE_PACKS", bothy_conf.content("knowledge/packs"))
BUILD_OUT = os.environ.get("KNOWLEDGE_BUILD_OUT", "/var/lib/bothy-knowledge")
HISTORY = os.path.join(BUILD_OUT, "history")
KNOWLEDGE_DIR = os.path.dirname(PACKS)
STAGING = os.path.join(KNOWLEDGE_DIR, ".imports")    # same disk as the packs, so installing is a quick move
KEPT = os.path.join(KNOWLEDGE_DIR, ".replaced")       # packs replaced or removed, kept until the next few
INBOX = os.environ.get("BOTHY_TRANSFER_INBOX", os.path.join(bothy_conf.content("bothy-transfer"), "inbox"))
DRIVE_FOLDER = "Bothy packs"
CATALOGUE = bothy_conf.get("BOTHY_KNOWLEDGE_CATALOGUE", bothy_pack_files.DEFAULT_CATALOGUE)
STRUCTURE = os.environ.get("KNOWLEDGE_STRUCTURE", "/var/www/html/knowledge/assets/knowledge-structure-v1.js")
MAX_BODY = int(os.environ.get("KNOWLEDGE_EDITOR_MAX_IMAGE_BYTES", str(20 * 1024 * 1024))) * 4 // 3 + 65536
MAX_IMAGE_SIDE = 1600
KEEP_VERSIONS = 50
PREFIX = "/api/knowledge-editor"
REVIEW_STATES = ("draft", "ready", "reviewed")
LOCK = threading.Lock()


class Problem(Exception):
    """Something the person editing can fix; sent back as a 400 with the message."""


# Small helpers -----------------------------------------------------------------------------------------------

def now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def read_json(path, default=None):
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except FileNotFoundError:
        if default is not None:
            return default
        raise


def write_json(path, value):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(value, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    os.replace(tmp, path)


def slug(value, what):
    value = str(value or "")
    if not bothy_packs.SLUG.match(value) or len(value) > 80:
        raise Problem(f"The {what} id may use lowercase letters, digits and hyphens only: {value!r}")
    return value


def tidy(value, key=""):
    """One-line, trimmed text everywhere (the guide files hold one line per item); code is kept as typed."""
    if isinstance(value, str):
        return value if key == "code" else re.sub(r"\s*[\r\n]+\s*", " ", value).strip()
    if isinstance(value, list):
        return [tidy(v, key) for v in value]
    if isinstance(value, dict):
        return {k: tidy(v, k) for k, v in value.items()}
    return value


def structure(pack_path=None):
    """The Knowledge shelves, {category id: [section ids]}, from knowledge-structure-v1.js, plus the sections a
    pack's own category.json adds to a shelf."""
    text = open(STRUCTURE, encoding="utf-8").read()
    data = json.loads(text[text.index("=") + 1:].strip().rstrip(";"))
    shelves = {c["id"]: [s["id"] for s in c.get("sections", [])] for g in data["groups"] for c in g["categories"]}
    if pack_path:
        for cat, sections in shelves.items():
            info = read_json(os.path.join(pack_path, cat, "category.json"), {})
            sections += [sid for sid in info.get("sections", {}) if sid not in sections]
    return shelves


def stamp(reason):
    """A version folder name; unique even for two saves within one second."""
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H%M%S-%f") + "-" + reason


def pack_dir(pack_id, kind=None):
    path = os.path.join(PACKS, slug(pack_id, "pack"))
    meta = read_json(os.path.join(path, "pack.json"), {})
    if not meta:
        raise Problem(f"There's no pack called {pack_id}.")
    if kind and meta.get("kind") != kind:
        raise Problem(f"{pack_id} is a {meta.get('kind')} pack, not a {kind} pack.")
    if meta.get("readOnly"):
        raise Problem(f"{pack_id} is a built-in pack and can't be changed. Copy the guide into your own pack instead.")
    return path, meta


def snapshot(rel, src_dir, reason):
    """Keep a guide or protocol as it is before it changes. Pictures are linked, not copied, so they cost no space."""
    names = [n for n in os.listdir(src_dir) if n.endswith((".json", ".md"))] if os.path.isdir(src_dir) else []
    if not names:
        return
    dest = os.path.join(HISTORY, rel, stamp(reason))
    os.makedirs(dest, exist_ok=True)
    for name in names:
        shutil.copy2(os.path.join(src_dir, name), dest)
    images = os.path.join(src_dir, "images")
    if os.path.isdir(images):
        os.makedirs(os.path.join(dest, "images"), exist_ok=True)
        for name in os.listdir(images):
            target = os.path.join(dest, "images", name)
            if not os.path.exists(target):
                try:
                    os.link(os.path.join(images, name), target)
                except OSError:
                    shutil.copy2(os.path.join(images, name), target)
    versions = sorted(v for v in os.listdir(os.path.dirname(dest)) if v != "removed-pictures")
    for old in versions[:-KEEP_VERSIONS]:
        shutil.rmtree(os.path.join(os.path.dirname(dest), old), ignore_errors=True)


def rebuild(pack_id=None):
    """Rebuild the Knowledge and Medical content. If the pack just changed no longer loads, say so."""
    report = bothy_packs.build(PACKS, BUILD_OUT)
    for item in report["packs"]:
        if item["id"] == pack_id and not item.get("ok"):
            raise Problem(f"The change was saved, but the pack {pack_id} doesn't load any more ({item.get('error')}). "
                          "Open History to go back to the previous version.")
    return report


# Packs -------------------------------------------------------------------------------------------------------

def list_packs(_):
    out = []
    for name in sorted(os.listdir(PACKS)) if os.path.isdir(PACKS) else []:
        meta = read_json(os.path.join(PACKS, name, "pack.json"), {})
        if not meta:
            continue
        item = {"id": name, "kind": meta.get("kind"), "title": meta.get("title"), "private": meta.get("private", True),
                "readOnly": bool(meta.get("readOnly")), "licence": meta.get("licence", "")}
        if meta.get("kind") == "knowledge":
            item["guides"] = sum(len(read_json(os.path.join(PACKS, name, c, "category.json"), {}).get("guideOrder", []))
                                 for c in meta.get("categoryOrder", []))
        else:
            item["protocols"] = len(meta.get("protocolOrder", []))
        out.append(item)
    build = read_json(os.path.join(BUILD_OUT, "build.json"), {})
    return {"packs": out, "build": build, "packsFolder": PACKS}


def create_pack(body):
    pack_id = slug(body.get("id"), "pack")
    kind = body.get("kind", "knowledge")
    if kind not in ("knowledge", "medical"):
        raise Problem("A pack is either a knowledge pack or a medical pack.")
    path = os.path.join(PACKS, pack_id)
    if os.path.exists(path):
        raise Problem(f"A pack called {pack_id} already exists.")
    title = tidy(body.get("title") or pack_id)
    meta = {"format": bothy_packs.FORMAT, "kind": kind, "id": pack_id, "title": {"en": title, "de": title},
            "version": "1.0.0", "licence": body.get("licence") or "CC BY-SA 4.0",
            "authors": [tidy(body.get("author", ""))] if body.get("author") else [], "private": True, "created": now()}
    if kind == "knowledge":
        meta.update({"content": {"schemaVersion": 13, "release": pack_id, "generated": now()[:10],
                                 "publishedCategoryIds": []},
                     "contentOrder": ["schemaVersion", "release", "generated", "publishedCategoryIds", "sources",
                                      "verificationSources", "categories"],
                     "categoryOrder": []})
        write_json(os.path.join(path, "sources.json"), {"sources": [], "verificationSources": []})
    else:
        meta.update({"protocolOrder": [], "review": "not medically reviewed"})
        write_json(os.path.join(path, "docs.json"), [])
        write_json(os.path.join(path, "visuals.json"), [])
    write_json(os.path.join(path, "pack.json"), meta)
    rebuild()
    return {"pack": pack_id}


def pack_contents(query):
    pack_id = query.get("id", "")
    path = os.path.join(PACKS, slug(pack_id, "pack"))
    meta = read_json(os.path.join(path, "pack.json"))
    if meta.get("kind") == "medical":
        protocols = []
        for pid in meta.get("protocolOrder", []):
            pdir = os.path.join(path, "protocols", pid)
            structure_ = read_json(os.path.join(pdir, "protocol.json"))
            front = bothy_packs._parse_markdown(open(os.path.join(pdir, "protocol.en.md"), encoding="utf-8")
                                                .read().split("\n## ", 1)[0] + "\n")[0]
            protocols.append({"id": pid, "title": front.get("title", pid), "category": structure_.get("category"),
                              "review": structure_.get("reviewState", {"state": "draft"})})
        return {"pack": pack_id, "kind": "medical", "meta": meta, "protocols": protocols}
    categories = {}
    for cat in meta.get("categoryOrder", []):
        info = read_json(os.path.join(path, cat, "category.json"))
        guides = []
        for gid in info.get("guideOrder", []):
            g = read_json(os.path.join(path, cat, gid, "guide.json"))
            text = open(os.path.join(path, cat, gid, "guide.en.md"), encoding="utf-8").read()
            title = bothy_packs._parse_markdown(text)[0].get("title", gid)
            de_text = open(os.path.join(path, cat, gid, "guide.de.md"), encoding="utf-8").read()
            de_title = bothy_packs._parse_markdown(de_text)[0].get("title", "")
            guides.append({"id": gid, "sectionId": g.get("sectionId"), "title": {"en": title, "de": de_title},
                           "review": g.get("review", {"state": "draft"})})
        categories[cat] = {"guides": guides}
    srcs = read_json(os.path.join(path, "sources.json"), {})
    brief = lambda items: [{"id": x.get("id"), "title": x.get("title")} for x in items]
    return {"pack": pack_id, "kind": "knowledge", "meta": meta, "categories": categories, "structure": structure(path),
            "sources": brief(srcs.get("sources", [])), "verificationSources": brief(srcs.get("verificationSources", []))}


# Guides ------------------------------------------------------------------------------------------------------

def locate(query):
    """Which pack holds a guide (category + id) or a protocol (id); the Knowledge and Medical pages link here."""
    cat, item = query.get("category"), slug(query.get("id"), "guide")
    for name in sorted(os.listdir(PACKS)) if os.path.isdir(PACKS) else []:
        meta = read_json(os.path.join(PACKS, name, "pack.json"), {})
        if cat and meta.get("kind") == "knowledge" and cat in meta.get("categoryOrder", []):
            if item in read_json(os.path.join(PACKS, name, cat, "category.json"), {}).get("guideOrder", []):
                return {"pack": name, "kind": "knowledge", "category": cat, "id": item}
        if not cat and meta.get("kind") == "medical" and item in meta.get("protocolOrder", []):
            return {"pack": name, "kind": "medical", "id": item}
    raise Problem("That isn't in any pack on this device.")


def guide_paths(pack_id, cat, gid, writable=True):
    path, meta = pack_dir(pack_id, "knowledge") if writable else (os.path.join(PACKS, slug(pack_id, "pack")), None)
    return path, meta, os.path.join(path, slug(cat, "category")), os.path.join(path, cat, slug(gid, "guide"))


def get_guide(query):
    path, _, cdir, gdir = guide_paths(query.get("pack"), query.get("category"), query.get("id"), writable=False)
    structure_ = read_json(os.path.join(gdir, "guide.json"))
    texts = {lang: open(os.path.join(gdir, f"guide.{lang}.md"), encoding="utf-8").read() for lang in bothy_packs.LANGS}
    url = f"/knowledge/packs/{query['pack']}/{query['category']}/{query['id']}/"
    guide = bothy_packs.files_to_guide(structure_, texts, lambda fig: url + fig["file"])
    for fig, meta in zip(guide.get("figures", []), structure_.get("figures", [])):
        fig["file"] = meta["file"]
        fig["licence"] = read_json(os.path.join(gdir, os.path.splitext(meta["file"])[0] + ".json"), {})
    return {"guide": guide, "review": structure_.get("review", {"state": "draft"}),
            "category": query["category"], "pack": query["pack"]}


def ensure_category(path, meta, cat):
    cdir = os.path.join(path, cat)
    info_path = os.path.join(cdir, "category.json")
    if not os.path.exists(info_path):
        write_json(info_path, {"id": cat, "intro": {"en": "", "de": ""}, "sections": {}, "sourceIds": [],
                               "fieldOrder": ["id", "intro", "sections", "guides", "lexicon", "references", "sourceIds"],
                               "guideOrder": []})
        write_json(os.path.join(cdir, "lexicon.json"), [])
        write_json(os.path.join(cdir, "references.json"), [])
    if cat not in meta["categoryOrder"]:
        meta["categoryOrder"].append(cat)
        published = meta["content"].setdefault("publishedCategoryIds", [])
        if cat not in published:
            published.append(cat)
        write_json(os.path.join(path, "pack.json"), meta)
    return read_json(info_path)


def place_guide(info, gid, section, remove=False):
    """Keep a category's guide order, and the guide lists of sections that have one, in step with where a guide
    lives. (The Knowledge pages place guides by their sectionId; some packs also list them per section.)"""
    if remove:
        info["guideOrder"] = [g for g in info["guideOrder"] if g != gid]
    elif gid not in info["guideOrder"]:
        info["guideOrder"].append(gid)
    for sid, sec in info.get("sections", {}).items():
        ids = sec.get("guideIds")
        if ids is None:
            continue
        if gid in ids and (remove or sid != section):
            sec["guideIds"] = [g for g in ids if g != gid]
        elif not remove and sid == section and gid not in ids:
            ids.append(gid)


def save_guide(body):
    pack_id, cat = body.get("pack"), body.get("category")
    guide = tidy(body.get("guide") or {})
    gid = slug(guide.get("id"), "guide")
    old_id = body.get("originalId") or gid
    shelves = structure(os.path.join(PACKS, slug(pack_id, "pack")))
    if cat not in shelves:
        raise Problem(f"{cat!r} isn't one of the Knowledge shelves.")
    if guide.get("sectionId") not in shelves[cat]:
        raise Problem("Pick a section for the guide.")
    if not (guide.get("title") or {}).get("en") and not (guide.get("title") or {}).get("de"):
        raise Problem("The guide needs a title.")
    review = body.get("review") or {"state": "draft"}
    if review.get("state") not in REVIEW_STATES:
        raise Problem("The review state is draft, ready or reviewed.")
    if review["state"] == "reviewed" and not str(review.get("by", "")).strip():
        raise Problem("A reviewed guide needs the name of the person who reviewed it.")
    with LOCK:
        path, meta = pack_dir(pack_id, "knowledge")
        info = ensure_category(path, meta, slug(cat, "category"))
        gdir = os.path.join(path, cat, gid)
        old_dir = os.path.join(path, cat, slug(old_id, "guide"))
        if gid != old_id and os.path.exists(gdir):
            raise Problem(f"Another guide in this category already uses the id {gid}.")
        old = read_json(os.path.join(old_dir, "guide.json"), {})
        # guide.json remembers where a converted picture originally came from; keep that for unchanged pictures.
        old_src = {f["file"]: f.get("src") for f in old.get("figures", [])}
        file_of = {}
        for fig in guide.get("figures", []):
            if not re.fullmatch(r"images/[A-Za-z0-9._-]+", fig.get("file", "")):
                raise Problem("A picture is missing its file. Add the picture again.")
            if not os.path.exists(os.path.join(old_dir, fig["file"])):
                raise Problem(f"The picture {fig['file']} isn't in this guide's folder any more. Add it again.")
            file = fig.pop("file")
            fig["src"] = old_src.get(file) or file
            file_of[fig["src"]] = os.path.basename(file)
            for extra in ("licence", "url"):
                fig.pop(extra, None)
            fig.setdefault("alt", {"en": "", "de": ""})
        if not old:  # a new guide gets every field the Knowledge pages show
            for key in ("figures", "tools", "steps", "checks", "mistakes", "sourceRefs", "externalRefs"):
                guide.setdefault(key, [])
            guide.setdefault("warning", {"title": {"en": "", "de": ""}, "text": {"en": "", "de": ""}})
            for key in ("summary", "outcome", "time", "level"):
                guide.setdefault(key, {"en": "", "de": ""})
            guide.setdefault("risk", "normal")
        try:
            structure_, texts = bothy_packs.guide_to_files(guide, lambda src: file_of[src])
        except (KeyError, TypeError, bothy_packs.PackError) as exc:
            raise Problem(f"The guide couldn't be saved: {exc}")
        structure_["review"] = {**review, "at": now()}
        snapshot(os.path.join(pack_id, cat, old_id), old_dir, "before-save")
        if gid != old_id and os.path.isdir(old_dir):
            os.rename(old_dir, gdir)
            place_guide(info, old_id, None, remove=True)
        os.makedirs(gdir, exist_ok=True)
        write_json(os.path.join(gdir, "guide.json"), structure_)
        for lang, text in texts.items():
            with open(os.path.join(gdir, f"guide.{lang}.md"), "w", encoding="utf-8") as fh:
                fh.write(text)
        used = {f["file"] for f in structure_["figures"]}
        images = os.path.join(gdir, "images")
        for name in os.listdir(images) if os.path.isdir(images) else []:
            stem = "images/" + os.path.splitext(name)[0]
            if not any(u.startswith(stem + ".") or u == "images/" + name for u in used):
                keep = os.path.join(HISTORY, pack_id, cat, gid, "removed-pictures")
                os.makedirs(keep, exist_ok=True)
                shutil.move(os.path.join(images, name), os.path.join(keep, name))
        place_guide(info, gid, guide["sectionId"])
        write_json(os.path.join(path, cat, "category.json"), info)
        report = rebuild(pack_id)
    return {"saved": gid, "build": report}


def delete_guide(body):
    pack_id, cat, gid = body.get("pack"), body.get("category"), body.get("id")
    with LOCK:
        path, _ = pack_dir(pack_id, "knowledge")
        gdir = os.path.join(path, slug(cat, "category"), slug(gid, "guide"))
        if not os.path.isdir(gdir):
            raise Problem("That guide doesn't exist.")
        trash = os.path.join(HISTORY, pack_id, cat, gid, stamp("deleted"))
        os.makedirs(os.path.dirname(trash), exist_ok=True)
        shutil.move(gdir, trash)
        info = read_json(os.path.join(path, cat, "category.json"))
        place_guide(info, gid, None, remove=True)
        write_json(os.path.join(path, cat, "category.json"), info)
        report = rebuild(pack_id)
    return {"deleted": gid, "keptIn": trash, "build": report}


def move_guide(body):
    pack_id, cat, gid = body.get("pack"), body.get("category"), body.get("id")
    to_cat, to_section = body.get("toCategory"), body.get("toSection")
    shelves = structure(os.path.join(PACKS, slug(pack_id, "pack")))
    if to_cat not in shelves or to_section not in shelves[to_cat]:
        raise Problem("Pick the shelf and section to move the guide to.")
    with LOCK:
        path, meta = pack_dir(pack_id, "knowledge")
        src = os.path.join(path, slug(cat, "category"), slug(gid, "guide"))
        if not os.path.isdir(src):
            raise Problem("That guide doesn't exist.")
        g = read_json(os.path.join(src, "guide.json"))
        g["sectionId"] = to_section
        if to_cat != cat:
            dest_info = ensure_category(path, meta, slug(to_cat, "category"))
            dest = os.path.join(path, to_cat, gid)
            if os.path.exists(dest):
                raise Problem(f"The shelf {to_cat} already has a guide called {gid}.")
            shutil.move(src, dest)
            info = read_json(os.path.join(path, cat, "category.json"))
            place_guide(info, gid, None, remove=True)
            write_json(os.path.join(path, cat, "category.json"), info)
            if "categoryId" in g:
                g["categoryId"] = to_cat
            write_json(os.path.join(dest, "guide.json"), g)
            place_guide(dest_info, gid, to_section)
            write_json(os.path.join(path, to_cat, "category.json"), dest_info)
        else:
            write_json(os.path.join(src, "guide.json"), g)
            info = read_json(os.path.join(path, cat, "category.json"))
            place_guide(info, gid, to_section)
            write_json(os.path.join(path, cat, "category.json"), info)
        report = rebuild(pack_id)
    return {"moved": gid, "build": report}


def history(query):
    rel = os.path.join(slug(query.get("pack"), "pack"), slug(query.get("category"), "category"), slug(query.get("id"), "guide"))
    root = os.path.join(HISTORY, rel)
    versions = sorted((v for v in os.listdir(root) if v != "removed-pictures"), reverse=True) if os.path.isdir(root) else []
    out = []
    for v in versions:
        title = ""
        md = os.path.join(root, v, "guide.en.md")
        if os.path.exists(md):
            title = bothy_packs._parse_markdown(open(md, encoding="utf-8").read())[0].get("title", "")
        out.append({"version": v, "title": title, "deleted": v.endswith("-deleted")})
    return {"versions": out}


def restore(body):
    pack_id, cat, gid, version = body.get("pack"), body.get("category"), body.get("id"), body.get("version", "")
    if not re.fullmatch(r"[0-9TZ-]+-(before-save|deleted)", version or ""):
        raise Problem("Pick a version to restore.")
    with LOCK:
        path, meta = pack_dir(pack_id, "knowledge")
        src = os.path.join(HISTORY, pack_id, slug(cat, "category"), slug(gid, "guide"), version)
        if not os.path.isdir(src):
            raise Problem("That version doesn't exist any more.")
        gdir = os.path.join(path, cat, gid)
        info = ensure_category(path, meta, cat)
        snapshot(os.path.join(pack_id, cat, gid), gdir, "before-save")
        os.makedirs(gdir, exist_ok=True)
        for name in os.listdir(src):
            if os.path.isfile(os.path.join(src, name)):
                shutil.copy2(os.path.join(src, name), gdir)
            elif name == "images":  # bring back pictures the version uses that are gone since
                os.makedirs(os.path.join(gdir, "images"), exist_ok=True)
                for pic in os.listdir(os.path.join(src, name)):
                    if not os.path.exists(os.path.join(gdir, "images", pic)):
                        shutil.copy2(os.path.join(src, name, pic), os.path.join(gdir, "images", pic))
        place_guide(info, gid, read_json(os.path.join(gdir, "guide.json")).get("sectionId"))
        write_json(os.path.join(path, cat, "category.json"), info)
        report = rebuild(pack_id)
    return {"restored": version, "build": report}


# Pictures ----------------------------------------------------------------------------------------------------

OPEN_LICENCES = ("CC0", "CC BY 4.0", "CC BY-SA 4.0", "Public domain")


def upload_image(body):
    pack_id, cat, gid = body.get("pack"), body.get("category"), body.get("guide")
    author, source, licence = (tidy(body.get(k, "")) for k in ("author", "source", "licence"))
    if not author or not source or not licence:
        raise Problem("Every picture needs its author, where it comes from, and its licence.")
    try:
        data = base64.b64decode(body.get("data", ""), validate=True)
    except ValueError:
        raise Problem("The picture didn't arrive complete. Try again.")
    name = re.sub(r"[^a-z0-9-]+", "-", os.path.splitext(str(body.get("name", "picture")))[0].lower()).strip("-")[:60] or "picture"
    with LOCK:
        path, _ = pack_dir(pack_id, "knowledge")
        images = os.path.join(path, slug(cat, "category"), slug(gid, "guide"), "images")
        os.makedirs(images, exist_ok=True)
        if data.lstrip()[:5] in (b"<?xml", b"<svg ") or data.lstrip().startswith(b"<svg"):
            if re.search(rb"<script|on[a-z]+\s*=|javascript:", data, re.I):
                raise Problem("This SVG contains scripts, which pictures can't have.")
            ext = ".svg"
            out = data
        else:
            try:
                from PIL import Image
                img = Image.open(io.BytesIO(data))
                img.load()
            except Exception:
                raise Problem("That file isn't a picture Bothy can read (use JPG, PNG, WebP or SVG).")
            img.thumbnail((MAX_IMAGE_SIDE, MAX_IMAGE_SIDE))
            if img.mode not in ("RGB", "RGBA"):
                img = img.convert("RGBA" if "A" in img.getbands() else "RGB")
            buf = io.BytesIO()
            img.save(buf, "WEBP", quality=82, method=5)
            ext, out = ".webp", buf.getvalue()
        final, n = name, 2
        while os.path.exists(os.path.join(images, final + ext)):
            final, n = f"{name}-{n}", n + 1
        with open(os.path.join(images, final + ext), "wb") as fh:
            fh.write(out)
        write_json(os.path.join(images, final + ".json"), {"origin": f"images/{final}{ext}", "author": author,
                                                            "source": source, "licence": licence,
                                                            "shareable": licence in OPEN_LICENCES, "added": now()})
    return {"file": f"images/{final}{ext}",
            "url": f"/knowledge/packs/{pack_id}/{cat}/{gid}/images/{final}{ext}", "shareable": licence in OPEN_LICENCES}


# Medical protocols -------------------------------------------------------------------------------------------

def get_protocol(query):
    path = os.path.join(PACKS, slug(query.get("pack"), "pack"))
    pdir = os.path.join(path, "protocols", slug(query.get("id"), "protocol"))
    structure_ = read_json(os.path.join(pdir, "protocol.json"))
    texts = {lang: open(os.path.join(pdir, f"protocol.{lang}.md"), encoding="utf-8").read() for lang in bothy_packs.LANGS}
    return {"protocol": bothy_packs.files_to_protocol(structure_, texts),
            "review": structure_.get("reviewState", {"state": "draft"})}


def save_protocol(body):
    pack_id = body.get("pack")
    protocol = tidy(body.get("protocol") or {})
    pid = slug(protocol.get("id"), "protocol")
    review = body.get("review") or {"state": "draft"}
    if review.get("state") not in REVIEW_STATES:
        raise Problem("The review state is draft, ready or reviewed.")
    if review["state"] == "reviewed" and not str(review.get("by", "")).strip():
        raise Problem("A protocol counts as medically reviewed only with the name of the qualified person who reviewed it.")
    for key in ("title", "summary"):
        protocol.setdefault(key, {"en": "", "de": ""})
    for key in ("red", "steps", "avoid"):
        protocol.setdefault(key, {"en": [], "de": []})
    for key, default in (("icon", pid[:3].upper()), ("category", "medical"), ("severity", "standard"),
                         ("professional", False), ("sources", []), ("visuals", [])):
        protocol.setdefault(key, default)
    with LOCK:
        path, meta = pack_dir(pack_id, "medical")
        pdir = os.path.join(path, "protocols", pid)
        structure_, texts = bothy_packs.protocol_to_files(protocol)
        structure_["reviewState"] = {**review, "at": now()}
        snapshot(os.path.join(pack_id, "protocols", pid), pdir, "before-save")
        os.makedirs(pdir, exist_ok=True)
        write_json(os.path.join(pdir, "protocol.json"), structure_)
        for lang, text in texts.items():
            with open(os.path.join(pdir, f"protocol.{lang}.md"), "w", encoding="utf-8") as fh:
                fh.write(text)
        if pid not in meta["protocolOrder"]:
            meta["protocolOrder"].append(pid)
            write_json(os.path.join(path, "pack.json"), meta)
        report = rebuild(pack_id)
    return {"saved": pid, "build": report}


def delete_protocol(body):
    pack_id, pid = body.get("pack"), body.get("id")
    with LOCK:
        path, meta = pack_dir(pack_id, "medical")
        pdir = os.path.join(path, "protocols", slug(pid, "protocol"))
        if not os.path.isdir(pdir):
            raise Problem("That protocol doesn't exist.")
        trash = os.path.join(HISTORY, pack_id, "protocols", pid, stamp("deleted"))
        os.makedirs(os.path.dirname(trash), exist_ok=True)
        shutil.move(pdir, trash)
        meta["protocolOrder"] = [p for p in meta["protocolOrder"] if p != pid]
        write_json(os.path.join(path, "pack.json"), meta)
        report = rebuild(pack_id)
    return {"deleted": pid, "build": report}


# Pack files: export, import, remove -------------------------------------------------------------------------

def drives():
    return bothy_pack_files.removable_drives(bothy_conf.USER)


def drive(drive_id, writable=False):
    for d in drives():
        if d["id"] == drive_id:
            if writable and not d["writable"]:
                raise Problem(f"{d['label']} is read-only.")
            return d
    raise Problem("That USB stick isn't connected any more.")


def inbox_add(path, name):
    """Put a file into the Files app's inbox, the way the Files app stores uploads."""
    import hashlib
    import uuid
    item_id = uuid.uuid4().hex
    temp, final = os.path.join(INBOX, f".{item_id}.partial"), os.path.join(INBOX, item_id)
    os.makedirs(temp, mode=0o700)
    digest = hashlib.sha256()
    with open(path, "rb") as src, open(os.path.join(temp, "content"), "xb") as out:
        for chunk in iter(lambda: src.read(1024 * 1024), b""):
            digest.update(chunk)
            out.write(chunk)
    meta = {"id": item_id, "name": name, "size": os.path.getsize(path), "sha256": digest.hexdigest(),
            "created_utc": now(), "client": "Knowledge editor"}
    write_json(os.path.join(temp, "metadata.json"), meta)
    os.replace(temp, final)
    return item_id


def pack_file_sources(_):
    """Pack files the editor can import: in the Files inbox and on USB sticks."""
    files = []
    if os.path.isdir(INBOX):
        for item in os.listdir(INBOX):
            meta = read_json(os.path.join(INBOX, item, "metadata.json"), {})
            if str(meta.get("name", "")).lower().endswith(".zip") and os.path.isfile(os.path.join(INBOX, item, "content")):
                files.append({"source": "files", "id": item, "name": meta["name"], "size": meta.get("size"),
                              "added": meta.get("created_utc")})
    files.sort(key=lambda f: f.get("added") or "", reverse=True)
    out = []
    for d in drives():
        found = []
        base = d["path"]
        for root, dirs, names in os.walk(base):
            depth = 0 if root == base else os.path.relpath(root, base).count(os.sep) + 1
            dirs[:] = sorted(x for x in dirs if not x.startswith(".")) if depth < 2 else []
            for name in sorted(names):
                if name.lower().endswith(".zip") and not name.startswith("."):
                    full = os.path.join(root, name)
                    found.append({"source": "drive", "drive": d["id"], "size": os.path.getsize(full),
                                  "name": os.path.relpath(full, base).replace(os.sep, "/")})
            if len(found) > 200:
                break
        out.append({"id": d["id"], "label": d["label"], "writable": d["writable"], "files": found})
    return {"files": files, "drives": out}


def pack_file_path(body):
    if body.get("source") == "files":
        item = str(body.get("id", ""))
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,95}", item):
            raise Problem("Pick a file.")
        path = os.path.join(INBOX, item, "content")
    elif body.get("source") == "drive":
        d = drive(body.get("drive"))
        path = os.path.realpath(os.path.join(d["path"], str(body.get("name", ""))))
        if not path.startswith(os.path.realpath(d["path"]) + os.sep):
            raise Problem("Pick a file on the stick.")
    else:
        raise Problem("Pick a file.")
    if not os.path.isfile(path):
        raise Problem("That file isn't there any more.")
    return path


def import_inspect(body):
    result = bothy_pack_files.inspect(pack_file_path(body), PACKS, STAGING)
    if not result["ok"]:
        raise Problem(f"This file can't be imported: {result['problem']}")
    return result


def import_install(body):
    mode = body.get("mode", "new")
    if mode not in ("new", "replace", "copy"):
        raise Problem("Choose how to import the pack.")
    path = pack_file_path(body)
    with LOCK:
        try:
            result = bothy_pack_files.install(path, PACKS, STAGING, mode=mode, new_id=body.get("newId"), keep_root=KEPT)
        except bothy_packs.PackError as exc:
            raise Problem(f"The pack wasn't imported: {exc}")
        report = rebuild(result["id"])
    return {"installed": result["id"], "summary": result["summary"], "keptOld": bool(result["replaced"]), "build": report}


def remove_pack(body):
    pack_id = slug(body.get("pack"), "pack")
    path = os.path.join(PACKS, pack_id)
    if not os.path.isfile(os.path.join(path, "pack.json")):
        raise Problem(f"There's no pack called {pack_id}.")
    with LOCK:
        os.makedirs(KEPT, exist_ok=True)
        os.rename(path, os.path.join(KEPT, f"{pack_id}-{stamp('removed')}"))
        report = rebuild()
    return {"removed": pack_id, "build": report}


def export_pack(body):
    pack_id = slug(body.get("pack"), "pack")
    scope = body.get("scope", "pack")
    path = os.path.join(PACKS, pack_id)
    if not os.path.isfile(os.path.join(path, "pack.json")):
        raise Problem(f"There's no pack called {pack_id}.")
    categories = guides = None
    if scope == "category":
        categories = [slug(body.get("category"), "category")]
    elif scope == "guide":
        guides = [f"{slug(body.get('category'), 'category')}/{slug(body.get('guide'), 'guide')}"]
    elif scope != "pack":
        raise Problem("Choose what to export.")
    new_id = body.get("id") or None
    if new_id:
        slug(new_id, "pack")
    to_files, to_drive = bool(body.get("toFiles", True)), body.get("drive")
    if not to_files and not to_drive:
        raise Problem("Choose where to save the pack file.")
    target_drive = drive(to_drive, writable=True) if to_drive else None
    work = os.path.join(KNOWLEDGE_DIR, ".exports")
    try:
        report = bothy_pack_files.export(path, work, categories=categories, guides=guides,
                                         shareable=body.get("mode") == "shareable", new_id=new_id,
                                         title=tidy(body.get("title") or "") or None,
                                         text_licence=body.get("licence") or None)
    except bothy_packs.PackError as exc:
        raise Problem(f"The pack wasn't exported: {exc}")
    out = {"name": report["name"], "size": report["size"], "summary": report["summary"], "shareable": report["shareable"],
           "leftOut": len(report["leftOut"]), "leftOutFiles": report["leftOut"][:40]}
    try:
        if to_files:
            item = inbox_add(report["file"], report["name"])
            out["download"] = f"/api/transfer/inbox/{item}/download"
        if target_drive:
            folder = os.path.join(target_drive["path"], DRIVE_FOLDER)
            os.makedirs(folder, exist_ok=True)
            shutil.copyfile(report["file"], os.path.join(folder, report["name"]))
            out["drive"] = f"{target_drive['label']}/{DRIVE_FOLDER}/{report['name']}"
    finally:
        os.remove(report["file"])
    return out


def community(_):
    """The community collection's packs, with what's installed here."""
    try:
        catalogue = bothy_pack_files.read_catalogue(CATALOGUE, timeout=15)
    except (OSError, ValueError) as exc:
        return {"reachable": False, "url": CATALOGUE, "error": str(getattr(exc, "reason", exc))}
    except bothy_packs.PackError as exc:
        return {"reachable": False, "url": CATALOGUE, "error": str(exc)}
    return {"reachable": True, "url": CATALOGUE, "name": catalogue["name"], "updated": catalogue["updated"],
            "packs": bothy_pack_files.catalogue_status(catalogue, PACKS)}


def community_install(body):
    pack_id = slug(body.get("id"), "pack")
    try:
        catalogue = bothy_pack_files.read_catalogue(CATALOGUE, timeout=15)
    except (OSError, ValueError, bothy_packs.PackError) as exc:
        raise Problem(f"Can't reach the community collection: {getattr(exc, 'reason', exc)}")
    entry = next((e for e in catalogue["packs"] if e["id"] == pack_id), None)
    if not entry:
        raise Problem(f"The community collection has no pack called {pack_id}.")
    mine = bothy_pack_files.installed(PACKS).get(pack_id)
    if mine and bothy_pack_files.version_key(mine.get("version")) >= bothy_pack_files.version_key(entry["version"]):
        raise Problem(f"{pack_id} {mine.get('version')} is already installed.")
    with LOCK:
        try:
            result = bothy_pack_files.install_entry(CATALOGUE, entry, PACKS, STAGING, keep_root=KEPT)
        except (OSError, ValueError, bothy_packs.PackError) as exc:
            raise Problem(f"The pack wasn't installed: {getattr(exc, 'reason', exc)}")
        report = rebuild(result["id"])
    return {"installed": result["id"], "updated": result["updated"], "version": entry["version"], "build": report}


def copy_pack(body):
    pack_id = slug(body.get("pack"), "pack")
    with LOCK:
        try:
            new_id = bothy_pack_files.copy_pack(PACKS, pack_id, body.get("newId"), tidy(body.get("title") or "") or None)
        except bothy_packs.PackError as exc:
            raise Problem(str(exc))
        report = rebuild(new_id)
    return {"pack": new_id, "build": report}


# HTTP --------------------------------------------------------------------------------------------------------

GET_ROUTES = {"/packs": list_packs, "/pack": pack_contents, "/guide": get_guide, "/history": history,
              "/protocol": get_protocol, "/locate": locate, "/files": pack_file_sources, "/community": community,
              "/structure": lambda q: {"structure": structure()}}
POST_ROUTES = {"/packs/create": create_pack, "/guide/save": save_guide, "/guide/delete": delete_guide,
               "/guide/move": move_guide, "/history/restore": restore, "/image/upload": upload_image,
               "/protocol/save": save_protocol, "/protocol/delete": delete_protocol, "/packs/remove": remove_pack,
               "/export": export_pack, "/import/inspect": import_inspect, "/import/install": import_install,
               "/community/install": community_install, "/packs/copy": copy_pack}


class Handler(BaseHTTPRequestHandler):
    server_version = "BothyKnowledgeEditor/2"

    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (self.command, self.path.split("?")[0]))

    def reply(self, status, payload):
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def handle_request(self, routes, body_reader):
        if not TOKEN or not hmac.compare_digest(self.headers.get("X-Bothy-Gateway", ""), TOKEN):
            return self.reply(403, {"ok": False, "error": "The editor is only reachable through the Settings gateway."})
        parts = urlsplit(self.path)
        path = parts.path[len(PREFIX):] if parts.path.startswith(PREFIX) else parts.path
        handler = routes.get(path.rstrip("/") or "/")
        if handler is None:
            return self.reply(404, {"ok": False, "error": "unknown editor route"})
        try:
            arg = body_reader(parts)
            result = handler(arg)
            self.reply(200, {"ok": True, **result})
        except Problem as exc:
            self.reply(400, {"ok": False, "error": str(exc)})
        except (FileNotFoundError, KeyError) as exc:
            self.reply(404, {"ok": False, "error": f"Not found: {exc}"})
        except (ValueError, bothy_packs.PackError) as exc:
            self.reply(400, {"ok": False, "error": str(exc)})
        except PermissionError as exc:
            self.reply(500, {"ok": False, "error": f"Bothy isn't allowed to write {exc.filename}. The packs folder "
                                                   "must belong to the desktop user."})
        except Exception as exc:  # report it instead of dropping the connection
            import traceback
            traceback.print_exc()
            self.reply(500, {"ok": False, "error": f"The editor hit an unexpected problem: {exc!r}"})

    def do_GET(self):
        self.handle_request(GET_ROUTES, lambda parts: {k: v[0] for k, v in parse_qs(parts.query).items()})

    def do_POST(self):
        def body(_):
            length = int(self.headers.get("Content-Length", "0") or 0)
            if length > MAX_BODY:
                raise Problem("That's too large to save in one go.")
            return json.loads(self.rfile.read(length).decode("utf-8") or "{}")
        self.handle_request(POST_ROUTES, body)


def main():
    os.makedirs(HISTORY, exist_ok=True)
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    server.daemon_threads = True
    print(f"Knowledge editor on 127.0.0.1:{PORT}, packs in {PACKS}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
