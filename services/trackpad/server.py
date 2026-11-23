#!/usr/bin/env python3
"""Local-only IQS550/Labwc settings helper for the Bothy Settings UI."""
from __future__ import annotations

import argparse
import json
import os
import signal
import sys
import tempfile
import time
import xml.etree.ElementTree as ET
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

DEFAULTS = {
    "pointer_speed": 0.0,
    "scroll_factor": 1.0,
    "natural_scroll": True,
}
# Written once when rc.xml has no trackpad entry yet (a fresh install keeps the system's own rc.xml):
# the values kiosk/config/rc.xml ships for the deck.
FIRST_PROFILE = {"pointer_speed": 0.0, "scroll_factor": 0.25, "natural_scroll": True}
DEVICE_NAME = "iqs550"


def local_name(tag: Any) -> str:
    if not isinstance(tag, str):
        return ""
    return tag.rsplit("}", 1)[-1]


def namespace_of(tag: str) -> str:
    if tag.startswith("{") and "}" in tag:
        return tag[1:].split("}", 1)[0]
    return ""


def qname(namespace: str, name: str) -> str:
    return f"{{{namespace}}}{name}" if namespace else name


def parser() -> ET.XMLParser:
    return ET.XMLParser(target=ET.TreeBuilder(insert_comments=True))


def ensure_config(config_path: Path) -> None:
    if config_path.exists():
        return
    config_path.parent.mkdir(parents=True, exist_ok=True)
    system_config = Path("/etc/xdg/labwc/rc.xml")
    if system_config.is_file():
        config_path.write_bytes(system_config.read_bytes())
    else:
        config_path.write_text(
            '<?xml version="1.0"?>\n<openbox_config xmlns="http://openbox.org/3.4/rc">\n</openbox_config>\n',
            encoding="utf-8",
        )


def load_tree(config_path: Path) -> tuple[ET.ElementTree, ET.Element, str]:
    ensure_config(config_path)
    try:
        tree = ET.parse(config_path, parser=parser())
    except ET.ParseError as exc:
        raise ValueError(f"Labwc configuration is not valid XML: {exc}") from exc
    root = tree.getroot()
    namespace = namespace_of(root.tag)
    if namespace:
        ET.register_namespace("", namespace)
    return tree, root, namespace


def child_text(element: ET.Element, name: str, default: str = "") -> str:
    for child in list(element):
        if local_name(child.tag) == name:
            return (child.text or "").strip()
    return default


def set_child_text(element: ET.Element, namespace: str, name: str, value: str) -> None:
    matches = [child for child in list(element) if local_name(child.tag) == name]
    child = matches[0] if matches else ET.SubElement(element, qname(namespace, name))
    child.text = value
    for duplicate in matches[1:]:
        element.remove(duplicate)


def profile_entries(root: ET.Element) -> list[tuple[ET.Element, ET.Element]]:
    entries: list[tuple[ET.Element, ET.Element]] = []
    for libinput in [node for node in root.iter() if local_name(node.tag) == "libinput"]:
        for device in list(libinput):
            if local_name(device.tag) == "device" and str(device.attrib.get("category", "")).strip() == DEVICE_NAME:
                entries.append((libinput, device))
    return entries


def settings_from_profile(profile: ET.Element | None) -> dict[str, Any]:
    values = dict(DEFAULTS)
    if profile is None:
        return values
    try:
        values["pointer_speed"] = float(child_text(profile, "pointerSpeed", "0"))
    except ValueError:
        pass
    try:
        values["scroll_factor"] = float(child_text(profile, "scrollFactor", "1"))
    except ValueError:
        pass
    values["natural_scroll"] = child_text(profile, "naturalScroll", "no").lower() in {"yes", "true", "on", "1"}
    return values


def read_settings(config_path: Path) -> tuple[dict[str, Any], bool]:
    _tree, root, _namespace = load_tree(config_path)
    entries = profile_entries(root)
    profile = entries[-1][1] if entries else None
    return settings_from_profile(profile), profile is not None


def state_file_default() -> Path:
    return Path.home() / ".local/state/bothy-trackpad-settings/original-profile.json"


def save_original_once(config_path: Path, state_path: Path, root: ET.Element) -> None:
    if state_path.exists():
        return
    entries = profile_entries(root)
    profile = entries[-1][1] if entries else None
    payload = {
        "schema": 1,
        "saved_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "config_path": str(config_path),
        "present": profile is not None,
        "profile_xml": ET.tostring(profile, encoding="unicode") if profile is not None else "",
    }
    state_path.parent.mkdir(parents=True, exist_ok=True)
    state_path.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def write_tree_atomic(tree: ET.ElementTree, config_path: Path) -> None:
    config_path.parent.mkdir(parents=True, exist_ok=True)
    mode = config_path.stat().st_mode & 0o777 if config_path.exists() else 0o644
    try:
        ET.indent(tree, space="  ")
    except AttributeError:
        pass
    fd, tmp_name = tempfile.mkstemp(prefix=".rc.xml.", dir=str(config_path.parent))
    os.close(fd)
    tmp_path = Path(tmp_name)
    try:
        tree.write(tmp_path, encoding="utf-8", xml_declaration=True)
        with tmp_path.open("ab") as handle:
            handle.write(b"\n")
        os.chmod(tmp_path, mode)
        os.replace(tmp_path, config_path)
    finally:
        if tmp_path.exists():
            tmp_path.unlink()


def validate_values(payload: dict[str, Any]) -> dict[str, Any]:
    try:
        pointer = float(payload.get("pointer_speed", DEFAULTS["pointer_speed"]))
        scroll = float(payload.get("scroll_factor", DEFAULTS["scroll_factor"]))
    except (TypeError, ValueError) as exc:
        raise ValueError("Pointer and scroll speeds must be numbers.") from exc
    natural = payload.get("natural_scroll", DEFAULTS["natural_scroll"])
    if not isinstance(natural, bool):
        raise ValueError("natural_scroll must be true or false.")
    if not -1.0 <= pointer <= 1.0:
        raise ValueError("pointer_speed must be between -1.0 and 1.0.")
    if not 0.1 <= scroll <= 5.0:
        raise ValueError("scroll_factor must be between 0.1 and 5.0.")
    return {
        "pointer_speed": round(pointer, 2),
        "scroll_factor": round(scroll, 2),
        "natural_scroll": natural,
    }


def update_settings(config_path: Path, state_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    values = validate_values(payload)
    tree, root, namespace = load_tree(config_path)
    save_original_once(config_path, state_path, root)
    entries = profile_entries(root)
    if entries:
        parent, profile = entries[-1]
        for duplicate_parent, duplicate in entries[:-1]:
            duplicate_parent.remove(duplicate)
    else:
        libinputs = [node for node in list(root) if local_name(node.tag) == "libinput"]
        parent = libinputs[0] if libinputs else ET.SubElement(root, qname(namespace, "libinput"))
        profile = ET.SubElement(parent, qname(namespace, "device"), {"category": DEVICE_NAME})
    set_child_text(profile, namespace, "pointerSpeed", f"{values['pointer_speed']:.2f}")
    set_child_text(profile, namespace, "scrollFactor", f"{values['scroll_factor']:.2f}")
    set_child_text(profile, namespace, "naturalScroll", "yes" if values["natural_scroll"] else "no")
    if not child_text(profile, "scrollMethod"):
        set_child_text(profile, namespace, "scrollMethod", "twofinger")
    if not child_text(profile, "tap"):
        set_child_text(profile, namespace, "tap", "yes")
    write_tree_atomic(tree, config_path)
    return values


def restore_original(config_path: Path, state_path: Path) -> bool:
    if not state_path.exists():
        return False
    saved = json.loads(state_path.read_text(encoding="utf-8"))
    tree, root, namespace = load_tree(config_path)
    for parent, profile in profile_entries(root):
        parent.remove(profile)
    if saved.get("present") and saved.get("profile_xml"):
        original = ET.fromstring(saved["profile_xml"])
        libinputs = [node for node in list(root) if local_name(node.tag) == "libinput"]
        parent = libinputs[0] if libinputs else ET.SubElement(root, qname(namespace, "libinput"))
        parent.append(original)
    for libinput in [node for node in list(root) if local_name(node.tag) == "libinput"]:
        if len(list(libinput)) == 0 and not (libinput.text or "").strip():
            root.remove(libinput)
    write_tree_atomic(tree, config_path)
    state_path.unlink(missing_ok=True)
    return True


def reload_labwc() -> bool:
    current_uid = os.getuid()
    reloaded = False
    proc = Path("/proc")
    for entry in proc.iterdir():
        if not entry.name.isdigit():
            continue
        try:
            if entry.stat().st_uid != current_uid:
                continue
            if (entry / "comm").read_text(encoding="utf-8").strip() != "labwc":
                continue
            os.kill(int(entry.name), signal.SIGHUP)
            reloaded = True
        except (FileNotFoundError, ProcessLookupError, PermissionError, OSError):
            continue
    return reloaded


def device_status() -> dict[str, Any]:
    """The IQS550 as the pointer sees it. bothy-trackpad-driver adds a touchpad of the same name next to
    the chip's own touch-screen node, so a touchpad entry wins."""
    found = [status for status in _devices() if status["found"]]
    touchpads = [status for status in found if status["touchpad"]]
    if touchpads or found:
        return (touchpads or found)[0]
    return {"found": False, "event": "", "properties": "", "touchpad": False}


def _devices():
    for event in sorted(Path("/sys/class/input").glob("event*")):
        try:
            name = (event / "device/name").read_text(encoding="utf-8").strip()
        except OSError:
            continue
        if name != DEVICE_NAME:
            continue
        try:
            properties_text = (event / "device/properties").read_text(encoding="utf-8").strip()
            properties = int(properties_text or "0", 16)
        except (OSError, ValueError):
            properties_text = ""
            properties = 0
        yield {
            "found": True,
            "event": event.name,
            "properties": properties_text,
            "touchpad": bool(properties & 0x1) and not bool(properties & 0x2),
        }


class Server(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True

    def __init__(self, address: tuple[str, int], handler: type[BaseHTTPRequestHandler], config_path: Path, state_path: Path):
        super().__init__(address, handler)
        self.config_path = config_path
        self.state_path = state_path


class Handler(BaseHTTPRequestHandler):
    server_version = "BothyTrackpadSettings/1.0"

    def log_message(self, fmt: str, *args: Any) -> None:
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def headers_common(self) -> None:
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Accept")
        self.send_header("Access-Control-Allow-Private-Network", "true")

    def send_json(self, status: int, payload: dict[str, Any]) -> None:
        body = (json.dumps(payload, sort_keys=True) + "\n").encode("utf-8")
        self.send_response(status)
        self.headers_common()
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self.headers_common()
        self.end_headers()

    def do_GET(self) -> None:
        if self.path.rstrip("/") not in {"", "/settings", "/health"}:
            self.send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Not found."})
            return
        try:
            settings, present = read_settings(self.server.config_path)  # type: ignore[attr-defined]
            self.send_json(HTTPStatus.OK, {
                "ok": True,
                "settings": settings,
                "profile_present": present,
                "device": device_status(),
                "config_path": str(self.server.config_path),  # type: ignore[attr-defined]
            })
        except (OSError, ValueError) as exc:
            self.send_json(HTTPStatus.CONFLICT, {"ok": False, "error": str(exc)})

    def do_POST(self) -> None:
        if self.path.rstrip("/") != "/settings":
            self.send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Not found."})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length < 1 or length > 4096:
                raise ValueError("Invalid request size.")
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            if not isinstance(payload, dict):
                raise ValueError("Request body must be a JSON object.")
            settings = update_settings(
                self.server.config_path,  # type: ignore[attr-defined]
                self.server.state_path,  # type: ignore[attr-defined]
                payload,
            )
            reloaded = reload_labwc()
            self.send_json(HTTPStatus.OK, {
                "ok": True,
                "settings": settings,
                "profile_present": True,
                "device": device_status(),
                "reloaded": reloaded,
            })
        except json.JSONDecodeError:
            self.send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "Invalid JSON."})
        except (OSError, ValueError) as exc:
            self.send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})


def ensure_profile(config_path: Path, state_path: Path) -> None:
    """Give the trackpad Bothy's settings (natural scrolling on) if rc.xml has none; never change a saved one."""
    try:
        _settings, present = read_settings(config_path)
        if present:
            return
        update_settings(config_path, state_path, FIRST_PROFILE)
        print(f"Added the trackpad settings to {config_path}; labwc reloaded: {reload_labwc()}", flush=True)
    except (OSError, ValueError, ET.ParseError) as exc:
        print(f"Could not add the trackpad settings to {config_path}: {exc}", flush=True)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", type=Path, default=Path.home() / ".config/labwc/rc.xml")
    ap.add_argument("--state", type=Path, default=state_file_default())
    ap.add_argument("--bind", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8788)
    ap.add_argument("--restore-original", action="store_true")
    ap.add_argument("--show", action="store_true")
    args = ap.parse_args()
    if args.restore_original:
        changed = restore_original(args.config, args.state)
        reloaded = reload_labwc() if changed else False
        print(json.dumps({"ok": True, "restored": changed, "reloaded": reloaded}))
        return 0
    if args.show:
        settings, present = read_settings(args.config)
        print(json.dumps({"ok": True, "settings": settings, "profile_present": present, "device": device_status()}, indent=2))
        return 0
    ensure_profile(args.config, args.state)
    server = Server((args.bind, args.port), Handler, args.config, args.state)
    print(f"Bothy trackpad settings listening on http://{args.bind}:{args.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
