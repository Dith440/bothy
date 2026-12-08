#!/usr/bin/env python3
"""Bothy Knowledge editor: reads and writes guides and protocols in the device's knowledge packs.

Listens only on 127.0.0.1. Browsers reach it through the Settings gateway (/api/settings/gateway/api/
knowledge-editor/...), which checks the Settings PIN session and CSRF token and adds a secret header this service
requires. Every save keeps the previous version, rebuilds the Knowledge and Medical content, and reports problems
in plain words. The file format is described in docs/knowledge-packs.md.
"""
import base64
import datetime
import hashlib
import hmac
import io
import json
import os
import re
import shutil
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import time
import urllib.error
import urllib.request
import uuid
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, "/usr/local/lib/bothy")
HERE = os.path.dirname(os.path.realpath(__file__))
sys.path.insert(1, os.path.join(HERE, "..", "knowledge-packs"))
sys.path.insert(2, os.path.join(HERE, "..", "common"))
import bothy_conf  # noqa: E402  (deck settings: content folder, desktop user)
import bothy_packs  # noqa: E402
import bothy_pack_files  # noqa: E402
import bothy_pdf_clean  # noqa: E402

PORT = int(os.environ.get("KNOWLEDGE_EDITOR_PORT", "8101"))
TOKEN = os.environ.get("BOTHY_GATEWAY_TOKEN", "")
PACKS = os.environ.get("KNOWLEDGE_PACKS", bothy_conf.content("knowledge/packs"))
BUILD_OUT = os.environ.get("KNOWLEDGE_BUILD_OUT", "/var/lib/bothy-knowledge")
HISTORY = os.path.join(BUILD_OUT, "history")
KNOWLEDGE_DIR = os.path.dirname(PACKS)
STAGING = os.path.join(KNOWLEDGE_DIR, ".imports")    # same disk as the packs, so installing is a quick move
KEPT = os.path.join(KNOWLEDGE_DIR, ".replaced")       # packs replaced or removed, kept until the next few
INBOX = os.environ.get("BOTHY_TRANSFER_INBOX", os.path.join(bothy_conf.content("bothy-transfer"), "inbox"))
TRASH = os.path.join(os.path.dirname(INBOX), "trash")  # the Files app's trash
DRIVE_FOLDER = "Bothy packs"
CATALOGUE = bothy_conf.get("BOTHY_KNOWLEDGE_CATALOGUE", bothy_pack_files.DEFAULT_CATALOGUE)
# The key its signature must match (the collection's own, or BOTHY_KNOWLEDGE_CATALOGUE_KEY for another one).
CATALOGUE_KEY = bothy_pack_files.catalogue_key(CATALOGUE, bothy_conf.get("BOTHY_KNOWLEDGE_CATALOGUE_KEY", ""))
# Where people send guides to the community collection (a GitHub form; the deck shows it as a link and QR code).
SHARE_URL = bothy_conf.get("BOTHY_KNOWLEDGE_SHARE", "https://github.com/Dith440/bothy-knowledge/issues/new?template=share-guides.yml")
STRUCTURE = os.environ.get("KNOWLEDGE_STRUCTURE", "/var/www/html/knowledge/assets/knowledge-structure-v1.js")
MAX_BODY = int(os.environ.get("KNOWLEDGE_EDITOR_MAX_IMAGE_BYTES", str(20 * 1024 * 1024))) * 4 // 3 + 65536
MAX_IMAGE_SIDE = 1600
KEEP_VERSIONS = 50
PREFIX = "/api/knowledge-editor"
REVIEW_STATES = ("draft", "ready", "reviewed")
GUIDE_MODULES = ("figures", "technical", "tools", "warning", "steps", "note", "checks", "mistakes", "sources",
                 "factsheet", "table", "callout", "links",
                 "qa", "quote", "features", "lookalike", "season", "comparison", "media", "place")
# An entry's parts beyond how-tos (BOTHY_KNOWLEDGE_ENTRIES_V1), each with the most it may hold.
ENTRY_LIMITS = {"facts": 12, "factSheets": 10, "tables": 10, "callouts": 20, "links": 10,
                "qas": 10, "quotes": 20, "features": 10, "lookalikes": 10, "seasons": 10, "comparisons": 10, "media": 10,
                "places": 10}
# Where a see-also link may lead: another entry, a page of this Bothy, or a website.
LINK_TARGET = re.compile(r"^(?:guide:[a-z0-9][a-z0-9-]*/[a-z0-9][a-z0-9-]*|/(?!/)[A-Za-z0-9._~/#?=&%-]{0,300}|https?://[^\s\"<>]{1,1000})$")
# How an own section (a module of one's own) may look.
NOTE_ICONS = ("guides", "info", "alert", "check", "xcircle", "backpack", "steps", "list", "image", "book", "lightbulb",
              "star", "heart", "flag", "clock", "water", "fire", "shelter", "food", "knot", "navigation", "tools",
              "communications", "plant", "mushroom", "tracking", "weather", "gardening", "livestock", "construction",
              "clothing", "radiation", "energy", "electrical", "measurement", "planning", "sanitation", "care", "security",
              "lexicon", "table", "folder", "media", "pin")
NOTE_COLORS = ("teal", "green", "blue", "violet", "amber", "red", "grey")
NOTE_STYLES = ("text", "list", "numbered")
PROTOCOL_MODULES = ("red", "steps", "avoid", "note")
MY_PROTOCOLS = "my-protocols"  # where protocols written on the Medical page go, unless they're in another pack of yours
LOCK = threading.Lock()
MY_PACK = "my-guides"  # where guides written on the Knowledge pages go, unless they're in another pack of yours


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


MULTILINE = ("body", "text")  # a step's text, an own section's text, the warning's text


def tidy(value, key="", lines=False):
    """Trimmed text; one line, except in the texts that may have several (each line trimmed, no empty ones);
    code is kept as typed. The spaces inside a line stay as they are, as in one-line text: a table's empty cell is
    "|  |", and a protocol or guide saved unchanged keeps its files byte for byte."""
    if isinstance(value, str):
        if key == "code":
            return value
        if lines:
            return "\n".join(part for part in (x.strip() for x in value.split("\n")) if part)
        return re.sub(r"\s*[\r\n]+\s*", " ", value).strip()
    if isinstance(value, list):
        return [tidy(v, key, lines) for v in value]
    if isinstance(value, dict):
        return {k: tidy(v, k, lines or k in MULTILINE) for k, v in value.items()}
    return value


def built_in():
    """The structure file the Knowledge pages start from: groups, shelves and their sections."""
    text = open(STRUCTURE, encoding="utf-8").read()
    return json.loads(text[text.index("=") + 1:].strip().rstrip(";"))


def structure(pack_path=None):
    """The Knowledge shelves, {category id: [section ids]}: the built-in ones, plus the shelves and sections that
    packs on this device add (a category with a title is a shelf of its own)."""
    data = built_in()
    shelves = {c["id"]: [s["id"] for s in c.get("sections", [])] for g in data["groups"] for c in g["categories"]}
    paths = [os.path.join(PACKS, name) for name, meta in packs_in_order() if meta.get("kind") == "knowledge"]
    if pack_path and pack_path not in paths:
        paths.append(pack_path)
    for path in paths:
        meta = read_json(os.path.join(path, "pack.json"), {})
        for cat in meta.get("categoryOrder", []):
            info = read_json(os.path.join(path, cat, "category.json"), {})
            if cat not in shelves:
                if not info.get("title"):
                    continue
                shelves[cat] = []
            shelves[cat] += [sid for sid in info.get("sections", {}) if sid not in shelves[cat]]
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
                "readOnly": bool(meta.get("readOnly")), "licence": meta.get("licence", ""), "version": meta.get("version", ""),
                "community": bool((meta.get("origin") or {}).get("catalogue")),
                "imported": bool((meta.get("origin") or {}).get("imported")), "authors": meta.get("authors", [])}
        if meta.get("kind") == "knowledge":
            item["guides"] = sum(len(read_json(os.path.join(PACKS, name, c, "category.json"), {}).get("guideOrder", []))
                                 for c in meta.get("categoryOrder", []))
        else:
            item["protocols"] = len(meta.get("protocolOrder", []))
            # BOTHY_PACK_MEDICATIONS_V1: medicines of the Medication library, if the pack has any.
            meds = read_json(os.path.join(PACKS, name, "medications.json"), {})
            if isinstance(meds, dict) and meds.get("medications"):
                item["medications"] = len(meds["medications"])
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

def packs_in_order():
    """[(name, pack.json)] in the order the Knowledge pages read them: your own packs, then community ones."""
    found = []
    for name in sorted(os.listdir(PACKS)) if os.path.isdir(PACKS) else []:
        meta = read_json(os.path.join(PACKS, name, "pack.json"), {})
        if meta:
            found.append((bool((meta.get("origin") or {}).get("catalogue") or (meta.get("origin") or {}).get("bundled")), name, meta))
    return [(name, meta) for _, name, meta in sorted(found, key=lambda x: (x[0], x[1]))]


def locate(query):
    """Which pack a page shows a guide (category + id) or protocol (id) from; the Knowledge pages link here."""
    cat, item = query.get("category"), slug(query.get("id"), "guide")
    for name, meta in packs_in_order():
        flags = {"readOnly": bool(meta.get("readOnly")), "community": bool((meta.get("origin") or {}).get("catalogue")),
                 "packTitle": meta.get("title")}
        if cat and meta.get("kind") == "knowledge" and cat in meta.get("categoryOrder", []):
            if item in read_json(os.path.join(PACKS, name, cat, "category.json"), {}).get("guideOrder", []):
                return {"pack": name, "kind": "knowledge", "category": cat, "id": item, **flags}
        if not cat and meta.get("kind") == "medical" and item in meta.get("protocolOrder", []):
            return {"pack": name, "kind": "medical", "id": item, **flags}
    raise Problem("That isn't in any pack on this device.")


MY_PACK_TITLE = {"en": "My entries", "de": "Meine Einträge"}
OLD_MY_PACK_TITLES = ({"en": "My guides", "de": "Meine Anleitungen"}, "My guides")


def ensure_my_pack():
    """The pack for entries written on the Knowledge pages; made the first time it's needed. A pack that still has
    the name it was given before entries ("My guides") gets the new one; a name someone chose stays."""
    path = os.path.join(PACKS, MY_PACK)
    if not os.path.isfile(os.path.join(path, "pack.json")):
        create_pack({"id": MY_PACK, "kind": "knowledge", "title": MY_PACK_TITLE["en"], "licence": "CC BY-SA 4.0"})
        meta = read_json(os.path.join(path, "pack.json"))
        meta["title"] = dict(MY_PACK_TITLE)
        write_json(os.path.join(path, "pack.json"), meta)
    else:
        meta = read_json(os.path.join(path, "pack.json"))
        if meta.get("title") in OLD_MY_PACK_TITLES:
            meta["title"] = dict(MY_PACK_TITLE)
            write_json(os.path.join(path, "pack.json"), meta)
    return path


def free_guide_id(cat, text):
    """A folder name from a title that no pack uses on this shelf yet."""
    import unicodedata
    base = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode().lower()
    base = re.sub(r"[^a-z0-9]+", "-", base.replace("ß", "ss")).strip("-")[:60].strip("-") or "guide"
    taken = set()
    for name, meta in packs_in_order():
        if cat in meta.get("categoryOrder", []):
            taken |= set(read_json(os.path.join(PACKS, name, cat, "category.json"), {}).get("guideOrder", []))
    gid, n = base, 2
    while gid in taken:
        gid, n = f"{base}-{n}", n + 1
    return gid


def with_section(path, meta, cat, section):
    """Make sure a category of this pack has an entry for the section, so the section page lists its guides."""
    info = ensure_category(path, meta, cat)
    if section not in info.setdefault("sections", {}):
        info["sections"][section] = {"description": {"en": "", "de": ""}}
        write_json(os.path.join(path, cat, "category.json"), info)


def set_field(info, key, value):
    """Set a category field and make sure it's listed in fieldOrder (only listed fields reach the pages)."""
    info[key] = value
    order = info.setdefault("fieldOrder", [])
    if key not in order:
        order.append(key)


def new_id(text, taken):
    import unicodedata
    base = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode().lower()
    base = re.sub(r"[^a-z0-9]+", "-", base.replace("ß", "ss")).strip("-")[:50].strip("-") or "item"
    found, n = base, 2
    while found in taken:
        found, n = f"{base}-{n}", n + 1
    return found


def text_in(lang, text, keep=None):
    """A bilingual text with this language set, keeping the other language of keep."""
    value = dict(keep) if isinstance(keep, dict) else {"en": "", "de": ""}
    value[lang if lang in bothy_packs.LANGS else "en"] = text
    return value


def lang_of(body):
    return body.get("lang") if body.get("lang") in bothy_packs.LANGS else "en"


def my_category(cat):
    """My guides' category.json for a shelf (made if needed): (pack path, pack.json, category info)."""
    ensure_my_pack()
    path, meta = pack_dir(MY_PACK, "knowledge")
    return path, meta, ensure_category(path, meta, cat)


def write_category(path, cat, info):
    write_json(os.path.join(path, cat, "category.json"), info)


def shelves(_):
    """Every shelf with its sections and pages, for the + New assistant and the shelf pages."""
    data = built_in()
    out = {}
    for group in data["groups"]:
        for c in group["categories"]:
            out[c["id"]] = {"id": c["id"], "title": c.get("title"), "icon": c.get("icon"), "group": group["id"],
                            "custom": False, "mine": False,
                            "sections": [{"id": s["id"], "title": s.get("title"), "custom": False} for s in c.get("sections", [])],
                            "pages": []}
    for name, meta in packs_in_order():
        if meta.get("kind") != "knowledge":
            continue
        for cat in meta.get("categoryOrder", []):
            info = read_json(os.path.join(PACKS, name, cat, "category.json"), {})
            shelf = out.get(cat)
            if not shelf:
                if not info.get("title"):
                    continue
                shelf = out[cat] = {"id": cat, "title": info["title"], "icon": info.get("icon") or "guides",
                                    "group": info.get("group"), "custom": True, "mine": name == MY_PACK,
                                    "description": info.get("description"), "sections": [], "pages": []}
            known = {s["id"] for s in shelf["sections"]}
            for sid, sec in info.get("sections", {}).items():
                if sid not in known and isinstance(sec, dict) and sec.get("title"):
                    shelf["sections"].append({"id": sid, "title": sec["title"], "custom": True, "mine": name == MY_PACK})
                    known.add(sid)
            for page in info.get("pages", []):
                if page.get("id") not in {p["id"] for p in shelf["pages"]}:
                    shelf["pages"].append({"id": page["id"], "title": page.get("title"), "mine": name == MY_PACK})
    groups = [{"id": g["id"], "title": g.get("title")} for g in data["groups"]]
    return {"groups": groups, "shelves": list(out.values())}


SHELF_ICONS = ("guides", "water", "fire", "shelter", "food", "knot", "navigation", "tools", "communications", "plant",
               "mushroom", "tracking", "weather", "gardening", "livestock", "construction", "clothing", "radiation",
               "energy", "electrical", "measurement", "planning", "sanitation", "care", "security", "lexicon", "table",
               "folder", "media", "sources", "pin")


def create_shelf(body):
    title = tidy(body.get("title") or "")
    if not title:
        raise Problem("Give the shelf a name.")
    groups = {g["id"] for g in built_in()["groups"]}
    group = body.get("group") if body.get("group") in groups else None
    if not group:
        raise Problem("Choose the group the shelf belongs to.")
    icon = body.get("icon") if body.get("icon") in SHELF_ICONS else "guides"
    lang = lang_of(body)
    with LOCK:
        cat = new_id(title, set(structure()))
        path, meta, info = my_category(cat)
        set_field(info, "title", text_in(lang, title))
        set_field(info, "description", text_in(lang, tidy(body.get("description") or "")))
        set_field(info, "icon", icon)
        set_field(info, "group", group)
        set_field(info, "custom", True)
        write_category(path, cat, info)
        report = rebuild(MY_PACK)
    return {"category": cat, "build": report}


def update_shelf(body):
    """Change a shelf: its intro on any shelf; its name, description and icon on a shelf you made."""
    cat, lang = slug(body.get("category"), "category"), lang_of(body)
    if cat not in structure():
        raise Problem("That shelf doesn't exist.")
    with LOCK:
        path, meta, info = my_category(cat)
        if "intro" in body:
            set_field(info, "intro", text_in(lang, tidy(body["intro"] or ""), info.get("intro")))
        own = bool(info.get("custom") and info.get("title"))
        for key in ("title", "description"):
            if key in body:
                if not own:
                    raise Problem("Only shelves you made can be renamed.")
                set_field(info, key, text_in(lang, tidy(body[key] or ""), info.get(key)))
        if "icon" in body and own and body["icon"] in SHELF_ICONS:
            set_field(info, "icon", body["icon"])
        write_category(path, cat, info)
        report = rebuild(MY_PACK)
    return {"category": cat, "build": report}


def delete_shelf(body):
    cat = slug(body.get("category"), "category")
    with LOCK:
        path, meta = pack_dir(MY_PACK, "knowledge")
        info = read_json(os.path.join(path, cat, "category.json"), {})
        if not info.get("custom"):
            raise Problem("Only shelves you made can be deleted.")
        if info.get("guideOrder") or info.get("pages"):
            raise Problem("Delete the guides and pages on this shelf first.")
        snapshot(os.path.join(MY_PACK, cat, "_shelf"), os.path.join(path, cat), "deleted")
        shutil.rmtree(os.path.join(path, cat))
        meta["categoryOrder"] = [c for c in meta["categoryOrder"] if c != cat]
        published = meta["content"].get("publishedCategoryIds", [])
        meta["content"]["publishedCategoryIds"] = [c for c in published if c != cat]
        write_json(os.path.join(path, "pack.json"), meta)
        report = rebuild()
    return {"deleted": cat, "build": report}


def create_section(body):
    cat, lang = body.get("category"), lang_of(body)
    shelves_now = structure()
    if cat not in shelves_now:
        raise Problem("Open a shelf to add a section to it.")
    title = tidy(body.get("title") or "")
    if not title:
        raise Problem("Give the section a name.")
    with LOCK:
        path, meta, info = my_category(cat)
        sid = new_id(title, set(shelves_now[cat]) | set(info.get("sections", {})))
        sections = info.get("sections", {})
        sections[sid] = {"title": text_in(lang, title), "description": text_in(lang, tidy(body.get("description") or "")),
                         "custom": True}
        set_field(info, "sections", sections)
        write_category(path, cat, info)
        report = rebuild(MY_PACK)
    return {"category": cat, "section": sid, "build": report}


def update_section(body):
    """A section's description on any shelf; its name too on a section you made."""
    cat, sid, lang = body.get("category"), body.get("section"), lang_of(body)
    if sid not in structure().get(cat, []):
        raise Problem("That section doesn't exist.")
    with LOCK:
        path, meta, info = my_category(cat)
        sections = info.get("sections", {})
        sec = sections.setdefault(sid, {"description": {"en": "", "de": ""}})
        if "title" in body:
            if not sec.get("custom"):
                raise Problem("Only sections you made can be renamed.")
            sec["title"] = text_in(lang, tidy(body["title"] or ""), sec.get("title"))
        if "description" in body:
            sec["description"] = text_in(lang, tidy(body["description"] or ""), sec.get("description"))
        set_field(info, "sections", sections)
        write_category(path, cat, info)
        report = rebuild(MY_PACK)
    return {"category": cat, "section": sid, "build": report}


def delete_section(body):
    cat, sid = body.get("category"), body.get("section")
    with LOCK:
        path, meta = pack_dir(MY_PACK, "knowledge")
        info = read_json(os.path.join(path, slug(cat, "category"), "category.json"), {})
        sec = info.get("sections", {}).get(sid)
        if not sec or not sec.get("custom"):
            raise Problem("Only sections you made can be deleted.")
        in_use = [gid for gid in info.get("guideOrder", [])
                  if read_json(os.path.join(path, cat, gid, "guide.json"), {}).get("sectionId") == sid]
        if in_use:
            raise Problem("Move or delete the guides in this section first.")
        del info["sections"][sid]
        write_category(path, cat, info)
        report = rebuild(MY_PACK)
    return {"deleted": sid, "build": report}


def clean_block(block, cat):
    kind = block.get("type")
    if kind in ("heading", "text"):
        text = block.get("text") if isinstance(block.get("text"), dict) else {}
        keep = (lambda v: str(v or "").strip()) if kind == "text" else (lambda v: " ".join(str(v or "").split()))
        return {"type": kind, "text": {lang: keep(text.get(lang)) for lang in bothy_packs.LANGS}}
    if kind == "image":
        src = str(block.get("src") or "")
        if not re.fullmatch(r"/_images/" + re.escape(cat) + r"/[A-Za-z0-9._-]+", src):
            raise Problem("A picture on this page is missing its file. Add it again.")
        alt = block.get("alt") if isinstance(block.get("alt"), dict) else {}
        return {"type": "image", "src": src, "alt": {lang: " ".join(str(alt.get(lang) or "").split()) for lang in bothy_packs.LANGS}}
    raise Problem("A page holds headings, texts and pictures.")


def create_page(body):
    cat, lang = body.get("category"), lang_of(body)
    if cat not in structure():
        raise Problem("Open a shelf to add a page to it.")
    title = tidy(body.get("title") or "")
    if not title:
        raise Problem("Give the page a name.")
    with LOCK:
        path, meta, info = my_category(cat)
        taken = {p.get("id") for name, _ in packs_in_order()
                 for p in read_json(os.path.join(PACKS, name, cat, "category.json"), {}).get("pages", [])}
        pid = new_id(title, taken)
        pages = info.get("pages", [])
        pages.append({"id": pid, "title": text_in(lang, title), "blocks": []})
        set_field(info, "pages", pages)
        write_category(path, cat, info)
        report = rebuild(MY_PACK)
    return {"category": cat, "page": pid, "build": report}


def get_page(query):
    cat, pid = slug(query.get("category"), "category"), query.get("id")
    for name, meta in packs_in_order():
        for page in read_json(os.path.join(PACKS, name, cat, "category.json"), {}).get("pages", []):
            if page.get("id") == pid:
                return {"page": page, "pack": name, "mine": name == MY_PACK}
    raise Problem("That page doesn't exist.")


def save_page(body):
    cat = slug(body.get("category"), "category")
    page = body.get("page") or {}
    with LOCK:
        path, meta = pack_dir(MY_PACK, "knowledge")
        info = read_json(os.path.join(path, cat, "category.json"), {})
        pages = info.get("pages", [])
        index = next((i for i, p in enumerate(pages) if p.get("id") == page.get("id")), None)
        if index is None:
            raise Problem("Only pages you made can be changed here.")
        title = page.get("title") if isinstance(page.get("title"), dict) else {}
        snapshot(os.path.join(MY_PACK, cat, "_pages"), os.path.join(path, cat), "before-save")
        pages[index] = {"id": pages[index]["id"],
                        "title": {lang: " ".join(str(title.get(lang) or "").split()) for lang in bothy_packs.LANGS},
                        "blocks": [clean_block(b, cat) for b in page.get("blocks", []) if isinstance(b, dict)]}
        set_field(info, "pages", pages)
        write_category(path, cat, info)
        report = rebuild(MY_PACK)
    return {"page": page.get("id"), "build": report}


def delete_page(body):
    cat, pid = slug(body.get("category"), "category"), body.get("id")
    with LOCK:
        path, meta = pack_dir(MY_PACK, "knowledge")
        info = read_json(os.path.join(path, cat, "category.json"), {})
        pages = info.get("pages", [])
        if not any(p.get("id") == pid for p in pages):
            raise Problem("Only pages you made can be deleted.")
        snapshot(os.path.join(MY_PACK, cat, "_pages"), os.path.join(path, cat), "deleted")
        set_field(info, "pages", [p for p in pages if p.get("id") != pid])
        write_category(path, cat, info)
        report = rebuild(MY_PACK)
    return {"deleted": pid, "build": report}


def page_image(body):
    """A picture for a free page: stored with the shelf in My guides, with its licence, like every picture."""
    cat = slug(body.get("category"), "category")
    author, source, licence = (tidy(body.get(k, "")) for k in ("author", "source", "licence"))
    if not author or not source or not licence:
        raise Problem("Every picture needs its author, where it comes from, and its licence.")
    try:
        data = base64.b64decode(body.get("data", ""), validate=True)
    except ValueError:
        raise Problem("The picture didn't arrive complete. Try again.")
    name = re.sub(r"[^a-z0-9-]+", "-", os.path.splitext(str(body.get("name", "picture")))[0].lower()).strip("-")[:60] or "picture"
    with LOCK:
        path, meta, info = my_category(cat)
        folder = os.path.join(path, cat, bothy_packs.CATEGORY_IMAGES)
        os.makedirs(folder, exist_ok=True)
        ext, out = picture_bytes(data)
        final, n = name, 2
        while os.path.exists(os.path.join(folder, final + ext)):
            final, n = f"{name}-{n}", n + 1
        with open(os.path.join(folder, final + ext), "wb") as fh:
            fh.write(out)
        origin = f"/_images/{cat}/{final}{ext}"
        write_json(os.path.join(folder, final + ".json"), {"origin": origin, "author": author, "source": source,
                                                             "licence": licence, "shareable": licence in OPEN_LICENCES,
                                                             "added": now()})
    return {"src": origin, "url": f"/knowledge/packs/{MY_PACK}/{cat}/{bothy_packs.CATEGORY_IMAGES}/{final}{ext}"}


# Lexicon --------------------------------------------------------------------------------------------------------

def get_lexicon(query):
    """The lexicon entries of a shelf that are yours (in My guides), which the page can change."""
    cat = slug(query.get("category"), "category")
    path = os.path.join(PACKS, MY_PACK, cat, "lexicon.json")
    return {"entries": read_json(path, []) if os.path.exists(path) else []}


def save_lexicon(body):
    """Replace your lexicon entries on a shelf: [{id?, title: {en, de}, definition: {en, de}}]."""
    cat = slug(body.get("category"), "category")
    if cat not in structure():
        raise Problem("That shelf doesn't exist.")
    with LOCK:
        path, meta, info = my_category(cat)
        old = {e.get("id"): e for e in read_json(os.path.join(path, cat, "lexicon.json"), [])}
        taken, out = set(), []
        for entry in body.get("entries") or []:
            title = entry.get("title") if isinstance(entry.get("title"), dict) else {}
            definition = entry.get("definition") if isinstance(entry.get("definition"), dict) else {}
            clean = lambda pair: {lang: " ".join(str(pair.get(lang) or "").split()) for lang in bothy_packs.LANGS}
            title, definition = clean(title), clean(definition)
            eid = entry.get("id") if entry.get("id") in old and entry.get("id") not in taken else \
                new_id(title.get("en") or title.get("de") or "term", taken | set(old))
            keep = old.get(eid, {})
            if re.fullmatch(r"term(-\d+)?", eid) and (title.get("en") or title.get("de")):
                # A term added empty got a stand-in id; once it has a name, the id follows the name.
                eid = new_id(title.get("en") or title.get("de"), taken | (set(old) - {eid}))
            taken.add(eid)
            out.append({**keep, "id": eid, "title": title, "definition": definition})
        write_json(os.path.join(path, cat, "lexicon.json"), out)
        if "lexicon" not in info.get("fieldOrder", []):
            set_field(info, "lexicon", [])
            info.pop("lexicon", None)
            write_category(path, cat, info)
        report = rebuild(MY_PACK)
    return {"entries": out, "build": report}


# Sources --------------------------------------------------------------------------------------------------------

def get_sources(query):
    """The sources a pack cites, to pick one again."""
    pack_id = slug(query.get("pack"), "pack")
    srcs = read_json(os.path.join(PACKS, pack_id, "sources.json"), {})
    brief = lambda items: [{"id": x.get("id"), "title": x.get("title"), "author": x.get("author", ""),
                            "organization": x.get("organization", ""), "pdf": bool(x.get("localPath"))} for x in items]
    return {"sources": brief(srcs.get("sources", [])), "verificationSources": brief(srcs.get("verificationSources", []))}


def clean_pdf(data):
    """The PDF without scripts, automatic actions and attached files (bothy_pdf_clean), before it is stored. A PDF
    without any is kept as it is."""
    try:
        cleaned, removed = bothy_pdf_clean.clean_bytes(data, "This file")
    except bothy_pdf_clean.PdfProblem as exc:
        raise Problem(str(exc)[0].upper() + str(exc)[1:] + ".")
    return cleaned if removed else data


def add_source(body):
    """Cite a source in a guide: a book or document (optionally with its PDF), or a website.
    New sources are added to the guide's pack; the PDF goes to the pack's _files/ with its licence."""
    pack_id, cat, gid = slug(body.get("pack"), "pack"), slug(body.get("category"), "category"), slug(body.get("guide"), "guide")
    kind = body.get("kind", "document")
    lang = lang_of(body)
    note = tidy(body.get("note") or "")
    page_text = tidy(str(body.get("pages") or ""))
    first_page = int(re.match(r"\d+", page_text).group(0)) if re.match(r"\d+", page_text) else 0
    pdf = body.get("file") or None
    if pdf:
        author, source, licence = (tidy(pdf.get(k, "")) for k in ("author", "source", "licence"))
        if not author or not source or not licence:
            raise Problem("A PDF needs who made it, where it comes from, and its licence.")
        try:
            data = base64.b64decode(pdf.get("data", ""), validate=True)
        except ValueError:
            raise Problem("The PDF didn't arrive complete. Try again.")
        if not data.startswith(b"%PDF-"):
            raise Problem("That file isn't a PDF.")
        data = clean_pdf(data)
    with LOCK:
        path, meta = pack_dir(pack_id, "knowledge")
        srcs_path = os.path.join(path, "sources.json")
        srcs = read_json(srcs_path, {})
        srcs.setdefault("sources", [])
        srcs.setdefault("verificationSources", [])
        taken = {x.get("id") for x in srcs["sources"] + srcs["verificationSources"]}
        sid = body.get("sourceId")
        if sid and sid not in taken:
            raise Problem("That source isn't in this pack.")
        if not sid:
            title = tidy(body.get("title") or "")
            if not title:
                raise Problem("Give the source a title.")
            sid = new_id(f"{pack_id}-{title}", taken)
            empty = {"en": "", "de": ""}
            if kind == "website":
                url = str(body.get("url") or "").strip()
                if not re.match(r"^https?://", url):
                    raise Problem("A website needs its address (starting with http:// or https://).")
                srcs["verificationSources"].append({"id": sid, "title": text_in(lang, title), "organization": tidy(body.get("author") or ""),
                                                    "year": tidy(str(body.get("year") or "")), "url": url, "scope": dict(empty),
                                                    "reviewed": now()[:10]})
            else:
                entry = {"id": sid, "title": text_in(lang, title), "author": tidy(body.get("author") or ""),
                         "year": tidy(str(body.get("year") or "")), "pages": "", "language": "", "region": dict(empty),
                         "scope": dict(empty), "limits": dict(empty), "localPath": "", "dataPath": "", "expectedSha256": "",
                         "ranges": []}
                if pdf:
                    folder = os.path.join(path, bothy_packs.PACK_FILES)
                    os.makedirs(folder, exist_ok=True)
                    name = re.sub(r"[^a-z0-9-]+", "-", os.path.splitext(str(pdf.get("name") or sid))[0].lower()).strip("-")[:60] or sid
                    final, n = name, 2
                    while os.path.exists(os.path.join(folder, final + ".pdf")):
                        final, n = f"{name}-{n}", n + 1
                    with open(os.path.join(folder, final + ".pdf"), "wb") as fh:
                        fh.write(data)
                    origin = f"/{bothy_packs.PACK_FILES}/{final}.pdf"
                    write_json(os.path.join(folder, final + ".json"), {"origin": origin, "author": author, "source": source,
                                                                        "licence": licence, "shareable": licence in OPEN_LICENCES,
                                                                        "added": now()})
                    entry.update({"localPath": origin, "dataPath": f"{final}.pdf",
                                  "expectedSha256": hashlib.sha256(data).hexdigest()})
                srcs["sources"].append(entry)
            write_json(srcs_path, srcs)
            # The shelf's Sources tab lists it too.
            info = ensure_category(path, meta, cat)
            ids_key = "verificationSourceIds" if kind == "website" else "sourceIds"
            ids = info.get(ids_key, [])
            if sid not in ids:
                set_field(info, ids_key, ids + [sid])
                write_json(os.path.join(path, cat, "category.json"), info)
        website = any(x.get("id") == sid for x in srcs["verificationSources"])
    g = get_guide({"pack": pack_id, "category": cat, "id": gid})
    guide = g["guide"]
    ref = {"sourceId": sid, "note": text_in(lang, note)} if website else \
        {"sourceId": sid, "pages": page_text, "page": first_page, "note": text_in(lang, note)}
    guide.setdefault("externalRefs" if website else "sourceRefs", []).append(ref)
    result = save_guide({"pack": pack_id, "category": cat, "guide": guide, "originalId": gid, "review": g["review"]})
    return {"source": sid, "build": result["build"]}


def remove_source_ref(body):
    pack_id, cat, gid, sid = slug(body.get("pack"), "pack"), slug(body.get("category"), "category"), slug(body.get("guide"), "guide"), body.get("sourceId")
    g = get_guide({"pack": pack_id, "category": cat, "id": gid})
    guide = g["guide"]
    for key in ("sourceRefs", "externalRefs"):
        if key in guide:
            guide[key] = [r for r in guide[key] if r.get("sourceId") != sid]
    result = save_guide({"pack": pack_id, "category": cat, "guide": guide, "originalId": gid, "review": g["review"]})
    return {"removed": sid, "build": result["build"]}


def create_guide(body):
    """A new, empty guide in a section, in My guides; the page then fills it in."""
    shelves = structure()
    cat, section = body.get("category"), body.get("section")
    if cat not in shelves or section not in shelves[cat]:
        raise Problem("Open a section of a shelf to add a guide there.")
    title = tidy(body.get("title") or "")
    if not title:
        raise Problem("Give the guide a title.")
    lang = body.get("lang") if body.get("lang") in bothy_packs.LANGS else "en"
    ensure_my_pack()
    with LOCK:
        path, meta = pack_dir(MY_PACK, "knowledge")
        with_section(path, meta, cat, section)
        gid = free_guide_id(cat, title)
    titles = {"en": "", "de": ""}
    titles[lang] = title
    kind = bothy_packs.entry_kind(body.get("kind") or "howto")
    if kind not in bothy_packs.KINDS:
        raise Problem("This Bothy doesn't know that kind of entry.")
    # A how-to carries no kind, like every guide before entries, so older Bothys still read it.
    guide = {"id": gid, "sectionId": section, **({"kind": kind} if kind != "howto" else {}), "title": titles,
             **entry_start(kind, lang), "risk": "normal"}
    result = save_guide({"pack": MY_PACK, "category": cat, "review": {"state": "draft"}, "guide": guide})
    return {"pack": MY_PACK, "category": cat, "id": gid, "build": result["build"]}


def copy_guide(body):
    """Copy a guide you can't change in place (from the community collection) into My guides, to change it there.
    Your own packs come first, so the copy is the one the Knowledge pages show."""
    src_pack, cat, gid = slug(body.get("pack"), "pack"), slug(body.get("category"), "category"), slug(body.get("id"), "guide")
    src = os.path.join(PACKS, src_pack, cat, gid)
    if not os.path.isfile(os.path.join(src, "guide.json")):
        raise Problem("That guide doesn't exist.")
    ensure_my_pack()
    with LOCK:
        path, meta = pack_dir(MY_PACK, "knowledge")
        if os.path.exists(os.path.join(path, cat, gid)):
            raise Problem("This guide is already in My guides.")
        section = read_json(os.path.join(src, "guide.json")).get("sectionId")
        with_section(path, meta, cat, section)
        shutil.copytree(src, os.path.join(path, cat, gid))
        info = read_json(os.path.join(path, cat, "category.json"))
        place_guide(info, gid, section)
        write_json(os.path.join(path, cat, "category.json"), info)
        report = rebuild(MY_PACK)
    return {"pack": MY_PACK, "category": cat, "id": gid, "build": report}


def lan_addresses(_):
    """This device's addresses on the network, for links another device can open (QR codes)."""
    import subprocess
    try:
        out = subprocess.run(["hostname", "-I"], capture_output=True, text=True, timeout=5).stdout
    except (OSError, subprocess.SubprocessError):
        out = ""
    ips = [ip for ip in out.split() if re.fullmatch(r"\d+\.\d+\.\d+\.\d+", ip) and not ip.startswith("127.")]
    return {"addresses": ips}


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


def _pair(value, where):
    """{"en": ..., "de": ...} with both languages, each a string."""
    if not isinstance(value, dict) or set(value) - set(bothy_packs.LANGS) \
            or not all(isinstance(v, str) and len(v) <= 6000 for v in value.values()):
        raise Problem(f"{where} isn't readable.")
    return {lang: value.get(lang, "") for lang in bothy_packs.LANGS}


def check_entry_parts(guide):
    """The kind and the modules beyond how-tos: their shape and how much they may hold. Texts get both languages."""
    if "kind" in guide:
        guide["kind"] = bothy_packs.entry_kind(guide["kind"])
    if "kind" in guide and guide["kind"] not in bothy_packs.KINDS:
        raise Problem("This Bothy doesn't know that kind of entry.")
    for key, limit in ENTRY_LIMITS.items():
        if key in guide and (not isinstance(guide[key], list) or len(guide[key]) > limit
                             or not all(isinstance(x, dict) for x in guide[key])):
            raise Problem(f"An entry holds up to {limit} of these: {key}.")
    fact = lambda f, where: {"label": _pair(f.get("label", {}), where), "value": _pair(f.get("value", {}), where)}
    if "facts" in guide:
        guide["facts"] = [fact(f, "A quick fact") for f in guide["facts"]]
    if "factSheets" in guide:
        sheets = []
        for sheet in guide["factSheets"]:
            rows = sheet.get("rows", [])
            if not isinstance(rows, list) or len(rows) > 40 or not all(isinstance(r, dict) for r in rows):
                raise Problem("A key-facts module holds up to 40 rows.")
            sheets.append({"title": _pair(sheet.get("title", {}), "A key-facts heading"), "rows": [fact(r, "A key fact") for r in rows]})
        guide["factSheets"] = sheets
    if "tables" in guide:
        tables = []
        for table in guide["tables"]:
            header, rows = table.get("header", []), table.get("rows", [])
            if not isinstance(header, list) or not 1 <= len(header) <= bothy_packs.TABLE_COLUMNS or not isinstance(rows, list) \
                    or len(rows) > bothy_packs.TABLE_ROWS or any(not isinstance(r, list) or len(r) != len(header) for r in rows):
                raise Problem(f"A table has 1 to {bothy_packs.TABLE_COLUMNS} columns and up to {bothy_packs.TABLE_ROWS} rows, "
                              "each with a cell per column.")
            tables.append({"title": _pair(table.get("title", {}), "A table's heading"),
                           "header": [_pair(c, "A column heading") for c in header],
                           "rows": [[_pair(c, "A table cell") for c in row] for row in rows]})
        guide["tables"] = tables
    if "callouts" in guide:
        callouts = []
        for c in guide["callouts"]:
            if c.get("type") not in bothy_packs.CALLOUT_TYPES:
                raise Problem("A callout is info, tip, caution or danger.")
            callouts.append({"type": c["type"], "title": _pair(c.get("title", {}), "A callout's heading"),
                             "text": _pair(c.get("text", {}), "A callout's text")})
        guide["callouts"] = callouts
    if "links" in guide:
        blocks = []
        for block in guide["links"]:
            items = block.get("items", [])
            if not isinstance(items, list) or len(items) > 30 or not all(isinstance(i, dict) for i in items):
                raise Problem("A see-also module holds up to 30 links.")
            for item in items:
                if not isinstance(item.get("to"), str) or not LINK_TARGET.match(item["to"]):
                    raise Problem("A link leads to an entry, a page of this Bothy (/…), or a website (https://…).")
            blocks.append({"title": _pair(block.get("title", {}), "A see-also heading"),
                           "items": [{"to": i["to"], "label": _pair(i.get("label", {}), "A link's text")} for i in items]})
        guide["links"] = blocks
    check_profile_parts(guide)


def _items(block, key, most, what):
    items = block.get(key, [])
    if not isinstance(items, list) or len(items) > most or not all(isinstance(i, dict) for i in items):
        raise Problem(f"{what} holds up to {most}.")
    return items


def check_profile_parts(guide):
    """Release 2 (profiles and comparisons): Q&A, quotes, features, look-alikes, season calendar, comparisons, video
    and audio, places. A picture is one of the entry's own pictures; one that was removed from the entry is dropped."""
    pictures = {f.get("src") for f in guide.get("figures") or [] if isinstance(f, dict)}

    def picture(item, out):
        if isinstance(item.get("picture"), str) and item["picture"] in pictures:
            out["picture"] = item["picture"]
        return out

    if "qas" in guide:
        guide["qas"] = [{"title": _pair(b.get("title", {}), "A Q&A heading"),
                         "items": [{"q": _pair(i.get("q", {}), "A question"), "a": _pair(i.get("a", {}), "An answer")}
                                   for i in _items(b, "items", 40, "A Q&A module")]} for b in guide["qas"]]
    if "quotes" in guide:
        guide["quotes"] = [{"source": _pair(q.get("source", {}), "A quote's source"), "text": _pair(q.get("text", {}), "A quote")}
                           for q in guide["quotes"]]
    if "features" in guide:
        guide["features"] = [{"title": _pair(b.get("title", {}), "A features heading"),
                              "rows": [picture(r, {"label": _pair(r.get("label", {}), "A feature"),
                                                   "value": _pair(r.get("value", {}), "A feature's description")})
                                       for r in _items(b, "rows", 40, "A features module")]} for b in guide["features"]]
    if "lookalikes" in guide:
        guide["lookalikes"] = [{"title": _pair(b.get("title", {}), "A look-alikes heading"),
                                "items": [picture(i, {"name": _pair(i.get("name", {}), "A look-alike's name"),
                                                      "text": _pair(i.get("text", {}), "How to tell them apart")})
                                          for i in _items(b, "items", 12, "A look-alikes module")]} for b in guide["lookalikes"]]
    if "seasons" in guide:
        seasons = []
        for b in guide["seasons"]:
            rows = []
            for r in _items(b, "rows", 12, "A season calendar"):
                months = r.get("months", [])
                if not isinstance(months, list) or any(type(m) is not int or not 1 <= m <= 12 for m in months):
                    raise Problem("A season row's months are 1 to 12.")
                rows.append({"label": _pair(r.get("label", {}), "A season row"), "months": sorted(set(months))})
            seasons.append({"title": _pair(b.get("title", {}), "A season calendar's heading"), "rows": rows})
        guide["seasons"] = seasons
    if "comparisons" in guide:
        comparisons = []
        for b in guide["comparisons"]:
            options = _items(b, "options", 4, "A comparison")
            if not options:
                raise Problem("A comparison has at least one option.")
            comparisons.append({"title": _pair(b.get("title", {}), "A comparison's heading"),
                                "options": [{"name": _pair(o.get("name", {}), "An option's name"),
                                             **{k: _pair(o.get(k, {}), "An option's field") for k in bothy_packs.OPTION_FIELDS}}
                                            for o in options]})
        guide["comparisons"] = comparisons
    if "media" in guide:
        media = []
        for b in guide["media"]:
            items = _items(b, "items", 12, "A video and audio module")
            for i in items:
                if not isinstance(i.get("file"), str) or not bothy_packs.MEDIA_FILE.match(i["file"]):
                    raise Problem("A clip is a video or audio file of the shelf's media folder.")
            media.append({"title": _pair(b.get("title", {}), "A video and audio heading"),
                          "items": [{"file": i["file"], "label": _pair(i.get("label", {}), "A clip's name")} for i in items]})
        guide["media"] = media
    if "places" in guide:
        places = []
        for b in guide["places"]:
            items = _items(b, "items", 30, "A places module")
            for i in items:
                lat, lon = i.get("lat"), i.get("lon")
                if type(lat) not in (int, float) or type(lon) not in (int, float) or not -90 <= lat <= 90 or not -180 <= lon <= 180:
                    raise Problem("A place's latitude is -90 to 90 and its longitude -180 to 180.")
            places.append({"title": _pair(b.get("title", {}), "A places heading"),
                           "items": [{"name": _pair(i.get("name", {}), "A place's name"), "note": _pair(i.get("note", {}), "A place's note"),
                                      "lat": round(float(i["lat"]), 6), "lon": round(float(i["lon"]), 6)} for i in items]})
        guide["places"] = places


# How a new entry of each kind starts: its modules (in this order) and, for some, the labels of its quick facts.
# Everything can be changed on the page afterwards.
ENTRY_START = {
    "howto": {"fields": ["summary", "time", "level", "figures", "tools", "warning", "steps"]},
    "explainer": {"fields": ["summary", "notes", "factSheets", "figures", "sourceRefs"]},
    "profile": {"fields": ["summary", "facts", "factSheets", "figures", "callouts"], "facts": ["season", "where"],
                "callout": "caution"},
    "reference": {"fields": ["summary", "tables", "factSheets"]},
}
FACT_WORDS = {"season": {"en": "Season", "de": "Saison"}, "where": {"en": "Where", "de": "Wo"}}


def entry_start(kind, lang):
    """The fields a new entry of this kind starts with (empty, ready to fill in on the page)."""
    start = ENTRY_START[kind]
    empty = lambda: {"en": "", "de": ""}
    out, layout = {}, []
    for key in start["fields"]:
        if key in ("summary", "time", "level"):
            out[key] = empty()
        elif key == "facts":
            out["facts"] = [{"label": {**empty(), lang: FACT_WORDS[w][lang]}, "value": empty()} for w in start["facts"]]
        elif key == "warning":
            out["warning"] = {"title": empty(), "text": empty()}
            layout.append({"module": "warning", "wide": False})
        elif key == "notes":
            out["notes"] = [{"title": empty(), "text": empty(), "icon": "info", "color": "teal", "style": "text"}]
            layout.append({"module": "note", "wide": True})
        elif key == "factSheets":
            out["factSheets"] = [{"title": empty(), "rows": [{"label": empty(), "value": empty()}]}]
            layout.append({"module": "factsheet", "wide": False})
        elif key == "tables":
            out["tables"] = [{"title": empty(), "header": [empty(), empty(), empty()], "rows": [[empty(), empty(), empty()]]}]
            layout.append({"module": "table", "wide": True})
        elif key == "callouts":
            out["callouts"] = [{"type": start["callout"], "title": empty(), "text": empty()}]
            layout.append({"module": "callout", "wide": False})
        else:  # figures, tools, steps, sourceRefs: lists that start empty
            out[key] = []
            module = {"sourceRefs": "sources"}.get(key, key)
            layout.append({"module": module, "wide": module in ("steps", "sources")})
    out["layout"] = layout
    return out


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
    if "layout" in guide:  # the order and width of the page's modules
        layout = guide["layout"]
        if not isinstance(layout, list) or len(layout) > 200 or not all(
                isinstance(m, dict) and m.get("module") in GUIDE_MODULES and isinstance(m.get("wide"), bool)
                and not set(m) - {"module", "wide", "count", "title", "look"}
                and ("look" not in m or (m["module"] == "figures" and m["look"] == "album"))  # pictures shown as an album
                and ("count" not in m or (type(m["count"]) is int and 0 <= m["count"] <= 1000))  # a copy's share of its list
                and ("title" not in m or (isinstance(m["title"], dict) and not set(m["title"]) - set(bothy_packs.LANGS)
                                          and all(isinstance(v, str) and len(v) <= 200 for v in m["title"].values())))
                for m in layout):
            raise Problem("The guide's layout isn't readable.")
    for note in guide.get("notes") or []:
        if not isinstance(note, dict) or set(note) - {"title", "text", "icon", "color", "style"} \
                or note.get("icon", "guides") not in NOTE_ICONS or note.get("color", "teal") not in NOTE_COLORS \
                or note.get("style", "text") not in NOTE_STYLES:
            raise Problem("A section of the guide's own has a look this Bothy doesn't know.")
    check_entry_parts(guide)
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
        file_of, renamed = {}, {}
        for fig in guide.get("figures", []):
            if not re.fullmatch(r"images/[A-Za-z0-9._-]+", fig.get("file", "")):
                raise Problem("A picture is missing its file. Add the picture again.")
            if not os.path.exists(os.path.join(old_dir, fig["file"])):
                raise Problem(f"The picture {fig['file']} isn't in this guide's folder any more. Add it again.")
            file = fig.pop("file")
            shown_as = fig.get("src")
            fig["src"] = old_src.get(file) or file
            renamed[shown_as] = fig["src"]
            file_of[fig["src"]] = os.path.basename(file)
            for extra in ("licence", "url"):
                fig.pop(extra, None)
            fig.setdefault("alt", {"en": "", "de": ""})
        # Features and look-alikes show the entry's pictures by the address the page had; they follow the pictures.
        for parts_key, part in (("features", "rows"), ("lookalikes", "items")):
            for part_block in guide.get(parts_key) or []:
                for part_item in part_block.get(part, []):
                    if "picture" in part_item:
                        part_item["picture"] = renamed.get(part_item["picture"], part_item["picture"])
        if not old and "kind" not in guide:  # a new guide (from elsewhere) starts as a how-to; entries bring their own
            guide.setdefault("summary", {"en": "", "de": ""})
            for key in ("figures", "tools"):
                guide.setdefault(key, [])
            guide.setdefault("warning", {"title": {"en": "", "de": ""}, "text": {"en": "", "de": ""}})
            guide.setdefault("steps", [])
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


def deleted_guides(query):
    """The guides of a pack that were deleted and are still kept in its history, newest first."""
    pack_id = slug(query.get("pack"), "pack")
    path = os.path.join(PACKS, pack_id)
    meta = read_json(os.path.join(path, "pack.json"), {})
    root = os.path.join(HISTORY, pack_id)
    out = []
    if meta.get("kind") != "knowledge" or not os.path.isdir(root):
        return {"guides": out}
    shelves = structure(path)  # a guide comes back only onto a shelf that is still there
    for cat in sorted(os.listdir(root)):
        if cat not in shelves or not os.path.isdir(os.path.join(root, cat)):
            continue
        present = set(read_json(os.path.join(path, cat, "category.json"), {}).get("guideOrder", []))
        for gid in sorted(os.listdir(os.path.join(root, cat))):
            gdir = os.path.join(root, cat, gid)
            if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", gid) or gid in present or not os.path.isdir(gdir):
                continue  # kept shelf and page data (_shelf, _pages) aren't guides
            versions = sorted((v for v in os.listdir(gdir) if v != "removed-pictures"), reverse=True)
            if not versions or not versions[0].endswith("-deleted") or not os.path.isfile(os.path.join(gdir, versions[0], "guide.json")):
                continue
            title = {}
            for lang in bothy_packs.LANGS:
                md = os.path.join(gdir, versions[0], f"guide.{lang}.md")
                if os.path.exists(md):
                    title[lang] = bothy_packs._parse_markdown(open(md, encoding="utf-8").read())[0].get("title", "")
            out.append({"category": cat, "id": gid, "title": title, "version": versions[0]})
    out.sort(key=lambda g: g["version"], reverse=True)
    return {"guides": out}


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


def picture_bytes(data):
    """(extension, bytes) for an uploaded picture: SVGs as they are (without scripts), photos shrunk to WebP."""
    if data.lstrip()[:5] in (b"<?xml", b"<svg ") or data.lstrip().startswith(b"<svg"):
        if re.search(rb"<script|on[a-z]+\s*=|javascript:", data, re.I):
            raise Problem("This SVG contains scripts, which pictures can't have.")
        return ".svg", data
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
    return ".webp", buf.getvalue()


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
        ext, out = picture_bytes(data)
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
    if "layout" in protocol:  # the order and width of the protocol's modules
        layout = protocol["layout"]
        if not isinstance(layout, list) or len(layout) > 100 or not all(
                isinstance(m, dict) and m.get("module") in PROTOCOL_MODULES and isinstance(m.get("wide"), bool)
                and not set(m) - {"module", "wide"} for m in layout):
            raise Problem("The protocol's layout isn't readable.")
    for note in protocol.get("notes") or []:
        if not isinstance(note, dict) or set(note) - {"title", "text", "style", "icon", "color"} \
                or note.get("style", "text") not in NOTE_STYLES + ("table",) or note.get("icon", "info") not in NOTE_ICONS \
                or note.get("color", "teal") not in NOTE_COLORS:
            raise Problem("A section of the protocol's own has a look this Bothy doesn't know.")
        note.setdefault("title", {"en": "", "de": ""})
        note.setdefault("text", {"en": "", "de": ""})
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


# Protocols written on the Medical page (BOTHY_MEDICAL_EDIT_MODE_V1) ----------------------------------------------

def upload_medical_attachment(body):
    """Add a local reference to a private Medical pack."""
    import uuid

    kind = body.get("kind")
    if kind not in ("pdf", "image"):
        raise Problem("Choose a PDF or image.")
    try:
        data = base64.b64decode(body.get("data", ""), validate=True)
    except (TypeError, ValueError):
        raise Problem("The file did not arrive complete.")
    if not data or len(data) > 20 * 1024 * 1024:
        raise Problem("Choose a file up to 20 MiB.")
    if kind == "pdf":
        if not re.match(rb"%PDF-[12]\.[0-9]", data) or b"%%EOF" not in data[-1024:]:
            raise Problem("Choose a valid PDF file.")
        data = clean_pdf(data)
        extension, folder, catalog = ".pdf", bothy_packs.PACK_FILES, "docs.json"
    else:
        if not (data.startswith((b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff")) or
                data.startswith(b"RIFF") and data[8:12] == b"WEBP"):
            raise Problem("Choose a PNG, JPEG, or WebP image.")
        extension, data = picture_bytes(data)
        folder, catalog = "images", "visuals.json"
    title = tidy(os.path.splitext(os.path.basename(str(body.get("name", ""))))[0])[:120] or "Local reference"
    item_id = "local-medical-" + uuid.uuid4().hex
    filename = item_id + extension
    label = {"en": title, "de": title}
    note = {"en": "Local upload · Not medically reviewed", "de": "Lokaler Upload · Nicht medizinisch geprüft"}
    item = {"id": item_id, "title": label, "local": True}
    if kind == "pdf":
        item.update(file=filename, summary=note, status="unreviewed", code="PDF")
    else:
        item.update(image=filename, thumb=filename, desc=note)
    pack_id = "local-medical-files"
    with LOCK:
        path = os.path.join(PACKS, pack_id)
        if not os.path.isdir(path):
            create_pack({"id": pack_id, "kind": "medical", "title": "Local medical files", "licence": "All rights reserved"})
        path, meta = pack_dir(pack_id, "medical")
        if not meta.get("private"):
            raise Problem("The local Medical files pack is not private.")
        catalog_path = os.path.join(path, catalog)
        entries = read_json(catalog_path)
        target = os.path.join(path, folder, filename)
        os.makedirs(os.path.dirname(target), exist_ok=True)
        try:
            with open(target, "xb") as output:
                output.write(data)
            write_json(catalog_path, [*entries, item])
        except Exception:
            if os.path.isfile(target):
                os.unlink(target)
            raise
        rebuild(pack_id)
    return {"id": item_id}



def delete_medical_attachment(body):
    item_id = str(body.get("id", ""))
    if body.get("confirmed") is not True:
        raise Problem("Confirm deletion first.")
    kind = body.get("kind", "pdf")
    if kind not in ("pdf", "image") or not re.fullmatch(r"local-medical-[0-9a-f]{32}", item_id):
        raise Problem("Choose an uploaded file.")
    pack_id = "local-medical-files"
    pdf = kind == "pdf"
    filename = item_id + (".pdf" if pdf else ".webp")
    folder, catalog_name = (bothy_packs.PACK_FILES, "docs.json") if pdf else ("images", "visuals.json")
    with LOCK:
        path, meta = pack_dir(pack_id, "medical")
        if not meta.get("private"):
            raise Problem("The local Medical files pack is not private.")
        catalog = os.path.join(path, catalog_name)
        entries = read_json(catalog)
        item = next((row for row in entries if row.get("id") == item_id), None)
        fields = ("file",) if pdf else ("image", "thumb")
        if not item or item.get("local") is not True or any(item.get(field) != filename for field in fields):
            raise Problem("That uploaded file is no longer available.")
        target = os.path.join(path, folder, filename)
        staged = target + ".deleting"
        os.rename(target, staged)
        try:
            write_json(catalog, [row for row in entries if row.get("id") != item_id])
            rebuild(pack_id)
            os.unlink(staged)
        except Exception:
            os.rename(staged, target)
            write_json(catalog, entries)
            rebuild(pack_id)
            raise
    return {"deleted": item_id}


def ensure_my_protocols():
    """The pack for protocols written on the Medical page; made the first time it's needed."""
    path = os.path.join(PACKS, MY_PROTOCOLS)
    if not os.path.isfile(os.path.join(path, "pack.json")):
        create_pack({"id": MY_PROTOCOLS, "kind": "medical", "title": "My protocols", "licence": "CC BY-SA 4.0"})
        meta = read_json(os.path.join(path, "pack.json"))
        meta["title"] = {"en": "My protocols", "de": "Meine Protokolle"}
        write_json(os.path.join(path, "pack.json"), meta)
    return path


def free_protocol_id(text):
    """A protocol id from a title that no medical pack uses yet."""
    import unicodedata
    base = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode().lower()
    base = re.sub(r"[^a-z0-9]+", "-", base.replace("ß", "ss")).strip("-")[:60].strip("-") or "protocol"
    taken = set()
    for _, meta in packs_in_order():
        if meta.get("kind") == "medical":
            taken |= set(meta.get("protocolOrder", []))
    pid, n = base, 2
    while pid in taken:
        pid, n = f"{base}-{n}", n + 1
    return pid


def create_protocol(body):
    """A new protocol with red flags, steps and things to avoid, still empty; the Medical page then fills it in.
    It goes into the pack named (one of your own medical packs) or into My protocols."""
    title = tidy(body.get("title") or "")
    if not title:
        raise Problem("Give the protocol a title.")
    lang = body.get("lang") if body.get("lang") in bothy_packs.LANGS else "en"
    pack_id = body.get("pack") or MY_PROTOCOLS
    if pack_id == MY_PROTOCOLS:
        ensure_my_protocols()
    pack_dir(pack_id, "medical")  # refuses a pack that isn't yours or isn't medical
    pid = free_protocol_id(title)
    titles = {"en": "", "de": ""}
    titles[lang] = title
    protocol = {"id": pid, "icon": "", "category": body.get("category") or "medical", "severity": "standard",
                "professional": False, "title": titles, "summary": {"en": "", "de": ""},
                "red": {"en": [], "de": []}, "steps": {"en": [], "de": []}, "avoid": {"en": [], "de": []},
                "sources": [], "visuals": []}
    result = save_protocol({"pack": pack_id, "protocol": protocol, "review": {"state": "draft"}})
    return {"pack": pack_id, "id": pid, "build": result["build"]}


def protocol_history(query):
    root = os.path.join(HISTORY, slug(query.get("pack"), "pack"), "protocols", slug(query.get("id"), "protocol"))
    versions = sorted(os.listdir(root), reverse=True) if os.path.isdir(root) else []
    out = []
    for v in versions:
        md = os.path.join(root, v, "protocol.en.md")
        title = ""
        if os.path.exists(md):
            title = bothy_packs._parse_markdown(open(md, encoding="utf-8").read().split("\n## ", 1)[0] + "\n")[0].get("title", "")
        out.append({"version": v, "title": title, "deleted": v.endswith("-deleted")})
    return {"versions": out}


def protocol_restore(body):
    pack_id, pid, version = body.get("pack"), slug(body.get("id"), "protocol"), body.get("version", "")
    if not re.fullmatch(r"[0-9TZ-]+-(before-save|deleted)", version or ""):
        raise Problem("Pick a version to restore.")
    with LOCK:
        path, meta = pack_dir(pack_id, "medical")
        src = os.path.join(HISTORY, pack_id, "protocols", pid, version)
        if not os.path.isfile(os.path.join(src, "protocol.json")):
            raise Problem("That version doesn't exist any more.")
        pdir = os.path.join(path, "protocols", pid)
        snapshot(os.path.join(pack_id, "protocols", pid), pdir, "before-save")
        os.makedirs(pdir, exist_ok=True)
        for name in os.listdir(src):
            if os.path.isfile(os.path.join(src, name)):
                shutil.copy2(os.path.join(src, name), pdir)
        if pid not in meta["protocolOrder"]:
            meta["protocolOrder"].append(pid)
            write_json(os.path.join(path, "pack.json"), meta)
        report = rebuild(pack_id)
    return {"restored": version, "build": report}


def deleted_protocols(query):
    """The protocols of your medical packs that were deleted and are still kept in their history, newest first."""
    out = []
    for name, meta in packs_in_order():
        if meta.get("kind") != "medical" or meta.get("readOnly") or (query.get("pack") and name != query.get("pack")):
            continue
        root = os.path.join(HISTORY, name, "protocols")
        for pid in sorted(os.listdir(root)) if os.path.isdir(root) else []:
            if pid in meta.get("protocolOrder", []) or not re.fullmatch(r"[a-z0-9][a-z0-9-]*", pid):
                continue
            versions = sorted(os.listdir(os.path.join(root, pid)), reverse=True)
            if not versions or not versions[0].endswith("-deleted") \
                    or not os.path.isfile(os.path.join(root, pid, versions[0], "protocol.json")):
                continue
            title = {}
            for lang in bothy_packs.LANGS:
                md = os.path.join(root, pid, versions[0], f"protocol.{lang}.md")
                if os.path.exists(md):
                    title[lang] = bothy_packs._parse_markdown(open(md, encoding="utf-8").read().split("\n## ", 1)[0] + "\n")[0].get("title", "")
            out.append({"pack": name, "packTitle": meta.get("title"), "id": pid, "title": title, "version": versions[0]})
    out.sort(key=lambda p: p["version"], reverse=True)
    return {"protocols": out}


def copy_protocol(body):
    """Copy a protocol you can't change in place (from the community collection) into My protocols. Your own packs
    come first, so the copy is the one the Medical page shows."""
    src_pack, pid = slug(body.get("pack"), "pack"), slug(body.get("id"), "protocol")
    src = os.path.join(PACKS, src_pack, "protocols", pid)
    if not os.path.isfile(os.path.join(src, "protocol.json")):
        raise Problem("That protocol doesn't exist.")
    ensure_my_protocols()
    with LOCK:
        path, meta = pack_dir(MY_PROTOCOLS, "medical")
        if os.path.exists(os.path.join(path, "protocols", pid)):
            raise Problem("This protocol is already in My protocols.")
        shutil.copytree(src, os.path.join(path, "protocols", pid))
        structure_ = read_json(os.path.join(path, "protocols", pid, "protocol.json"))
        structure_["reviewState"] = {"state": "draft", "at": now()}  # your copy hasn't been reviewed by anyone yet
        write_json(os.path.join(path, "protocols", pid, "protocol.json"), structure_)
        meta["protocolOrder"].append(pid)
        write_json(os.path.join(path, "pack.json"), meta)
        report = rebuild(MY_PROTOCOLS)
    return {"pack": MY_PROTOCOLS, "id": pid, "build": report}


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


def is_pack_export(meta):
    # Older exports already carry the Knowledge editor client label.
    return meta.get("purpose") == "pack-export" or meta.get("client") == "Knowledge editor"


def inbox_add(path, name):
    """Put a file into the Files app's inbox, the way the Files app stores uploads."""
    import uuid
    digest = hashlib.sha256()
    with open(path, "rb") as src:
        for chunk in iter(lambda: src.read(1024 * 1024), b""):
            digest.update(chunk)
    # One pack file per name (BOTHY_PACK_FILES_TIDY_V1): the same file again is the one already there; an older file
    # of that name made here goes to the Files app's trash, where it can still be restored.
    for other in sorted(os.listdir(INBOX)) if os.path.isdir(INBOX) else []:
        old = read_json(os.path.join(INBOX, other, "metadata.json"), {})
        if old.get("name") != name or not is_pack_export(old):
            continue
        if old.get("sha256") == digest.hexdigest() and os.path.isfile(os.path.join(INBOX, other, "content")):
            return other
        try:
            os.makedirs(TRASH, exist_ok=True)
            old["trashed_utc"] = now()
            write_json(os.path.join(INBOX, other, "metadata.json"), old)
            os.replace(os.path.join(INBOX, other), os.path.join(TRASH, other))
        except OSError:
            pass  # kept in the inbox, then
    item_id = uuid.uuid4().hex
    temp, final = os.path.join(INBOX, f".{item_id}.partial"), os.path.join(INBOX, item_id)
    os.makedirs(temp, mode=0o700)
    shutil.copyfile(path, os.path.join(temp, "content"))
    meta = {"id": item_id, "name": name, "size": os.path.getsize(path), "sha256": digest.hexdigest(),
            "created_utc": now(), "client": "Knowledge editor", "purpose": "pack-export"}
    write_json(os.path.join(temp, "metadata.json"), meta)
    os.replace(temp, final)
    return item_id


def pack_file_sources(_):
    """Incoming pack files and local exports. Both retain their existing download links."""
    files, exports = [], []
    if os.path.isdir(INBOX):
        for item in os.listdir(INBOX):
            meta = read_json(os.path.join(INBOX, item, "metadata.json"), {})
            if str(meta.get("name", "")).lower().endswith(".zip") and os.path.isfile(os.path.join(INBOX, item, "content")):
                exported = is_pack_export(meta)
                row = {"source": "export" if exported else "files", "id": item, "name": meta["name"],
                       "size": meta.get("size"), "added": meta.get("created_utc")}
                if exported:
                    exports.append(dict(row, download=f"/api/transfer/inbox/{item}/download"))
                else:
                    files.append(row)
    for rows in (files, exports):
        rows.sort(key=lambda row: row.get("added") or "", reverse=True)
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
    return {"files": files, "exports": exports, "drives": out}


def peek_pack_file(path):
    """What a pack file says it is (the pack.json in it), without checking or unpacking the rest."""
    import zipfile
    try:
        with zipfile.ZipFile(path) as z:
            names = [n for n in z.namelist() if n.count("/") == 1 and n.endswith("/pack.json")]
            if len(names) != 1 or z.getinfo(names[0]).file_size > 512 * 1024:
                return None
            meta = json.loads(z.read(names[0]).decode("utf-8"))
    except (zipfile.BadZipFile, OSError, ValueError, UnicodeDecodeError, KeyError):
        return None
    if not isinstance(meta, dict) or meta.get("kind") not in ("knowledge", "medical"):
        return None
    return {"id": str(meta.get("id") or names[0].split("/")[0]), "kind": meta["kind"], "version": str(meta.get("version", "")),
            "title": meta.get("title"), "shareable": meta.get("private") is False}


def pack_files_status(_):
    """Everything the pack manager shows in one go: the packs installed, and the pack files in the Files inbox and
    on USB sticks, each compared with them: new, an update, the same version, an older one, or not a pack file."""
    have = bothy_pack_files.installed(PACKS)

    def status(entry, path):
        peek = peek_pack_file(path)
        if not peek:
            return dict(entry, state="unreadable")
        mine = have.get(peek["id"])
        if not mine:
            state = "new"
        else:
            a, b = bothy_pack_files.version_key(peek["version"]), bothy_pack_files.version_key(mine.get("version"))
            state = "update" if a > b else "same" if a == b else "older"
        return dict(entry, pack=peek, state=state, installedVersion=mine.get("version") if mine else None)

    sources = pack_file_sources(None)
    def checked(entry):
        try:
            return status(entry, pack_file_path(entry))
        except Problem:
            return dict(entry, state="unreadable")

    files = [checked(f) for f in sources["files"]]
    for d in sources["drives"]:
        d["files"] = [checked(f) for f in d["files"]]
    listing = list_packs(None)
    return {"files": files, "exports": sources["exports"], "drives": sources["drives"],
            "packs": listing["packs"], "build": listing["build"], "trash": list_trashed_packs()}


def pack_file_trash(body):
    """Move an incoming pack file or an export to the Files app's trash."""
    source = body.get("source")
    if source not in ("files", "export"):
        raise Problem("Only files in the Files app can be put away here.")
    item = str(body.get("id", ""))
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,95}", item) or not os.path.isdir(os.path.join(INBOX, item)):
        raise Problem("That file isn't there any more.")
    meta = read_json(os.path.join(INBOX, item, "metadata.json"), {})
    if is_pack_export(meta) != (source == "export"):
        raise Problem("That file is no longer in this list.")
    meta["trashed_utc"] = now()
    os.makedirs(TRASH, exist_ok=True)
    write_json(os.path.join(INBOX, item, "metadata.json"), meta)
    os.replace(os.path.join(INBOX, item), os.path.join(TRASH, item))
    return {"trashed": item}


def pack_file_path(body):
    if body.get("source") == "files":
        item = str(body.get("id", ""))
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,95}", item):
            raise Problem("Pick a file.")
        meta = read_json(os.path.join(INBOX, item, "metadata.json"), {})
        if is_pack_export(meta):
            raise Problem("This file is an export. To import it, download it and upload it to the Inbox.")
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
    with LOCK:
        path = pack_file_path(body)
        try:
            result = bothy_pack_files.install(path, PACKS, STAGING, mode=mode, new_id=body.get("newId"), keep_root=KEPT)
        except bothy_packs.PackError as exc:
            raise Problem(f"The pack wasn't imported: {exc}")
        report = rebuild(result["id"])
        inbox = None
        if body.get("archiveInbox") is True and body.get("source") == "files":
            try:
                pack_file_trash({"source": "files", "id": body.get("id")})
                inbox = "trashed"
            except (OSError, Problem):
                # The installed pack is already committed. Report cleanup separately.
                inbox = "left" if os.path.isfile(path) else "removed"
    return {"installed": result["id"], "summary": result["summary"], "keptOld": bool(result["replaced"]),
            "build": report, "inbox": inbox}


TRASH_PACKS = os.path.join(KNOWLEDGE_DIR, ".trash-packs")
REMOVED_PACK = re.compile(r"([a-z0-9][a-z0-9-]{0,79})-(\d{4}-\d{2}-\d{2}T\d{6}-\d{6})-removed")


def trashed_pack(root, name):
    match = REMOVED_PACK.fullmatch(name)
    if not match:
        return None
    path = os.path.join(root, name)
    if not os.path.isdir(path) or os.path.islink(path):
        return None
    meta = read_json(os.path.join(path, "pack.json"), {})
    if not isinstance(meta, dict) or meta.get("id") != match[1] or meta.get("kind") not in ("medical", "knowledge"):
        return None
    return {"trashId": name, "id": match[1], "title": meta.get("title"), "kind": meta["kind"],
            "version": meta.get("version"), "removed": match[2]}


def list_trashed_packs():
    entries = {}
    for root in (KEPT, TRASH_PACKS):
        if os.path.isdir(root):
            for name in os.listdir(root):
                entry = trashed_pack(root, name)
                if entry:
                    entries[name] = entry
    return sorted(entries.values(), key=lambda entry: entry["removed"], reverse=True)


def change_trashed_pack(body, permanent=False):
    name = str(body.get("trashId", ""))
    with LOCK:
        for root in (TRASH_PACKS, KEPT):
            entry = trashed_pack(root, name)
            if entry:
                break
        else:
            raise Problem("That pack is no longer in Trash.")
        source = os.path.join(root, name)
        if permanent:
            if body.get("confirmed") is not True:
                raise Problem("Confirm permanent deletion first.")
            shutil.rmtree(source)
            return {"deleted": name}
        destination = os.path.join(PACKS, entry["id"])
        if os.path.lexists(destination):
            raise Problem("A pack with that ID is already installed. Move it to Trash before restoring this one.")
        os.rename(source, destination)
        try:
            rebuild(entry["id"])
        except Exception:
            os.rename(destination, source)
            rebuild()
            raise
        return {"restored": entry["id"]}



def remove_pack(body):
    pack_id = slug(body.get("pack"), "pack")
    path = os.path.join(PACKS, pack_id)
    with LOCK:
        if not os.path.isfile(os.path.join(path, "pack.json")):
            raise Problem(f"There's no pack called {pack_id}.")
        os.makedirs(TRASH_PACKS, exist_ok=True)
        target = os.path.join(TRASH_PACKS, f"{pack_id}-{stamp('removed')}")
        os.rename(path, target)
        try:
            report = rebuild()
        except Exception:
            os.rename(target, path)
            rebuild()
            raise
    return {"removed": pack_id, "build": report}


def drafts_in(path, categories=None, guides=None):
    """How many guides in a pack (or the given shelves / "shelf/guide"s) their author still marks as drafts."""
    count = 0
    for root, _, files in os.walk(path):
        if "guide.json" not in files:
            continue
        rel = os.path.relpath(root, path).replace(os.sep, "/")
        if rel.count("/") != 1 or (categories and rel.split("/")[0] not in categories) or (guides and rel not in guides):
            continue
        count += (read_json(os.path.join(root, "guide.json"), {}).get("review") or {}).get("state") == "draft"
    return count


def next_shared_release(pack_id, scope, selection, title):
    """One identity per local source, selection and share name, with ordered releases."""
    import unicodedata
    import uuid

    key = json.dumps([pack_id, scope, selection, unicodedata.normalize("NFKC", title).casefold()], ensure_ascii=False)
    registry = os.path.join(KNOWLEDGE_DIR, "shared-releases.json")
    with LOCK:
        releases = read_json(registry, {})
        release = releases.get(key)
        if release is None:
            prefix = unicodedata.normalize("NFKD", title).encode("ascii", "ignore").decode().lower()
            prefix = re.sub(r"[^a-z0-9]+", "-", prefix).strip("-")[:40].rstrip("-") or "pack"
            release = {"id": f"{prefix}-{uuid.uuid4().hex}", "revision": 0}
        release["revision"] += 1
        releases[key] = release
        write_json(registry, releases)
    return release["id"], f"1.0.{release['revision']}"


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
    shareable = body.get("mode") == "shareable"
    title = tidy(str(body.get("title") or ""))[:120] or None
    author = tidy(str(body.get("author") or ""))[:120]
    new_id = body.get("id") or None
    if not shareable and new_id:
        slug(new_id, "pack")
    to_files, to_drive = bool(body.get("toFiles", True)), body.get("drive")
    if not to_files and not to_drive:
        raise Problem("Choose where to save the pack file.")
    target_drive = drive(to_drive, writable=True) if to_drive else None
    work = os.path.join(KNOWLEDGE_DIR, ".exports")
    version = None
    if shareable:
        if not title:
            raise Problem("Give the shared pack a name.")
        new_id, version = next_shared_release(pack_id, scope, categories or guides or [], title)
    try:
        report = bothy_pack_files.export(path, work, categories=categories, guides=guides,
                                         shareable=shareable, new_id=new_id, title=title,
                                         text_licence=body.get("licence") or None,
                                         authors=[author] if author else None, shared_version=version)
    except bothy_packs.PackError as exc:
        raise Problem(f"The pack wasn't exported: {exc}")
    out = {"name": report["name"], "size": report["size"], "summary": report["summary"], "shareable": report["shareable"],
           "leftOut": len(report["leftOut"]), "leftOutFiles": report["leftOut"][:40],
           "drafts": drafts_in(path, categories, guides)}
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


# BOTHY_KNOWLEDGE_COMMUNITY_UPDATES_V1: the community collection on this Bothy. The last answer from the collection
# is kept (community-status.json), so the Knowledge page can show "3 updates" without going online each time.
# Opening Knowledge asks again in the background when that answer is more than a day old.
COMMUNITY_STATUS = os.path.join(BUILD_OUT, "community-status.json")
CHECK_EVERY = 24 * 3600
CHECKING = threading.Lock()


def fetch_community():
    """Ask the collection now; remember the answer. A failed attempt keeps the packs from the last good one."""
    try:
        catalogue = bothy_pack_files.read_catalogue(CATALOGUE, timeout=15, key=CATALOGUE_KEY)
        state = {"reachable": True, "checked": now(), "name": catalogue["name"], "updated": catalogue["updated"],
                 "entries": catalogue["packs"], "withdrawn": catalogue.get("withdrawn") or []}
    except (OSError, ValueError, bothy_packs.PackError) as exc:
        state = dict(read_json(COMMUNITY_STATUS, {}), reachable=False, checked=now(),
                     error=str(getattr(exc, "reason", exc)))
    try:
        write_json(COMMUNITY_STATUS, state)
    except OSError:
        pass
    return state


def community_view(state, checking=False):
    """What the page shows: every pack with its state here (new, update, installed, taken, and withdrawn for an
    installed pack the collection took back) and the update count. States are worked out against the packs
    installed now, so an install since the last check counts."""
    packs = bothy_pack_files.catalogue_status({"packs": state.get("entries") or [], "withdrawn": state.get("withdrawn") or [],
                                               "url": CATALOGUE}, PACKS)
    return {"reachable": bool(state.get("reachable")), "checked": state.get("checked"), "checking": checking,
            "error": state.get("error", ""), "url": CATALOGUE, "shareUrl": SHARE_URL, "name": state.get("name", ""),
            "updated": state.get("updated"), "packs": packs,
            "updates": sum(1 for e in packs if e["state"] in ("update", "withdrawn"))}


def checked_long_ago(state):
    try:
        then = datetime.datetime.strptime(state["checked"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=datetime.timezone.utc)
    except (KeyError, TypeError, ValueError):
        return True
    return (datetime.datetime.now(datetime.timezone.utc) - then).total_seconds() > CHECK_EVERY


def community_status(_):
    """The remembered answer, at once; a check in the background when it is more than a day old."""
    state = read_json(COMMUNITY_STATUS, {})
    checking = False
    if checked_long_ago(state) and CHECKING.acquire(blocking=False):
        def check():
            try:
                fetch_community()
            finally:
                CHECKING.release()
        threading.Thread(target=check, daemon=True).start()
        checking = True
    return community_view(state, checking or CHECKING.locked())


def community(_):
    """The community collection's packs, asked now (Check now in the Community library)."""
    with CHECKING:
        state = fetch_community()
    return community_view(state)


def community_update(_):
    """Install every newer version the collection offers, and remove the packs it withdrew (Update all). One
    rebuild at the end. Withdrawn packs move aside with the replaced ones (KEPT), they aren't deleted."""
    with CHECKING:
        state = fetch_community()
    if not state.get("reachable"):
        raise Problem(f"Can't reach the community collection: {state.get('error') or 'no connection'}")
    wanted = [e for e in community_view(state)["packs"] if e["state"] in ("update", "withdrawn")]
    done, failed, removed = [], [], []
    with LOCK:
        for entry in wanted:
            try:
                if entry["state"] == "withdrawn":
                    bothy_pack_files.withdraw_entry(entry, PACKS, KEPT)
                    removed.append(entry["id"])
                else:
                    bothy_pack_files.install_entry(CATALOGUE, entry, PACKS, STAGING, keep_root=KEPT)
                done.append(entry["id"])
            except (OSError, ValueError, bothy_packs.PackError) as exc:
                failed.append({"id": entry["id"], "error": str(getattr(exc, "reason", exc))})
        report = rebuild() if done else None
    return {"updated": [i for i in done if i not in removed], "removed": removed, "failed": failed, "build": report,
            "status": community_view(state)}


def community_install(body):
    pack_id = slug(body.get("id"), "pack")
    try:
        catalogue = bothy_pack_files.read_catalogue(CATALOGUE, timeout=15, key=CATALOGUE_KEY)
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


# Media service ------------------------------------------------------------------------------------------------

MEDIA_RESTART = os.path.join(BUILD_OUT, "restart-media")  # watched by bothy-knowledge-media-restart.path (root)
MEDIA_STATUS = os.environ.get("KNOWLEDGE_MEDIA_STATUS", "http://127.0.0.1:8099/api/status")


def media_running():
    try:
        with urllib.request.urlopen(MEDIA_STATUS, timeout=2) as response:
            return response.status == 200
    except (OSError, ValueError):
        return False


def restart_media(body):
    """Ask systemd to restart the Knowledge media service, then wait until it answers again (up to 20 s)."""
    with open(MEDIA_RESTART, "w", encoding="utf-8") as fh:
        fh.write(now() + "\n")
    time.sleep(1.5)  # let the restart begin before asking whether it's back
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        if media_running():
            return {"running": True}
        time.sleep(0.5)
    return {"running": False}


# The YouTube download helper (yt-dlp, Deno) is an optional add-on. The Media tab can install it: the request file
# starts bothy-knowledge-downloader-install.path (root), which writes the state ("running", "done", "failed") and log.
DOWNLOADER_REQUEST = os.path.join(BUILD_OUT, "install-downloader")
DOWNLOADER_OUT = "/var/lib/bothy-knowledge-downloader"
DOWNLOADER_STATE = os.path.join(DOWNLOADER_OUT, "downloader-install.state")
DOWNLOADER_LOG = os.path.join(DOWNLOADER_OUT, "downloader-install.log")


def downloader_install_status(query=None):
    try:
        requested = os.stat(DOWNLOADER_REQUEST).st_mtime_ns
    except OSError:
        requested = 0
    try:
        with open(DOWNLOADER_STATE, encoding="utf-8") as status:
            state = status.read().strip()
            updated = os.fstat(status.fileno()).st_mtime_ns
    except OSError:
        state, updated = "", 0
    if not state or requested > updated:
        recent = requested and time.time_ns() - requested < 120 * 10**9
        return {"state": "starting" if recent else "idle", "log": ""}
    try:
        lines = [line.strip() for line in open(DOWNLOADER_LOG, encoding="utf-8", errors="replace") if line.strip()]
    except OSError:
        lines = []
    return {"state": state, "log": lines[-1][:160] if lines else ""}


def install_downloader(body):
    if downloader_install_status()["state"] in ("starting", "running"):
        return downloader_install_status()
    with open(DOWNLOADER_REQUEST, "w", encoding="utf-8") as fh:
        fh.write(now() + "\n")
    return {"state": "starting", "log": ""}


# HTTP --------------------------------------------------------------------------------------------------------

# BOTHY_COMMUNITY_SITE_V1: sending guides to the community site (its address: BOTHY_COMMUNITY_SITE) from this Bothy.
# Linking works like signing in on a TV: Bothy asks the site for a code and shows it; the person signs in on the
# site with a phone or laptop and enters the code; Bothy then gets its own key for that account (kept here, readable
# by this service only). Send puts a pack file made like Share makes it into the outbox; the outbox delivers it
# when the site can be reached, now or later, and remembers what the reviewers decided.
SITE = bothy_conf.get("BOTHY_COMMUNITY_SITE", "https://contribute.bothy.cloud").rstrip("/")
LINK_FILE = os.path.join(BUILD_OUT, "community-link.json")
OUTBOX = os.path.join(BUILD_OUT, "community-outbox")
SITE_LICENCES = ("CC BY-SA 4.0", "CC BY 4.0", "CC0")
LINKING = {}                     # the code being entered; the device code never leaves this service
LINKING_LOCK = threading.Lock()
SENDING = threading.Lock()
RETRY_EVERY = 10 * 60
FINAL_STATES = ("accepted", "withdrawn")


class SiteError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def site_call(method, path, *, json_body=None, token=None, upload=None, timeout=30):
    """A call to the community site: its JSON answer. SiteError for an answer that isn't OK (with the site's
    message), OSError when the site can't be reached."""
    headers = {"Accept": "application/json", "User-Agent": "Bothy (knowledge editor)"}
    data = None
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if json_body is not None:
        data = json.dumps(json_body).encode()
        headers["Content-Type"] = "application/json"
    if upload is not None:
        fields, (name, filename, content) = upload
        boundary = "bothy" + hashlib.sha256(os.urandom(16)).hexdigest()[:24]
        parts = []
        for key, value in fields.items():
            parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'.encode())
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"; filename="{filename}"\r\n'
                     f'Content-Type: application/zip\r\n\r\n'.encode() + content + b"\r\n")
        parts.append(f"--{boundary}--\r\n".encode())
        data = b"".join(parts)
        headers["Content-Type"] = f"multipart/form-data; boundary={boundary}"
    request = urllib.request.Request(SITE + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read(1 << 20) or b"{}")
    except urllib.error.HTTPError as exc:
        try:
            message = json.loads(exc.read(1 << 16) or b"{}").get("error")
        except (ValueError, AttributeError):
            message = None
        raise SiteError(exc.code, message or f"the community site answered {exc.code}")


def site_link():
    """This Bothy's link to an account on the site, if it has one (for this site)."""
    link = read_json(LINK_FILE, {})
    return link if link.get("site") == SITE and link.get("token") else {}


def save_link(value):
    os.makedirs(BUILD_OUT, exist_ok=True)
    fd = os.open(LINK_FILE + ".tmp", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(value, fh)
    os.replace(LINK_FILE + ".tmp", LINK_FILE)


def link_view():
    link = site_link()
    with LINKING_LOCK:
        pending = dict(LINKING) if LINKING and LINKING["expires"] > time.time() else None
    return {"site": SITE, "linked": bool(link) and not link.get("refused"), "refused": bool(link.get("refused")),
            "username": link.get("username", ""), "linkedAt": link.get("linkedAt"),
            "pending": {"code": pending["code"], "url": pending["url"], "address": pending["address"],
                        "expires": int(pending["expires"] - time.time())} if pending else None,
            "outbox": outbox_summary()}


def community_link(_):
    return link_view()


def device_name():
    import socket
    return f"Bothy {socket.gethostname()}"[:60]


def community_link_start(_):
    """A new code to enter on the site."""
    try:
        answer = site_call("POST", "/api/device/start", json_body={"name": device_name()}, timeout=15)
    except SiteError as exc:
        raise Problem(f"The community site didn't give a code: {exc}")
    except OSError as exc:
        raise Problem(f"Can't reach the community site ({SITE}): {getattr(exc, 'reason', exc)}")
    address = SITE.split("://", 1)[-1] + "/link"
    with LINKING_LOCK:
        LINKING.clear()
        LINKING.update(device_code=answer["device_code"], code=answer["user_code"], url=answer["verification_uri_complete"],
                       address=address, expires=time.time() + int(answer.get("expires_in", 600)),
                       interval=max(2, int(answer.get("interval", 5))), asked=0.0, round=uuid.uuid4().hex)
        round_id = LINKING["round"]
    # Bothy itself waits for the code to be entered, so linking finishes even when the page that shows the code
    # is closed (for example, to enter the code in this Bothy's own browser).
    threading.Thread(target=link_watch, args=(round_id,), name="community-link", daemon=True).start()
    return link_view()


def ask_for_key():
    """Asks the site once whether the code was entered: "linked", "expired", "pending" or "" (asked moments ago)."""
    with LINKING_LOCK:
        pending = dict(LINKING) if LINKING else None
        if not pending:
            return ""
        if pending["expires"] < time.time():
            LINKING.clear()
            return "expired"
        if time.time() - pending["asked"] < pending["interval"] - 0.5:
            return ""
        LINKING["asked"] = time.time()
    try:
        answer = site_call("POST", "/api/device/token", json_body={"device_code": pending["device_code"]}, timeout=15)
    except (OSError, SiteError):
        return "pending"  # no connection for a moment: ask again next time
    if answer.get("status") == "linked":
        with LINKING_LOCK:
            if LINKING.get("round") != pending["round"]:
                return ""  # cancelled, or a new code, while asking
            LINKING.clear()
        save_link({"site": SITE, "token": answer["token"], "username": answer.get("username", ""), "linkedAt": now()})
        deliver_soon()
        return "linked"
    if answer.get("status") == "expired":
        with LINKING_LOCK:
            if LINKING.get("round") == pending["round"]:
                LINKING.clear()
        return "expired"
    return "pending"


def link_watch(round_id):
    """Asks every few seconds until the code is used, expires, or is cancelled (or replaced by a new one)."""
    while True:
        with LINKING_LOCK:
            if LINKING.get("round") != round_id:
                return
            interval = LINKING["interval"]
        time.sleep(interval)
        if ask_for_key() in ("linked", "expired"):
            return


def community_link_poll(_):
    """What the page shows while the code is up: whether the code was entered (asked now, unless just asked)."""
    outcome = ask_for_key()
    return {**link_view(), **({"justLinked": True} if outcome == "linked" else {}),
            **({"expired": True} if outcome == "expired" else {})}


def community_unlink(_):
    """Forget the link here, and on the site when it can be reached."""
    link = site_link()
    with LINKING_LOCK:
        LINKING.clear()
    if link:
        try:
            site_call("POST", "/api/device/unlink", json_body={}, token=link["token"], timeout=10)
        except (OSError, SiteError):
            pass  # removed here anyway; it can also be removed under My account on the site
    try:
        os.remove(LINK_FILE)
    except FileNotFoundError:
        pass
    # What was still waiting doesn't go to whichever account is linked next on its own: it needs Send again.
    for item in outbox_items():
        if item["state"] in ("queued", "sending"):
            item.update(state="failed", error="Not sent: this Bothy was unlinked. Link it, then send again.")
            save_item(item)
    return link_view()


# The outbox: one folder per sent guide (or shelf), with item.json and the pack file until it is delivered.
def outbox_items():
    items = []
    if os.path.isdir(OUTBOX):
        for name in os.listdir(OUTBOX):
            item = read_json(os.path.join(OUTBOX, name, "item.json"), {})
            if item.get("id") == name:
                items.append(item)
    return sorted(items, key=lambda i: i.get("created", ""), reverse=True)


def save_item(item):
    write_json(os.path.join(OUTBOX, item["id"], "item.json"), item)


def outbox_summary():
    items = outbox_items()
    return {"waiting": sum(1 for i in items if i["state"] in ("queued", "sending")),
            "changes": sum(1 for i in items for r in (i.get("reviews") or {}).values() if r.get("state") == "changes")}


def community_send(body):
    """Put guides into the outbox for the site (made like Share makes them), and deliver them now if possible."""
    import uuid

    if body.get("rights") is not True:
        raise Problem("Confirm that you wrote these guides or may share them under this licence.")
    link = site_link()
    if not link or link.get("refused"):
        raise Problem("Link this Bothy to your community account first.")
    pack_id = slug(body.get("pack"), "pack")
    path = os.path.join(PACKS, pack_id)
    if not os.path.isfile(os.path.join(path, "pack.json")):
        raise Problem(f"There's no pack called {pack_id}.")
    meta = read_json(os.path.join(path, "pack.json"), {})
    if meta.get("readOnly") or meta.get("origin") or meta.get("kind") != "knowledge":
        raise Problem("Only guides you wrote can be sent from here.")
    scope = body.get("scope", "pack")
    categories = guides = None
    if scope == "category":
        categories = [slug(body.get("category"), "category")]
    elif scope == "guide":
        guides = [f"{slug(body.get('category'), 'category')}/{slug(body.get('guide'), 'guide')}"]
    elif scope != "pack":
        raise Problem("Choose what to send.")
    licence = body.get("licence") or None
    if licence and licence not in SITE_LICENCES:
        raise Problem("Choose CC BY-SA 4.0, CC BY 4.0 or CC0 for the texts.")
    title = tidy(str(body.get("title") or ""))[:120] or "Bothy guides"
    author = tidy(str(body.get("author") or ""))[:120]
    work = os.path.join(KNOWLEDGE_DIR, ".exports")
    try:
        report = bothy_pack_files.export(path, work, categories=categories, guides=guides, shareable=True,
                                         new_id="community-send", title=title, text_licence=licence,
                                         authors=[author] if author else None, shared_version="1.0.0")
    except bothy_packs.PackError as exc:
        raise Problem(f"These guides can't be sent: {exc}")
    item_id = uuid.uuid4().hex
    folder = os.path.join(OUTBOX, item_id)
    os.makedirs(folder, exist_ok=True)
    shutil.move(report["file"], os.path.join(folder, "pack.bothy-pack.zip"))
    item = {"id": item_id, "title": title, "scope": scope, "created": now(), "state": "queued", "attempts": 0,
            "guides": report["summary"].get("guides", 0),
            "leftOut": len(report["leftOut"]), "drafts": drafts_in(path, categories, guides)}
    save_item(item)
    deliver(wait=8)
    return {"item": next((i for i in outbox_items() if i["id"] == item_id), item), "link": link_view()}


def deliver(wait=0):
    """Send what's waiting in the outbox. With `wait`, wait up to that long for a send already under way."""
    acquired = SENDING.acquire(timeout=wait) if wait else SENDING.acquire(blocking=False)
    if not acquired:
        return
    try:
        for item in outbox_items():
            if item["state"] == "sending":  # left over from a send that was cut off (a restart): send it again
                item["state"] = "queued"
                save_item(item)
        for item in sorted(outbox_items(), key=lambda i: i.get("created", "")):
            if item["state"] != "queued":
                continue
            link = site_link()
            if not link or link.get("refused"):
                return
            pack = os.path.join(OUTBOX, item["id"], "pack.bothy-pack.zip")
            try:
                with open(pack, "rb") as fh:
                    content = fh.read()
            except OSError:
                item.update(state="failed", error="The pack file is missing.")
                save_item(item)
                continue
            item.update(state="sending", attempts=item.get("attempts", 0) + 1, tried=now())
            save_item(item)
            try:
                answer = site_call("POST", "/api/device/send", token=link["token"], timeout=120,
                                   upload=({"rights_confirmed": "true"}, ("file", "guides.bothy-pack.zip", content)))
            except OSError as exc:
                item.update(state="queued", error=f"Couldn't reach the community site: {getattr(exc, 'reason', exc)}")
                save_item(item)
                return  # offline: the rest waits too
            except SiteError as exc:
                if exc.status == 401:
                    save_link({**link, "refused": True})
                    item.update(state="queued", error=str(exc))
                    save_item(item)
                    return
                if exc.status in (429, 500, 502, 503, 504):
                    item.update(state="queued", error=str(exc))
                    save_item(item)
                    return
                item.update(state="failed", error=str(exc))
                save_item(item)
                continue
            item.update(state="sent", sent=now(), error=None, submissions=answer.get("submissions") or [],
                        siteDrafts=len(answer.get("drafts") or []), problem=answer.get("problem"),
                        picturesLeftOut=int(answer.get("picturesLeftOut") or 0),
                        reviews={sid: {"state": "review"} for sid in answer.get("submissions") or []})
            save_item(item)
            try:
                os.remove(pack)
            except OSError:
                pass
    finally:
        SENDING.release()


def deliver_soon():
    threading.Thread(target=deliver, daemon=True).start()


REVIEWS_ASKED = {"at": 0.0}


def refresh_reviews():
    """Ask the site what became of sent guides that are still in review (at most every 10 minutes)."""
    link = site_link()
    if not link or link.get("refused") or time.time() - REVIEWS_ASKED["at"] < RETRY_EVERY:
        return
    REVIEWS_ASKED["at"] = time.time()
    items = [i for i in outbox_items() if i["state"] == "sent"
             and any(r.get("state") not in FINAL_STATES for r in (i.get("reviews") or {}).values())]
    ids = [sid for i in items for sid in i.get("reviews", {})][:50]
    if not ids:
        return
    try:
        answer = site_call("GET", "/api/device/submissions?ids=" + ",".join(ids), token=link["token"], timeout=15)
    except SiteError as exc:
        if exc.status == 401:
            save_link({**link, "refused": True})
        return
    except OSError:
        return
    found = answer.get("submissions") or {}
    for item in items:
        changed = False
        for sid in item.get("reviews", {}):
            if sid in found and found[sid] != item["reviews"][sid]:
                item["reviews"][sid] = {k: found[sid].get(k) for k in ("state", "note", "decided")}
                changed = True
        if changed:
            save_item(item)


def community_outbox(_):
    """What was sent from here and what became of it; waiting items are sent and reviews looked up in the background."""
    if any(i["state"] == "queued" for i in outbox_items()):
        deliver_soon()
    threading.Thread(target=refresh_reviews, daemon=True).start()
    return {"items": outbox_items()[:50], "link": link_view()}


def community_outbox_retry(body):
    item = read_json(os.path.join(OUTBOX, slug(body.get("id"), "outbox item"), "item.json"), {})
    if not item or item["state"] not in ("failed", "queued"):
        raise Problem("There's nothing to send again.")
    if not os.path.isfile(os.path.join(OUTBOX, item["id"], "pack.bothy-pack.zip")):
        raise Problem("The pack file is gone; send the guides again.")
    item.update(state="queued", error=None)
    save_item(item)
    deliver(wait=8)
    return community_outbox(None)


def community_outbox_remove(body):
    folder = os.path.join(OUTBOX, slug(body.get("id"), "outbox item"))
    if os.path.isdir(folder):
        shutil.rmtree(folder)
    return community_outbox(None)


def outbox_loop():
    """Waiting guides go out on their own once the site can be reached again."""
    time.sleep(30)
    while True:
        try:
            if any(i["state"] in ("queued", "sending") for i in outbox_items()):
                deliver()
        except Exception as exc:  # noqa: BLE001 - never stop the loop
            print(f"outbox: {exc}", flush=True)
        time.sleep(RETRY_EVERY)


GET_ROUTES = {"/packs": list_packs, "/pack": pack_contents, "/guide": get_guide, "/history": history, "/deleted": deleted_guides,
              "/protocol/history": protocol_history, "/packfiles": pack_files_status, "/protocol/deleted": deleted_protocols,
              "/protocol": get_protocol, "/locate": locate, "/files": pack_file_sources, "/community": community, "/community/status": community_status, "/community/link": community_link, "/community/outbox": community_outbox, "/addresses": lan_addresses,
              "/shelves": shelves, "/page": get_page, "/lexicon": get_lexicon, "/sources": get_sources,
              "/structure": lambda q: {"structure": structure()}, "/media/downloader": downloader_install_status}
POST_ROUTES = {"/packs/create": create_pack, "/guide/save": save_guide, "/guide/delete": delete_guide,
               "/guide/move": move_guide, "/history/restore": restore, "/image/upload": upload_image,
               "/medical/attachment": upload_medical_attachment, "/medical/attachment/delete": delete_medical_attachment, "/protocol/save": save_protocol, "/protocol/delete": delete_protocol,
               "/protocol/create": create_protocol, "/protocol/restore": protocol_restore, "/protocol/copy": copy_protocol, "/packfiles/trash": pack_file_trash, "/packs/remove": remove_pack,
               "/packs/restore": change_trashed_pack, "/packs/delete": lambda body: change_trashed_pack(body, permanent=True),
               "/export": export_pack, "/import/inspect": import_inspect, "/import/install": import_install,
               "/community/install": community_install, "/community/update": community_update,
               "/community/link/start": community_link_start, "/community/link/poll": community_link_poll,
               "/community/unlink": community_unlink, "/community/send": community_send,
               "/community/outbox/retry": community_outbox_retry, "/community/outbox/remove": community_outbox_remove, "/packs/copy": copy_pack,
               "/guide/create": create_guide, "/guide/copy": copy_guide,
               "/shelf/create": create_shelf, "/shelf/update": update_shelf, "/shelf/delete": delete_shelf,
               "/section/create": create_section, "/section/update": update_section, "/section/delete": delete_section,
               "/page/create": create_page, "/page/save": save_page, "/page/delete": delete_page,
               "/page/image": page_image, "/lexicon/save": save_lexicon, "/source/add": add_source,
               "/source/remove": remove_source_ref, "/media/restart": restart_media,
               "/media/downloader/install": install_downloader}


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
    threading.Thread(target=outbox_loop, name="community-outbox", daemon=True).start()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    server.daemon_threads = True
    print(f"Knowledge editor on 127.0.0.1:{PORT}, packs in {PACKS}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
