#!/usr/bin/env python3
# BOTHY_MESH_HIDE_POSITION_APP_V6
# BOTHY_RELEASE2A_GATEWAY_GUARD_V1
# BOTHY_RELEASE5A_MESH_RELIABILITY_V1
"""Local Meshtastic bridge: the radio, the nodes it knows and the messages.

Radios that share their position are kept with it (RAM only). The position is never in the public node list
(/api/nodes, which only says whether a radio has one); /api/positions gives it only to the Settings gateway, so
only the device's own screen and browsers unlocked with the Settings PIN see where the radios are, as with the
device's own GPS position (BOTHY_MESH_MAP_V1).

Text messages are kept on the Bothy (bothy_mesh_store.py, BOTHY_MESH_STORE_V1), so they outlive a restart. What
radios send by themselves (telemetry, positions, names) is RAM only, with a limit of its own.

Outgoing messages are "pending", then "sent" (this Bothy's radio took it) or "failed". A message to one radio asks for
a confirmation (BOTHY_MESH_DELIVERY_V1) and can go on to "relayed" (another radio was heard passing it on),
"delivered" (the radio it was for confirmed it) or "unconfirmed" (no confirmation came: it may have arrived all the
same). Nobody confirms a message to everyone, so that one ends as "sent".
"""
from __future__ import annotations

import argparse
import hmac
import json
import math
import os
import queue
import re
import sqlite3
import sys
import threading
import time
import traceback
import uuid
from collections import OrderedDict
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, List

VERSION = "2.2.0"

sys.path.insert(0, "/usr/local/lib/bothy")
sys.path.insert(1, str(Path(__file__).resolve().parent.parent / "common"))
sys.path.insert(2, str(Path(__file__).resolve().parent))
import bothy_hardware  # noqa: E402
import bothy_mesh_share  # noqa: E402  (BOTHY_MESH_SHARE_V1: the Bothy's own position, when switched on)
import bothy_mesh_store  # noqa: E402  (BOTHY_MESH_STORE_V1: the text messages, on the device)
GATEWAY_MARKER = os.environ.get("BOTHY_GATEWAY_TOKEN", "")
MODE = os.environ.get("MESH_MODE", "demo").strip().lower()
SERIAL_PORT = os.environ.get("MESH_PORT", "").strip() or None
# BOTHY_MESH in /etc/bothy/bothy.conf (docs/hardware.md). auto keeps MESH_MODE and MESH_PORT above.
MESH = bothy_hardware.mesh_setting()
if MESH["kind"] == "serial":
    MODE, SERIAL_PORT = "serial", MESH["path"] or SERIAL_PORT
elif MESH["kind"] in ("tcp", "ble", "demo", "none"):
    MODE = MESH["kind"]
RADIO = MODE in ("serial", "tcp", "ble")  # a real radio, not the demo
LINK = {"serial": "Serial", "tcp": "Network", "ble": "Bluetooth"}.get(MODE, "Serial")  # for messages
MAX_MESSAGES = max(20, min(int(os.environ.get("BOTHY_MESH_MESSAGE_LIMIT", "500")), 1000))  # text messages
MAX_SYSTEM = 240  # what radios send by themselves, and the bridge's own notes
CONFIRM_WAIT = 300.0  # seconds to wait for a confirmation; the radio itself gives up after a minute or so
MAX_QUEUE = max(1, min(int(os.environ.get("BOTHY_MESH_QUEUE_LIMIT", "20")), 100))
MAX_DEDUP = max(50, min(int(os.environ.get("BOTHY_MESH_DEDUP_LIMIT", "512")), 5000))
RECONNECT_MIN = max(1, int(os.environ.get("BOTHY_MESH_RECONNECT_MIN", "3")))
RECONNECT_MAX = max(RECONNECT_MIN, int(os.environ.get("BOTHY_MESH_RECONNECT_MAX", "30")))

LOCK = threading.RLock()
INTERFACE = None
STOP_EVENT = threading.Event()
SEND_QUEUE: queue.Queue[Dict[str, Any]] = queue.Queue(maxsize=MAX_QUEUE)
SEEN_PACKET_IDS: OrderedDict[str, float] = OrderedDict()
STATE: Dict[str, Any] = {
    "version": VERSION,
    "mode": MODE,
    "api": "online",
    "serial": MESH["label"] if MODE in ("tcp", "ble") else SERIAL_PORT or "auto",
    "connected": False,
    "device_name": "Bothy Demo Node",
    "radio": {},
    "battery": "--",
    "channel": "0",
    "last_packet": None,
    "last_snr": "--",
    "last_rssi": "--",
    "error": "",
    "connected_since": None,
    "last_error_at": None,
    "connection_attempts": 0,
    "reconnect_attempts": 0,
    "next_reconnect_at": None,
}
NODES: Dict[str, Dict[str, Any]] = {}
POSITIONS: Dict[str, Dict[str, Any]] = {}  # BOTHY_MESH_MAP_V1: the radios that shared a position, by node id
MESSAGES: List[Dict[str, Any]] = []
STORE = bothy_mesh_store.Store(keep=MAX_MESSAGES) if MODE != "demo" else None
EARLY: OrderedDict[str, List[tuple[str, str]]] = OrderedDict()  # confirmations that came before sendText returned


def now_hms() -> str:
    return datetime.now().strftime("%H:%M:%S")


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def by_id_ports() -> List[Path]:
    root = Path("/dev/serial/by-id")
    try:
        return sorted(item for item in root.iterdir() if item.is_symlink()) if root.exists() else []
    except OSError:
        return []


def selected_serial_path() -> str:
    if SERIAL_PORT and SERIAL_PORT.lower() not in {"auto", "none", "demo"}:
        return SERIAL_PORT
    ports = by_id_ports()
    if ports:
        return str(ports[0])
    for pattern in ("ttyACM*", "ttyUSB*"):
        matches = sorted(Path("/dev").glob(pattern))
        if matches:
            return str(matches[0])
    return "auto"


def serial_health() -> Dict[str, Any]:
    if MODE in ("tcp", "ble"):
        return {"configured": MESH["label"], "selected": MESH["label"], "resolved": "", "exists": True,
                "stable_by_id": False, "network": MODE == "tcp", "bluetooth": MODE == "ble", "available_by_id": []}
    selected = selected_serial_path()
    ports = []
    for item in by_id_ports():
        try:
            ports.append({"path": str(item), "target": os.readlink(item)})
        except OSError:
            ports.append({"path": str(item), "target": "unknown"})
    resolved = ""
    exists = selected == "auto"
    if selected != "auto":
        path = Path(selected)
        exists = path.exists()
        try:
            resolved = str(path.resolve(strict=False))
        except OSError:
            resolved = ""
    return {
        "configured": SERIAL_PORT or "auto",
        "selected": selected,
        "resolved": resolved,
        "exists": bool(exists),
        "stable_by_id": selected.startswith("/dev/serial/by-id/"),
        "available_by_id": ports,
    }


def message_id() -> str:
    return uuid.uuid4().hex[:20]


def add_message(
    direction: str,
    text: str,
    sender: str = "mesh",
    snr: Any = "--",
    rssi: Any = "--",
    to: str = "",
    app: str = "",
    system: bool = False,
    delivery: str = "received",
    delivery_detail: str = "",
    ident: str | None = None,
    packet_id: str = "",
) -> Dict[str, Any]:
    record = {
        "id": ident or message_id(),
        "direction": direction,
        "from": sender,
        "to": to,
        "text": str(text or ""),
        "snr": snr,
        "rssi": rssi,
        "time": now_hms(),
        "ts": time.time(),
        "updated_ts": time.time(),
        "app": app,
        "portnum": app,
        "system": bool(system),
        "delivery": delivery,
        "delivery_detail": delivery_detail,
        "packet_id": packet_id,
    }
    with LOCK:
        MESSAGES.append(record)
        trim_messages()
        keep_message(record)
        STATE["last_packet"] = record["ts"]
        STATE["last_snr"] = snr
        STATE["last_rssi"] = rssi
    return record


def trim_messages() -> None:
    """Text messages and system packets each have a limit, so telemetry never pushes a message out."""
    for system, limit in ((False, MAX_MESSAGES), (True, MAX_SYSTEM)):
        extra = sum(1 for item in MESSAGES if bool(item.get("system")) == system) - limit
        for index in [i for i, item in enumerate(MESSAGES) if bool(item.get("system")) == system][:max(0, extra)][::-1]:
            del MESSAGES[index]


def keep_message(record: Dict[str, Any]) -> None:
    if STORE is not None and not record.get("system"):
        STORE.save(record)


def load_messages() -> None:
    """The messages from before the restart. One that still waited for the radio isn't sent again by itself."""
    if STORE is None:
        return
    with LOCK:
        for record in STORE.load():
            if record.get("delivery") == "pending":
                record.update(delivery="failed", delivery_reason="RESTARTED", updated_ts=time.time(),
                              delivery_detail="Bothy restarted before the radio took this message")
                STORE.save(record)
            MESSAGES.append(record)
            if record.get("direction") == "in" and record.get("packet_id"):
                SEEN_PACKET_IDS[str(record["packet_id"])] = time.time()


def clear_messages() -> None:
    """Delete the text messages, here and on the disk. Raises when the file can't be changed: then nothing is gone."""
    with LOCK:
        if STORE is not None:
            STORE.clear()
        MESSAGES[:] = [item for item in MESSAGES if item.get("system")]


def update_message(ident: str, **changes: Any) -> Dict[str, Any] | None:
    with LOCK:
        for item in reversed(MESSAGES):
            if item.get("id") == ident:
                item.update(changes)
                item["updated_ts"] = time.time()
                keep_message(item)
                return dict(item)
    return None


def init_demo() -> None:
    with LOCK:
        STATE.update({
            "mode": "demo",
            "api": "online",
            "serial": "demo",
            "connected": True,
            "device_name": "Bothy Demo Node",
            "battery": "87%",
            "channel": "0 / LongFast",
            "last_packet": time.time(),
            "last_snr": "8.5",
            "last_rssi": "-72",
            "error": "",
            "connected_since": time.time(),
            "next_reconnect_at": None,
        })
        NODES.clear()
        NODES.update({
            "!a1b2c3d4": {"id": "!a1b2c3d4", "longName": "Bothy Base", "shortName": "BASE", "role": "CLIENT", "lastHeard": "now", "snr": "8.5"},
            "!b5c6d7e8": {"id": "!b5c6d7e8", "longName": "Hill Relay", "shortName": "HILL", "role": "ROUTER", "lastHeard": "4m", "snr": "5.2"},
            "!c9d0e1f2": {"id": "!c9d0e1f2", "longName": "Field Pack", "shortName": "PACK", "role": "CLIENT", "lastHeard": "17m", "snr": "2.0"},
        })
        MESSAGES.clear()
    add_message("in", "Demo packet received. Serial mode is not enabled yet.", "Hill Relay", "5.2", "-84")
    add_message("in", "Mesh demo online.", "Field Pack", "2.0", "-93")


def packet_payload(packet: Dict[str, Any]) -> tuple[str, str, bool]:
    decoded = packet.get("decoded") if isinstance(packet, dict) else None
    if isinstance(decoded, dict):
        portnum = str(decoded.get("portnum") or decoded.get("portNum") or "")
        if decoded.get("text"):
            return str(decoded.get("text")), portnum, False
        if portnum:
            return portnum, portnum, True  # no text: telemetry, positions, names (NODEINFO_APP) and the like
    return "", "", False


def node_number(value: Any) -> int | None:
    """A radio's number from 2712847316, "!a1b2c3d4" or "0xa1b2c3d4"."""
    if isinstance(value, int) and not isinstance(value, bool):
        return value
    try:
        return int(str(value)[-8:], 16)
    except ValueError:
        return None


# The radio's reasons for "nobody confirmed it"; every other one means the message wasn't delivered.
NO_ANSWER = {"MAX_RETRANSMIT", "TIMEOUT", "NO_RESPONSE", "GOT_NAK"}


def take_confirmation(packet: Dict[str, Any]) -> None:
    """BOTHY_MESH_DELIVERY_V1: a routing packet about a message sent from here. Without an error it's a confirmation:
    from the radio the message was for, or from this Bothy's own radio when it heard another one pass it on."""
    decoded = packet.get("decoded") if isinstance(packet.get("decoded"), dict) else {}
    routing = decoded.get("routing")
    request = str(decoded.get("requestId") or "")
    if not request or not isinstance(routing, dict) or ("errorReason" not in routing and len(set(routing) - {"raw"})):
        return  # no answer, or a route request or reply
    reason = str(routing.get("errorReason") or "NONE")
    sender = packet.get("from") if isinstance(packet.get("from"), int) else packet.get("fromId")
    with LOCK:
        for item in reversed(MESSAGES):
            if item.get("direction") == "out" and item.get("packet_id") == request:
                confirm_message(item, sender, reason)
                return
        EARLY.setdefault(request, []).append((sender, reason))
        while len(EARLY) > 32:
            EARLY.popitem(last=False)


def confirm_message(item: Dict[str, Any], sender: Any, reason: str) -> None:
    if not item.get("confirm") or item.get("delivery") == "delivered":
        return
    if reason == "NONE":
        if node_number(sender) is not None and node_number(sender) == node_number(item.get("to")):
            change = {"delivery": "delivered", "delivery_detail": "confirmed by the radio it was for",
                      "delivered_at": now_iso()}
        elif item.get("delivery") == "sent":
            change = {"delivery": "relayed", "delivery_detail": "another radio passed it on"}
        else:
            return
    elif reason in NO_ANSWER:
        change = {"delivery": "unconfirmed", "delivery_detail": "no confirmation from the radio it was for"}
    else:
        change = {"delivery": "failed", "delivery_detail": f"refused: {reason}", "failed_at": now_iso()}
    update_message(str(item["id"]), delivery_reason="" if reason == "NONE" else reason[:40], **change)


def give_up_waiting() -> None:
    """A confirmation that never came, for instance because the radio was unplugged meanwhile. A late one still counts."""
    oldest = time.time() - CONFIRM_WAIT
    with LOCK:
        for item in MESSAGES:
            if item.get("confirm") and item.get("delivery") in ("sent", "relayed") and item.get("updated_ts", 0) < oldest:
                update_message(str(item["id"]), delivery="unconfirmed", delivery_reason="TIMEOUT",
                               delivery_detail="no confirmation from the radio it was for")


def remember_packet(packet: Dict[str, Any]) -> tuple[bool, str]:
    ident = str(packet.get("id") or packet.get("packetId") or "").strip()
    if not ident:
        return True, ""
    with LOCK:
        if ident in SEEN_PACKET_IDS:
            return False, ident
        SEEN_PACKET_IDS[ident] = time.time()
        while len(SEEN_PACKET_IDS) > MAX_DEDUP:
            SEEN_PACKET_IDS.popitem(last=False)
    return True, ident


def coordinates(info: Any) -> tuple[float, float] | None:
    """(lat, lon) a radio last shared, or None. 0/0 is a radio without a position, not a place."""
    position = info.get("position") if isinstance(info, dict) else None
    if not isinstance(position, dict):
        return None
    lat, lon = position.get("latitude"), position.get("longitude")
    if lat is None and isinstance(position.get("latitudeI"), int):
        lat = position["latitudeI"] * 1e-7
    if lon is None and isinstance(position.get("longitudeI"), int):
        lon = position["longitudeI"] * 1e-7
    try:
        lat, lon = float(lat), float(lon)
    except (TypeError, ValueError):
        return None
    if not (math.isfinite(lat) and math.isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180):
        return None
    if abs(lat) < 1e-6 and abs(lon) < 1e-6:
        return None
    return round(lat, 7), round(lon, 7)


def seconds_ago(value: Any) -> int | None:
    """Seconds since a radio's timestamp (Unix time), or None when it has none or the clock was wrong."""
    if not isinstance(value, (int, float)) or value < 1_000_000_000:
        return None
    return max(0, int(time.time() - float(value)))


def number(value: Any) -> float | None:
    try:
        value = float(value)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) else None


def node_position(node_id: str, info: Any, me: str = "") -> Dict[str, Any] | None:
    """What the map shows for a radio with a position. A channel can share positions less exactly on purpose
    (precision bits): accuracy is then the size of the area the radio is somewhere in."""
    where = coordinates(info)
    if where is None:
        return None
    card = node_card(node_id, info)
    position = info["position"]
    bits = position.get("precisionBits")
    accuracy = None
    if isinstance(bits, int) and 0 < bits < 32:
        accuracy = round(23345 * 2 ** (10 - bits), 1)  # 10 bits: about 23 km; every bit halves it
    metrics = info.get("deviceMetrics") if isinstance(info.get("deviceMetrics"), dict) else {}
    battery = metrics.get("batteryLevel")
    hops = info.get("hopsAway")
    altitude = number(position.get("altitude"))
    return {
        "id": node_id,
        "longName": card["longName"],
        "shortName": card["shortName"],
        "self": bool(me) and node_id == me,
        "lat": where[0],
        "lon": where[1],
        "alt": altitude if altitude is not None and -1000 < altitude < 10000 else None,
        "accuracy": accuracy,
        "positionAge": seconds_ago(position.get("time")),
        "heard": seconds_ago(info.get("lastHeard")),
        "snr": number(info.get("snr")),
        "battery": int(battery) if isinstance(battery, (int, float)) and 0 <= battery <= 101 else None,
        "hops": int(hops) if isinstance(hops, int) and 0 <= hops <= 7 else None,
    }


def my_node_id(interface: Any) -> str:
    """The id of the radio this Bothy is connected to ("!a1b2c3d4"), or ''."""
    num = getattr(getattr(interface, "myInfo", None), "my_node_num", None)
    return f"!{num:08x}" if isinstance(num, int) and num > 0 else ""


def node_card(node_id: str, info: Any, me: str = "") -> Dict[str, Any]:
    own = bool(me) and node_id == me
    if not isinstance(info, dict):
        return {"id": node_id, "longName": node_id, "shortName": "NODE", "role": "node", "lastHeard": "--", "snr": "--",
                "hasPosition": False, "battery": None, "hops": None, "self": own}
    user = info.get("user") if isinstance(info.get("user"), dict) else {}
    last = info.get("lastHeard") or info.get("last_heard")
    if isinstance(last, (int, float)):
        age = max(0, time.time() - float(last))
        last = f"{int(age)}s" if age < 60 else f"{int(age / 60)}m" if age < 3600 else f"{int(age / 3600)}h"
    else:
        last = "--"
    # BOTHY_MESH_LOOK_V1: what the Mesh page's meters show. battery: 1-100, 101 on external power (0: the radio
    # doesn't know); hops: how many radios passed its packets on (the SNR is then the last one's).
    snr, hops = info.get("snr"), info.get("hopsAway")
    metrics = info.get("deviceMetrics") if isinstance(info.get("deviceMetrics"), dict) else {}
    battery = metrics.get("batteryLevel")
    return {
        "id": node_id,
        "longName": user.get("longName") or user.get("long_name") or info.get("longName") or node_id,
        "shortName": user.get("shortName") or user.get("short_name") or "NODE",
        "role": user.get("role") or info.get("role") or "node",
        "lastHeard": last,
        "snr": snr if type(snr) in (int, float) else "--",
        "hasPosition": coordinates(info) is not None,
        "battery": battery if type(battery) is int and 1 <= battery <= 101 else None,
        "hops": hops if type(hops) is int and hops >= 0 else None,
        "self": own,
    }


def update_nodes(raise_errors: bool = False) -> None:
    global INTERFACE
    if INTERFACE is None:
        return
    try:
        nodes = getattr(INTERFACE, "nodes", {}) or {}
        me = my_node_id(INTERFACE)
        with LOCK:
            NODES.clear()
            POSITIONS.clear()
            for key, value in nodes.items():
                NODES[str(key)] = node_card(str(key), value, me)
                position = node_position(str(key), value, me)
                if position:
                    POSITIONS[str(key)] = position
    except Exception as exc:
        with LOCK:
            STATE["error"] = str(exc)
        if raise_errors:
            raise


def on_receive(packet: Dict[str, Any], interface: Any = None) -> None:
    try:
        if not isinstance(packet, dict):
            return
        fresh, packet_ident = remember_packet(packet)
        if not fresh:
            return
        take_confirmation(packet)
        text, app, system = packet_payload(packet)
        if text:
            add_message(
                "system" if system else "in",
                text,
                str(packet.get("fromId") or packet.get("from") or "mesh"),
                packet.get("rxSnr", "--"),
                packet.get("rxRssi", "--"),
                to=str(packet.get("toId") or packet.get("to") or ""),
                app=app,
                system=system,
                packet_id=packet_ident,
            )
        update_nodes()
    except Exception:
        traceback.print_exc()


def close_interface(interface: Any) -> None:
    try:
        if interface is not None and hasattr(interface, "close"):
            interface.close()
    except Exception:
        pass


def open_radio(selected: str) -> Any:
    """The Meshtastic interface for this radio: USB serial, TCP over the network, or Bluetooth."""
    if MODE == "ble":
        import meshtastic.ble_interface  # type: ignore
        # Scans for about ten seconds, then connects; no address means the only Meshtastic radio in range.
        return meshtastic.ble_interface.BLEInterface(MESH["address"] or None)
    if MODE == "tcp":
        import meshtastic.tcp_interface  # type: ignore
        return meshtastic.tcp_interface.TCPInterface(hostname=MESH["host"], portNumber=MESH["port"])
    import meshtastic.serial_interface  # type: ignore
    radio = meshtastic.serial_interface.SerialInterface(devPath=None if selected == "auto" else selected)
    if getattr(radio, "devPath", "") is None:  # it found no USB radio and returned without connecting
        close_interface(radio)
        raise RuntimeError("no Meshtastic radio on USB")
    return radio


def plain_error(exc: Exception) -> str:
    """The radio error in words a person can act on."""
    text = str(exc)
    if MODE == "ble":
        if "org.bluez" in text or "Bluetooth adapter" in text or "No powered Bluetooth" in text:
            return "Bluetooth is off or not installed on this device (sudo systemctl enable --now bluetooth)."
        if "No Meshtastic BLE peripheral" in text:
            return (f"No Meshtastic radio found over Bluetooth ({MESH['label']}). Is it on, in range and not "
                    "connected to a phone? bothy mesh scan lists the radios in range.")
        if "More than one Meshtastic BLE peripheral" in text:
            return "More than one Meshtastic radio is in range: set its address with BOTHY_MESH=ble:ADDRESS."
    return text


def radio_facts(interface: Any) -> Dict[str, Any]:
    """The radio's firmware version, the build it runs ("heltec-v4") and its hardware model, for Radio settings."""
    metadata, info = getattr(interface, "metadata", None), getattr(interface, "myInfo", None)
    model = int(getattr(metadata, "hw_model", 0) or 0)
    name = ""
    if model:
        try:
            from meshtastic.protobuf import mesh_pb2  # type: ignore
            name = mesh_pb2.HardwareModel.Name(model)
        except Exception:  # a model newer than the library
            pass
    return {"firmware": str(getattr(metadata, "firmware_version", "") or "")[:60],
            "target": str(getattr(info, "pio_env", "") or "")[:64], "model": model, "model_name": name}


def serial_worker() -> None:
    """Keeps the radio connected (serial, TCP or Bluetooth) and reconnects with a growing pause."""
    global INTERFACE
    try:
        from pubsub import pub  # type: ignore
        import meshtastic  # type: ignore  # noqa: F401
        pub.subscribe(on_receive, "meshtastic.receive")
    except Exception as exc:
        with LOCK:
            STATE.update({"mode": MODE, "connected": False, "error": str(exc), "last_error_at": time.time()})
        add_message("system", "Meshtastic modules unavailable: " + str(exc), "bothy", system=True)
        return

    backoff = RECONNECT_MIN
    first_attempt = True
    while not STOP_EVENT.is_set():
        selected = MESH["label"] if MODE in ("tcp", "ble") else selected_serial_path()
        with LOCK:
            STATE["connection_attempts"] += 1
            if not first_attempt:
                STATE["reconnect_attempts"] += 1
            last = STATE.get("error") or ""
            STATE.update({
                "mode": MODE,
                "serial": selected,
                "connected": False,
                "radio": {},
                # keep the last failure visible while trying again (a Bluetooth try takes ten seconds or more)
                "error": "connecting" if first_attempt or not last or last.startswith("connecting")
                         else f"connecting again; last try: {last}",
                "next_reconnect_at": None,
            })
        first_attempt = False
        local_interface = None
        try:
            local_interface = open_radio(selected)
            INTERFACE = local_interface
            facts = radio_facts(local_interface)
            with LOCK:
                STATE.update({
                    "connected": True,
                    "radio": facts,
                    "error": "",
                    "device_name": {"tcp": "Meshtastic network node", "ble": "Meshtastic Bluetooth node"}.get(
                        MODE, "Meshtastic serial node"),
                    "connected_since": time.time(),
                    "next_reconnect_at": None,
                })
            add_message("system", f"{LINK} connection to {selected} opened." if MODE in ("tcp", "ble")
                        else "Serial connection opened.", "bothy", system=True)
            backoff = RECONNECT_MIN
            while not STOP_EVENT.wait(5):
                if MODE == "serial" and selected != "auto" and not Path(selected).exists():
                    raise RuntimeError(f"serial device disappeared: {selected}")
                if MODE == "ble" and getattr(local_interface, "client", None) is None:
                    raise RuntimeError("the Bluetooth connection was lost")
                update_nodes(raise_errors=True)
        except Exception as exc:
            reason = plain_error(exc)
            with LOCK:
                STATE.update({
                    "connected": False,
                    "error": reason,
                    "last_error_at": time.time(),
                    "connected_since": None,
                })
            add_message("system", f"{LINK} bridge error: " + reason, "bothy", system=True)
            traceback.print_exc()
        finally:
            close_interface(local_interface)
            INTERFACE = None
        if STOP_EVENT.is_set():
            break
        with LOCK:
            STATE["next_reconnect_at"] = time.time() + backoff
        STOP_EVENT.wait(backoff)
        backoff = min(RECONNECT_MAX, max(RECONNECT_MIN, backoff * 2))


def normalize_destination(destination: Any) -> str:
    dest = str(destination or "").strip()
    if not dest or dest.lower() in {"all", "^all", "broadcast"}:
        return "^all"
    if not re.fullmatch(r"[A-Za-z0-9_!^.-]{1,64}", dest):
        raise ValueError("invalid destination")
    return dest


def deliver_job(job: Dict[str, Any]) -> None:
    global INTERFACE
    ident = str(job["message_id"])
    text = str(job["text"])
    destination = str(job["destination"])
    channel = int(job["channel"])
    try:
        if not RADIO:  # the demo
            time.sleep(0.08)
            update_message(ident, delivery="sent", delivery_detail="accepted by demo radio", accepted_at=now_iso())
            return
        interface = INTERFACE
        with LOCK:
            connected = bool(STATE.get("connected"))
        if interface is None or not connected:
            raise RuntimeError("the radio is not connected")
        if destination != "^all":
            # wantAck: the radio asks the other one for a confirmation, and repeats the message when none comes.
            sent = interface.sendText(text, destinationId=destination, channelIndex=channel, wantAck=True)
        else:
            sent = interface.sendText(text, channelIndex=channel)
        packet_id = str(getattr(sent, "id", "") or "")
        with LOCK:
            item = update_message(ident, delivery="sent", delivery_detail="accepted by local radio",
                                  accepted_at=now_iso(), packet_id=packet_id,
                                  confirm=destination != "^all" and bool(packet_id))
            for sender, reason in EARLY.pop(packet_id, []) if item else []:
                live = next((entry for entry in reversed(MESSAGES) if entry.get("id") == ident), None)
                if live:
                    confirm_message(live, sender, reason)
    except (Exception, SystemExit) as exc:  # the library exits the thread when it doesn't know the destination
        update_message(ident, delivery="failed", delivery_detail=str(exc)[:300], failed_at=now_iso())


def send_worker() -> None:
    while not STOP_EVENT.is_set():
        give_up_waiting()
        try:
            job = SEND_QUEUE.get(timeout=0.5)
        except queue.Empty:
            continue
        try:
            deliver_job(job)
        finally:
            SEND_QUEUE.task_done()


def queue_text(text: str, channel: int = 0, destination: str = "all") -> Dict[str, Any]:
    text = str(text or "").strip()
    destination = normalize_destination(destination)
    if not text:
        return {"ok": False, "error": "empty message"}
    ident = message_id()
    record = add_message(
        "out",
        text,
        "you" if RADIO else "you/demo",
        to=destination,
        delivery="pending",
        delivery_detail="queued for local radio",
        ident=ident,
    )
    job = {"message_id": ident, "text": text, "channel": int(channel), "destination": destination}
    try:
        SEND_QUEUE.put_nowait(job)
    except queue.Full:
        update_message(ident, delivery="failed", delivery_detail="outbound queue is full", failed_at=now_iso())
        return {"ok": False, "error": "outbound queue is full", "message": record, "message_id": ident}
    return {
        "ok": True,
        "accepted": True,
        "message_id": ident,
        "delivery": "pending",
        "queue_depth": SEND_QUEUE.qsize(),
        "destination": destination,
    }


SHARING = bothy_mesh_share.Sharing(lambda: (INTERFACE, bool(STATE.get("connected"))), RADIO)


def start() -> None:
    load_messages()
    if MESH["problem"]:
        add_message("system", MESH["problem"], "bothy", system=True)
    if RADIO:
        threading.Thread(target=serial_worker, daemon=True, name="mesh-radio").start()
    elif MODE == "none":
        with LOCK:
            STATE.update({"connected": False, "serial": "none", "device_name": "No radio",
                          "error": "No radio set up (BOTHY_MESH=none)."})
    else:
        init_demo()
    threading.Thread(target=send_worker, daemon=True, name="mesh-send").start()
    if RADIO:
        threading.Thread(target=SHARING.run, args=(STOP_EVENT,), daemon=True, name="mesh-share").start()


def inbox() -> Dict[str, Any]:
    """BOTHY_MESH_BADGE_V1: when the last text messages from other radios came in (newest last, at most 99), for the
    new message count on the Mesh link in the top bar. Each browser counts the ones newer than the last it showed on
    the Mesh page. Only times: the messages themselves are on /api/messages. The demo's messages never count."""
    with LOCK:
        texts = [item["ts"] for item in MESSAGES if RADIO and item.get("direction") == "in" and not item.get("system")]
        return {"mode": MODE, "connected": bool(STATE.get("connected")), "texts": texts[-99:]}


def status() -> Dict[str, Any]:
    with LOCK:
        payload = dict(STATE)
        payload.update({
            "version": VERSION,
            "node_count": len(NODES),
            "message_count": len(MESSAGES),
            "queue_depth": SEND_QUEUE.qsize(),
            "queue_capacity": MAX_QUEUE,
            "serial_health": serial_health(),
            "retention": {"message_limit": MAX_MESSAGES, "persistent": STORE is not None and not STORE.problem,
                          "problem": STORE.problem if STORE is not None else "", "dedup_limit": MAX_DEDUP},
            "delivery_semantics": "sent: accepted by the local radio; relayed: another radio passed it on; delivered: "
                                  "confirmed by the radio it was for; unconfirmed: no confirmation, it may have arrived",
        })
        return payload


class Handler(BaseHTTPRequestHandler):
    server_version = "BothyMesh/2"

    def log_message(self, fmt: str, *args: Any) -> None:
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def reply(self, obj: Any, code: int = 200) -> None:
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def gateway_ok(self) -> bool:
        return bool(GATEWAY_MARKER) and self.client_address[0] in {"127.0.0.1", "::1"} and hmac.compare_digest(self.headers.get("X-Bothy-Gateway", ""), GATEWAY_MARKER)

    def read_json(self) -> Dict[str, Any]:
        try:
            length = int(self.headers.get("Content-Length", "0") or 0)
        except ValueError as exc:
            raise ValueError("invalid Content-Length") from exc
        if length < 0 or length > 4096:
            raise ValueError("request body is too large")
        raw = self.rfile.read(length).decode("utf-8", "replace") if length else "{}"
        value = json.loads(raw or "{}")
        if not isinstance(value, dict):
            raise ValueError("JSON body must be an object")
        return value

    def do_OPTIONS(self) -> None:
        self.reply({"ok": False, "error": "authenticated gateway required"}, 403)

    def do_HEAD(self) -> None:
        self.do_GET()

    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0]
        if path == "/api/status":
            self.reply(status())
        elif path == "/api/nodes":
            with LOCK:
                self.reply({"nodes": list(NODES.values())})
        elif path == "/api/messages":
            with LOCK:
                self.reply({"messages": list(MESSAGES)})
        elif path == "/api/inbox":
            self.reply(inbox())
        elif path == "/api/positions":
            # Where the radios are: only for the Settings gateway (nginx passes GET /api/mesh/ on without its token).
            if not self.gateway_ok():
                self.reply({"ok": False, "error": "authenticated gateway required"}, 403)
                return
            with LOCK:
                self.reply({"ok": True, "enabled": MODE != "none", "mode": MODE, "connected": bool(STATE.get("connected")),
                            "nodes": list(POSITIONS.values())})
        elif path == "/api/position-sharing":
            if not self.gateway_ok():
                self.reply({"ok": False, "error": "authenticated gateway required"}, 403)
                return
            self.reply(SHARING.status())
        else:
            self.reply({"error": "not found"}, 404)

    def do_POST(self) -> None:
        if not self.gateway_ok():
            self.reply({"ok": False, "error": "authenticated gateway required"}, 403)
            return
        try:
            payload = self.read_json()
        except (ValueError, json.JSONDecodeError) as exc:
            self.reply({"ok": False, "error": str(exc)}, 400)
            return
        path = self.path.split("?", 1)[0]
        if path == "/api/send":
            text = str(payload.get("text", "")).strip()
            if not text or len(text.encode("utf-8")) > 240:
                self.reply({"ok": False, "error": "message text must contain 1-240 UTF-8 bytes"}, 400)
                return
            try:
                channel = int(payload.get("channel", 0) or 0)
            except (TypeError, ValueError):
                self.reply({"ok": False, "error": "channel must be an integer"}, 400)
                return
            if not 0 <= channel <= 7:
                self.reply({"ok": False, "error": "channel must be between 0 and 7"}, 400)
                return
            try:
                result = queue_text(text, channel, str(payload.get("destination", "all")))
            except ValueError as exc:
                self.reply({"ok": False, "error": str(exc)}, 400)
                return
            self.reply(result, 202 if result.get("ok") else 503)
        elif path == "/api/position-sharing":
            try:
                SHARING.set(payload)
            except ValueError as exc:
                self.reply({"ok": False, "error": str(exc)}, 400)
                return
            except OSError as exc:
                self.reply({"ok": False, "error": f"the choice could not be saved: {exc.strerror or exc}"}, 500)
                return
            self.reply(SHARING.status())
        elif path == "/api/messages/clear":
            try:
                clear_messages()
            except (OSError, sqlite3.Error) as exc:
                self.reply({"ok": False, "error": f"the messages could not be deleted: {exc}"}, 500)
                return
            self.reply({"ok": True})
        elif path == "/api/reconnect":
            self.reply({"ok": True, "note": "use the Mesh Settings bridge restart for a hard reconnect"})
        else:
            self.reply({"error": "not found"}, 404)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=int(os.environ.get("MESH_API_PORT", "8093")))
    args = parser.parse_args()
    start()
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    server.daemon_threads = True
    print(f"Bothy Meshtastic API {VERSION} on {args.host}:{args.port} mode={MODE} serial={selected_serial_path()}")
    try:
        server.serve_forever()
    finally:
        STOP_EVENT.set()
        close_interface(INTERFACE)


if __name__ == "__main__":
    main()
