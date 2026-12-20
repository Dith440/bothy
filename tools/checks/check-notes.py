#!/usr/bin/env python3
"""Notes and waypoints on the Bothy (services/notes/bothy_notes.py): nothing that somebody wrote may get lost.

Two pages change the same note, answers get lost, the file is damaged, the trash is emptied, the limits are reached.
Also that only the Settings gateway gets in, and that it's installed and in backups.

    python3 tools/checks/check-notes.py
"""
import importlib.util
import json
import os
import re
import sqlite3
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from importlib.machinery import SourceFileLoader
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
FOLDER = tempfile.mkdtemp(prefix="bothy-notes-")
os.environ.update(STATE_DIRECTORY=FOLDER, BOTHY_GATEWAY_TOKEN="check-token", BOTHY_NOTES_PORT="0")


def load(name, path):
    module = importlib.util.module_from_spec(importlib.util.spec_from_loader(name, SourceFileLoader(name, str(REPO / path))))
    sys.modules[name] = module
    module.__spec__.loader.exec_module(module)
    return module


notes = load("bothy_notes", "services/notes/bothy_notes.py")
count = 0


def note(title, body="", **more):
    return {"title": title, "body": body, "tags": "", "location": "", "pinned": False, "created": "2026-12-01T10:00:00.000Z",
            "updated": "2026-12-01T10:00:00.000Z", **more}


class Page:
    """One open page in a browser, as shared-items-v1.js does it."""

    def __init__(self, store, writer, kind="note"):
        self.store, self.writer, self.kind, self.epoch, self.cursor, self.items = store, writer, kind, "", 0, {}

    def change(self, ident, state, record=None, base=None, n=None, at=0):
        global count
        count += 1
        base = self.items.get(ident, {}).get("rev", 0) if base is None else base
        return {"n": n or f"{self.writer}-{count}", "id": ident, "state": state, "record": record, "base": base, "at": at}

    def sync(self, *changes, hear=True):
        answer = self.store.sync(self.kind, self.epoch, self.cursor, self.writer, "other version", list(changes))
        if hear:
            while True:
                if answer["full"]:
                    self.items = {}
                for item in answer["items"]:
                    self.items[item["id"]] = item
                    if item["state"] == "gone":
                        del self.items[item["id"]]
                self.epoch, self.cursor = answer["epoch"], answer["cursor"]
                if not answer["more"]:
                    break
                answer = {**self.store.sync(self.kind, self.epoch, self.cursor, self.writer, "", []), "results": answer["results"]}
        return answer["results"]

    def titles(self, state="live"):
        return sorted(item["record"]["title"] for item in self.items.values() if item["state"] == state)


def fresh(name):
    folder = os.path.join(FOLDER, name)
    os.makedirs(folder, exist_ok=True)
    return notes.Store(folder)


# ---- one set for every device ------------------------------------------------------------------------------------------
store = fresh("basics")
phone, deck = Page(store, "phone"), Page(store, "deck")
phone.sync(phone.change("a", "live", note("Water", "at the bridge 💧")))
deck.sync()
assert deck.items["a"]["record"]["body"] == "at the bridge 💧"
deck.sync(deck.change("a", "live", note("Water", "dry now")))
phone.sync()
assert phone.items["a"]["record"]["body"] == "dry now" and len(phone.items) == 1
deck.sync(deck.change("a", "trash", note("Water", "dry now")))
phone.sync()
assert phone.titles() == [] and phone.titles("trash") == ["Water"]
phone.sync(phone.change("a", "live", note("Water", "dry now")))
deck.sync()
assert deck.titles() == ["Water"]
print("PASS what one device writes, changes, deletes and restores is the same on the other")

# ---- two at the same time ----------------------------------------------------------------------------------------------
phone.sync(); deck.sync()
deck.sync(deck.change("a", "live", note("Water", "from the deck")))
result = phone.sync(phone.change("a", "live", note("Water", "from the phone")))[0]  # still knows the old version
assert result["item"]["record"]["body"] == "from the deck" and result["copy"]["record"]["body"] == "from the phone"
assert result["copy"]["record"]["title"] == "Water (other version)"
deck.sync()
assert sorted(item["record"]["body"] for item in deck.items.values()) == ["from the deck", "from the phone"]
base = phone.items["a"]["rev"]
deck.sync(deck.change("a", "trash", note("Water", "from the deck")))
phone.sync(phone.change("a", "live", note("Water", "still needed"), base=base))
assert phone.items["a"]["state"] == "live" and phone.items["a"]["record"]["body"] == "still needed"
base = deck.items["a"]["rev"]
phone.sync(phone.change("a", "live", note("Water", "changed again")))
deck.sync(deck.change("a", "trash", note("Water", "from the deck"), base=base))
assert deck.items["a"]["state"] == "live" and deck.items["a"]["record"]["body"] == "changed again"
deck.sync(deck.change("a", "gone", base=base))
assert deck.items["a"]["state"] == "live"
base = phone.items["a"]["rev"]
deck.sync(deck.change("a", "live", note("Water", "changed again", pinned=True)))
results = phone.sync(phone.change("a", "live", note("Water", "changed again", tags=""), base=base))
assert results[0]["copy"] is None, "only pinning it is no second version"
print("PASS both texts are kept, a change wins over deleting, and pinning makes no second note")

# ---- answers that get lost ---------------------------------------------------------------------------------------------
store = fresh("lost")
phone, deck = Page(store, "phone"), Page(store, "deck")
first = phone.change("b", "live", note("Camp", "one"), n="phone-first")
phone.sync(first, hear=False)
phone.sync(first)
assert phone.titles() == ["Camp"]
base = phone.items["b"]["rev"]
phone.sync(phone.change("b", "live", note("Camp", "two"), base=base), hear=False)
phone.sync(phone.change("b", "live", note("Camp", "two and three"), base=base), hear=False)
phone.sync(phone.change("b", "live", note("Camp", "two, three, four"), base=base))
assert [item["record"]["body"] for item in phone.items.values()] == ["two, three, four"]
leaving = phone.change("b", "live", note("Camp", "written while leaving"), n="phone-leaving")
phone.sync(leaving, hear=False)
deck.sync()
deck.sync(deck.change("b", "live", note("Camp", "and then the deck")))
later = Page(store, "phone-later")
later.sync(leaving)  # the page is opened again and still has it
assert [item["record"]["body"] for item in later.items.values()] == ["and then the deck"]
other_tab = Page(store, "phone-tab-2")
other_tab.sync(other_tab.change("b", "live", note("Camp", "old tab"), base=base))
assert len(other_tab.items) == 2, "another tab that didn't see the change doesn't overwrite it"
print("PASS a change that is sent twice counts once, also when somebody else wrote in between")

# ---- starting again, a restore, the trash and the limits ---------------------------------------------------------------
last = max(item["rev"] for item in other_tab.items.values())
again = notes.Store(store.folder)
deck.store = again
deck.sync()
assert len(deck.items) == 2 and deck.epoch == again.epoch
again._db.execute("DELETE FROM items WHERE id != 'b'")  # as an older backup would have it
time.sleep(0.1)  # the numbers are milliseconds; a real restore takes longer than this
newer = notes.Store(store.folder)
deck.store = newer
deck.sync()
assert list(deck.items) == ["b"]
deck.sync(deck.change("c", "live", note("New")))
assert deck.items["c"]["rev"] > last, "numbers from before a restore don't come back"

deck.sync(deck.change("c", "trash", note("New")))
assert abs(deck.items["c"]["at"] - time.time()) < 60
newer._db.execute("UPDATE items SET at = ? WHERE id = 'c'", (time.time() - 31 * 86400,))
newer._cleaned = 0.0
deck.sync()
assert list(deck.items) == ["b"]
row = newer._db.execute("SELECT state, record FROM items WHERE id = 'c'").fetchone()
assert row == ("gone", ""), row
secret = "the-secret-place-9317"
deck.sync(deck.change("d", "live", note("Hidden", secret)))
assert secret.encode() in Path(newer.path).read_bytes()
deck.sync(deck.change("d", "gone"))
assert secret.encode() not in Path(newer.path).read_bytes()
print("PASS a restart and a restore load everything again; 30 days later, or deleted for good, nothing is left in the file")

notes.MAX_LIVE, notes.MAX_TRASH = 5, 3
store = fresh("limits")
page = Page(store, "page")
results = page.sync(*[page.change(f"n{i}", "live", note(f"n{i}")) for i in range(7)])
assert [result.get("error") for result in results] == [None] * 5 + ["limit"] * 2
page.sync(page.change("n0", "trash", note("n0")))
assert page.sync(page.change("n5", "live", note("n5")))[0].get("error") is None
assert page.sync(page.change("n0", "live", note("n0")))[0]["error"] == "limit" and page.items["n0"]["state"] == "trash"
for i in range(1, 6):
    page.sync(page.change(f"n{i}", "trash", note(f"n{i}"), at=time.time() + i))
store._cleaned = 0.0
page.sync()
assert page.titles("trash") == ["n3", "n4", "n5"]
notes.MAX_LIVE, notes.MAX_TRASH = 2000, 500
bad = [None, {}, page.change("", "live", note("x")), page.change("x\n", "live", note("x")), page.change("x" * 121, "live", note("x")),
       page.change("x", "other", note("x")), page.change("x", "live", "text"), page.change("x", "live", note("x"), base=-1),
       {**page.change("x", "live", note("x")), "n": ""}]
assert all(result["error"] == "invalid" for result in page.sync(*bad))
places = Page(store, "page", "place")
assert all(result["error"] == "invalid" for result in places.sync(*[
    places.change("p", "live", {"name": "x", "lon": lon, "lat": lat})
    for lon, lat in ((181, 0), (0, -91), ("8", 47), (None, 1), (True, 1), (float("nan"), 1))]))
places.sync(places.change("7", "live", {"name": "N" * 300, "note": "half \ud83d", "lon": 8.5417, "lat": 47.3769, "secret": "x"}))
assert places.items["7"]["record"] == {"name": "N" * 100, "note": "half ?", "lon": 8.5417, "lat": 47.3769, "created": ""}
page.sync()
assert "7" not in page.items, "notes and waypoints don't mix"
big = Page(fresh("big"), "big")
for start in range(0, 120, 20):
    big.sync(*[big.change(f"g{i}", "live", note(f"g{i}", "ü" * 20000)) for i in range(start, start + 20)], hear=False)
answer = big.store.sync("note", "", 0, "big", "", [])
assert answer["more"] and len(json.dumps(answer, ensure_ascii=False).encode()) < 2 * 1024 * 1024, "the gateway passes on 2 MB"
big.sync()
assert len(big.items) == 120
print("PASS the limits, input that makes no sense, and a large set in several answers")

# ---- a damaged or unusable file ----------------------------------------------------------------------------------------
store = fresh("damaged")
page = Page(store, "page")
page.sync(*[page.change(f"n{i}", "live", note(f"n{i}", "x" * 3000)) for i in range(20)])
store._close()
data = bytearray(Path(store.path).read_bytes())
data[100:9000] = b"\xff" * 8900
Path(store.path).write_bytes(data)
page.store = notes.Store(store.folder)
page.sync()
aside = page.store.damaged()
assert not page.items and Path(store.folder, aside).read_bytes() == bytes(data), "put aside, not deleted"
assert page.store.sync("note", "", 0, "page", "", [])["damaged"] == aside
page.sync(page.change("after", "live", note("after")))
assert page.titles() == ["after"]
page.store._close()
real, page.store.path = page.store.path, os.path.join(FOLDER, "missing-folder", "notes.db")
try:
    page.sync(page.change("x", "live", note("x")))
    raise AssertionError("a note that can't be saved must say so")
except (OSError, sqlite3.Error):
    page.store.path = real
page.sync()
assert page.titles() == ["after"]
print("PASS a damaged file is put aside and named, and a failed save is never called saved")

# ---- only through the gateway ------------------------------------------------------------------------------------------
notes.STORE = fresh("http")
server = notes.Server(("127.0.0.1", 0), notes.Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()


def call(body, token="check-token", path="/api/sync"):
    request = urllib.request.Request(f"http://127.0.0.1:{server.server_address[1]}{path}", data=json.dumps(body).encode(),
                                     headers={"X-Bothy-Gateway": token} if token else {}, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as exc:
        return exc.code, json.load(exc)


ask = {"kind": "note", "since": 0, "writer": "check"}
assert call(ask, token="")[0] == 403 and call(ask, token="wrong")[0] == 403 and call(ask, path="/api/other")[0] == 404
assert call(ask)[0] == 200 and call({**ask, "kind": "other"})[0] == 400 and call({**ask, "since": "1"})[0] == 400
assert call({**ask, "writer": ""})[0] == 400 and call({**ask, "changes": [{}] * 201})[0] == 400
notes.STORE.sync, kept = (lambda *a: (_ for _ in ()).throw(sqlite3.OperationalError("database or disk is full"))), notes.STORE.sync
code, answer = call(ask)
assert code == 507 and answer["reason"] == "full"
notes.STORE.sync = kept
if os.name == "posix":
    assert os.stat(notes.STORE.path).st_mode & 0o077 == 0
gateway = load("gateway", "services/api-gateway/bothy-api-gateway.py")
route = gateway.ROUTES["/api/notes/sync"]
assert route.method == "POST" and route.secret_name == "notes" and route.upstream.endswith(":8111/api/sync")
assert route.validator({**ask, "extra": 1}) == ask
for wrong in ({"kind": "x"}, {"kind": "note", "changes": {}}):
    try:
        route.validator(wrong)
        raise AssertionError(wrong)
    except ValueError:
        pass
print("PASS only the Settings gateway gets in, and a full disk is named")

# ---- installed, backed up, and in both languages -----------------------------------------------------------------------
read = lambda name: (REPO / name).read_text(encoding="utf-8")  # noqa: E731
assert '("notes", "notes")' in read("install/bothy-install.py") and "bothy-notes.service\n" in read("install/units.txt")
unit = read("services/notes/systemd/bothy-notes.service")
assert "StateDirectory=bothy-notes\n" in unit and "User=bothy\n" in unit and "EnvironmentFile=/etc/bothy-api-gateway/notes.env\n" in unit
center = read("services/backup/bin/bothy-backup-center")
assert '"/var/lib/bothy-notes",' in read("services/backup/bin/bothy-backup") and 'NOTES = "/var/lib/bothy-notes"' in center
assert "local in (MESH_MESSAGES, NOTES, RADIO)" in center and '"bothy-notes.service",' in center, "a restore stops it and gives it its files"
for page_name, script in (("web/ops/index.html", "notes-v3.js"), ("web/maps/viewer.html", "maps-field-v1.js")):
    html = read(page_name)
    assert html.index("protected-api-v1.js") < html.index("shared-items-v1.js") < html.index(script), page_name


def keys(text):
    text = re.sub(r"'(?:[^'\\]|\\.)*'|`[^`]*`", "''", text)
    return set(re.findall(r"(?:^|[{,\s])([a-zA-Z]+):", text))


for script, start in (("web/ops/assets/notes-v3.js", "const I18N={"), ("web/maps/assets/maps-field-v1.js", "const WORDS = {")):
    table = read(script).split(start, 1)[1].split("\n  };", 1)[0]
    english, german = re.split(r"\n    de: ?\{", table)
    assert keys(english) - {"en"} == keys(german), (script, keys(english) ^ keys(german))
print("PASS installed, in backups for the service's own account, and worded in both languages")
server.shutdown()
