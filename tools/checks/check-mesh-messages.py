#!/usr/bin/env python3
"""The Mesh page's messages (services/mesh): kept over a restart, and what became of the ones sent from here. The real
service with a stand-in radio, whose packets look like the Meshtastic library's. No radio and no network needed."""
import http.client
import http.server
import importlib.util
import itertools
import json
import os
import re
import sqlite3
import stat
import sys
import tempfile
import threading
import time
import types
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "services/common"))
FOLDER = tempfile.mkdtemp()
ME, HUT, HILL = 0x0000BEEF, 0xA1B2C3D4, 0xB5C6D7E8
NUMBERS = itertools.count(1000)  # packet numbers, never used twice
loaded = 0


def service(file, mesh="tcp:radio.local"):
    """A freshly started service, as after a restart."""
    global loaded
    loaded += 1
    os.environ.update(BOTHY_MESH=mesh, BOTHY_MESH_MESSAGES_FILE=str(file))
    spec = importlib.util.spec_from_file_location(f"mesh_{loaded}", REPO / "services/mesh/meshtastic_demo_server.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.load_messages()
    return module


class Radio:
    """Takes messages like meshtastic's MeshInterface; `answer` is called before sendText returns."""

    def __init__(self, answer=None):
        self.sent, self.answer, self.nodes = [], answer, {}

    def sendText(self, text, destinationId="^all", wantAck=False, channelIndex=0):
        packet = types.SimpleNamespace(id=next(NUMBERS))
        self.sent.append((text, destinationId, wantAck, channelIndex))
        if self.answer:
            self.answer(packet.id)
        return packet


def routing(request, sender, reason="NONE", number=[1]):
    number[0] += 1
    return {"id": 900000 + number[0], "from": sender, "fromId": f"!{sender:08x}", "to": ME,
            "decoded": {"portnum": "ROUTING_APP", "requestId": request, "routing": {"errorReason": reason, "raw": object()}}}


def text_packet(ident, text, sender=HUT):
    return {"id": ident, "from": sender, "fromId": f"!{sender:08x}", "toId": f"!{ME:08x}", "rxSnr": 6.5, "rxRssi": -80,
            "decoded": {"portnum": "TEXT_MESSAGE_APP", "text": text}}


def send(module, text, to, channel=0):
    result = module.queue_text(text, channel, to)
    assert result["ok"], result
    module.deliver_job(module.SEND_QUEUE.get_nowait())
    return next(m for m in module.MESSAGES if m["id"] == result["message_id"])


# ---- kept over a restart -------------------------------------------------------------------------------------------
file = Path(FOLDER) / "mesh" / "messages" / "messages.db"
first = service(file)
first.STATE["connected"], first.INTERFACE = True, Radio()
first.on_receive(text_packet(41, "Grüße von der Hütte ⛰", HUT))
first.on_receive({"id": 42, "fromId": f"!{HUT:08x}", "decoded": {"portnum": "TELEMETRY_APP"}})
first.add_message("system", "Serial connection opened.", "bothy", system=True)
send(first, "On my way", "!a1b2c3d4")
assert first.queue_text("Still waiting", 0, "all")["ok"]
second = service(file)
assert [m["text"] for m in second.MESSAGES] == ["Grüße von der Hütte ⛰", "On my way", "Still waiting"], second.MESSAGES
assert second.MESSAGES[0] == first.MESSAGES[0] and second.MESSAGES[0]["from"] == "!a1b2c3d4", "a message changed"
assert (second.MESSAGES[2]["delivery"], second.MESSAGES[2]["delivery_reason"]) == ("failed", "RESTARTED")
assert second.SEND_QUEUE.empty(), "a message from before the restart must never go out by itself"
assert second.inbox()["texts"] == [first.MESSAGES[0]["ts"]], "the new message count needs the very same times"
second.on_receive(text_packet(41, "Grüße von der Hütte ⛰", HUT))
assert len(second.MESSAGES) == 3, "a packet the radio hands over again is the same message"
second.take_confirmation(routing(1000, HUT))
assert second.MESSAGES[1]["delivery"] == "delivered", "a confirmation counts after a restart, too"
assert service(file).MESSAGES[1]["delivery"] == "delivered"
assert second.status()["retention"]["persistent"] and second.status()["retention"]["message_limit"] == 500
if os.name == "posix":
    assert stat.S_IMODE(file.stat().st_mode) == 0o600 and stat.S_IMODE(file.parent.stat().st_mode) == 0o700
print("PASS text messages outlive a restart with their time, sender and state; telemetry doesn't go on the disk, and "
      "nothing is sent by itself")

# ---- limits --------------------------------------------------------------------------------------------------------
limits = service(Path(FOLDER) / "limits.db")
limits.MAX_MESSAGES = limits.STORE.keep = 20
limits.MAX_SYSTEM = 5
for n in range(26):
    limits.add_message("in", f"text {n}", "!a1b2c3d4")
for n in range(300):
    limits.add_message("system", "TELEMETRY_APP", "!a1b2c3d4", app="TELEMETRY_APP", system=True)
texts = [m["text"] for m in limits.MESSAGES if not m["system"]]
assert texts == [f"text {n}" for n in range(6, 26)], "telemetry pushed messages out"
assert sum(1 for m in limits.MESSAGES if m["system"]) == 5
limits.time = types.SimpleNamespace(time=lambda: 1000.0)  # no clock battery: the clock starts in the past
limits.add_message("in", "wrong clock", "!a1b2c3d4")
saved = [m["text"] for m in limits.STORE.load()]
assert saved == [f"text {n}" for n in range(7, 26)] + ["wrong clock"], saved
print("PASS telemetry never pushes a message out, and the newest messages stay even when the clock is wrong")

# ---- delivery ------------------------------------------------------------------------------------------------------
mesh = service(Path(FOLDER) / "delivery.db")
mesh.STATE["connected"], mesh.INTERFACE = True, Radio()
radio = mesh.INTERFACE
item = send(mesh, "to everyone", "all", 2)
assert radio.sent[-1] == ("to everyone", "^all", False, 2) and item["delivery"] == "sent" and not item["confirm"]
mesh.on_receive(routing(int(item["packet_id"]), HUT))
assert item["delivery"] == "sent", "nobody confirms a message to everyone"
item = send(mesh, "to the hut", "!a1b2c3d4", 1)
assert radio.sent[-1] == ("to the hut", "!a1b2c3d4", True, 1) and item["confirm"], radio.sent[-1]
number = int(item["packet_id"])
mesh.on_receive(routing(number, ME))
assert item["delivery"] == "relayed", "heard by another radio isn't delivered"
mesh.on_receive(routing(number, HILL))
assert item["delivery"] == "relayed", "only the radio it was for can confirm it"
mesh.on_receive(routing(number, HUT))
assert item["delivery"] == "delivered" and item["delivered_at"]
mesh.on_receive(routing(number, ME, "MAX_RETRANSMIT"))
mesh.on_receive(routing(number, ME))
assert item["delivery"] == "delivered", "delivered stays delivered"
item = send(mesh, "nobody there", "!a1b2c3d4")
mesh.on_receive(routing(int(item["packet_id"]), ME, "MAX_RETRANSMIT"))
assert item["delivery"] == "unconfirmed", item
mesh.on_receive(routing(int(item["packet_id"]), HUT))
assert item["delivery"] == "delivered", "a late confirmation counts"
for reason in ("NO_CHANNEL", "PKI_UNKNOWN_PUBKEY", "DUTY_CYCLE_LIMIT", "SOMETHING_NEW"):
    item = send(mesh, "refused", "!a1b2c3d4")
    mesh.on_receive(routing(int(item["packet_id"]), ME, reason))
    assert (item["delivery"], item["delivery_reason"]) == ("failed", reason), item
item = send(mesh, "silence", "!a1b2c3d4")
mesh.give_up_waiting()
assert item["delivery"] == "sent"
item["updated_ts"] -= mesh.CONFIRM_WAIT + 1
mesh.give_up_waiting()
assert item["delivery"] == "unconfirmed" and item["delivery_reason"] == "TIMEOUT"
mesh.INTERFACE = Radio(answer=lambda ident: mesh.on_receive(routing(ident, HUT)))
assert send(mesh, "quick answer", "!a1b2c3d4")["delivery"] == "delivered", "confirmed before sendText returned"
for other in ({"id": 5, "decoded": {"portnum": "ROUTING_APP"}}, {"id": 6}, {"id": 7, "decoded": None},
              {"id": 8, "decoded": {"requestId": 1000, "routing": {"routeReply": {}}}}, {"id": 9, "encrypted": "x"}):
    mesh.take_confirmation(other)
assert not any(m["delivery"] == "failed" for m in mesh.MESSAGES if m["text"] != "refused")


class Leaves(Radio):
    def sendText(self, *args, **kwargs):
        raise SystemExit(1)  # what the library does with a name it doesn't know


mesh.INTERFACE = Leaves()
assert send(mesh, "unknown", "nobody")["delivery"] == "failed"
demo = service(Path(FOLDER) / "demo.db", "demo")
demo.init_demo()
assert demo.STORE is None and demo.MESSAGES and not (Path(FOLDER) / "demo.db").exists()
print("PASS a message to one radio asks for a confirmation and ends as delivered, passed on, not confirmed or refused; "
      "one to everyone only as sent")

# ---- deleting, and a file that can't be used -------------------------------------------------------------------------
second.GATEWAY_MARKER = "gateway-test-token"
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), second.Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()


def post(headers):
    connection = http.client.HTTPConnection("127.0.0.1", server.server_address[1], timeout=5)
    connection.request("POST", "/api/messages/clear", body="{}", headers=headers)
    return connection.getresponse().status


second.add_message("system", "TELEMETRY_APP", "!a1b2c3d4", app="TELEMETRY_APP", system=True)
assert post({}) == 403 and len(second.MESSAGES) == 4, "deleting needs the Settings gateway"
assert post({"X-Bothy-Gateway": "gateway-test-token"}) == 200
assert [m["system"] for m in second.MESSAGES] == [True] and not service(file).MESSAGES
assert "Hütte".encode() not in file.read_bytes() and b"On my way" not in file.read_bytes(), "deleted text is still in the file"
second.add_message("in", "after", "!a1b2c3d4")
assert [m["text"] for m in service(file).MESSAGES] == ["after"]
server.shutdown()

broken = Path(FOLDER) / "broken.db"
broken.write_bytes(b"not a database, but long enough to look like one " * 40)
module = service(broken)
assert not module.MESSAGES and (Path(FOLDER) / "broken.db.damaged").exists()
module.add_message("in", "new start", "!a1b2c3d4")
assert module.status()["retention"]["persistent"] and len(service(broken).MESSAGES) == 1
blocked = Path(FOLDER) / "a-file"
blocked.write_text("x")
module = service(blocked / "messages.db")
module.add_message("in", "from memory", "!a1b2c3d4")
retention = module.status()["retention"]
assert module.MESSAGES[-1]["text"] == "from memory" and not retention["persistent"] and retention["problem"], retention
try:
    module.clear_messages()
    raise AssertionError("a failed delete must say so")
except (OSError, sqlite3.Error):
    assert module.MESSAGES, "nothing may look deleted when it isn't"
print("PASS deleting needs the gateway and leaves nothing in the file; a damaged or unusable file never stops Mesh")

# ---- installed, backed up, and on the page ---------------------------------------------------------------------------
read = lambda name: (REPO / name).read_text(encoding="utf-8")  # noqa: E731
assert "services/mesh/bothy_mesh_store.py\t/opt/bothy-meshtastic-demo/server/bothy_mesh_store.py\t" in read("install/files.tsv")
assert '"/api/mesh/messages/clear": Route("POST", "http://127.0.0.1:8093/api/messages/clear", empty_body, "mesh_bridge"' \
    in read("services/api-gateway/bothy-api-gateway.py")
unit = read("services/mesh/systemd/bothy-meshtastic-demo.service")
assert "StateDirectory=bothy-mesh\n" in unit and "BOTHY_MESH_MESSAGE_LIMIT=500\n" in unit
account = re.search(r"^User=(.+)$", unit, re.M)[1]
center = read("services/backup/bin/bothy-backup-center")
assert '"/var/lib/bothy-mesh/messages",' in read("services/backup/bin/bothy-backup"), "backups take the messages"
assert 'MESH_MESSAGES = "/var/lib/bothy-mesh/messages"' in center and f'give_to_user(source, destination, "{account}")' in center
script = read("web/mesh/assets/mesh-reliability-v5a.js")
english, german = script.split("\n    de: {", 1)[0], script.split("\n    de: {", 1)[1].split("\n  };", 1)[0]
for word in ("pending", "sent", "relayed", "delivered", "unconfirmed", "failed", "kept", "notKept", "deleteAsk", "NO_CHANNEL"):
    assert f"{word}:" in english and f"{word}:" in german, word
assert "RAM" not in script and "RAM" not in read("web/mesh/index.html") and 'id="deleteMessagesBtn"' in read("web/mesh/index.html")
print("PASS installed, in backups for the service's own account, and explained on the page in both languages")
