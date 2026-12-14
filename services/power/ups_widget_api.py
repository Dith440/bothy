#!/usr/bin/env python3
"""Loopback-only, read-only bridge for the Bothy UPS monitor.

v3.3 prefers the UPS monitor's own runtime estimate, selects the net-battery
power path deliberately, and infers an effective battery capacity automatically.
It never writes to or controls the UPS.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import shutil
import statistics
import subprocess
import threading
import time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Iterable, Mapping

VERSION = "3.3.1"
DEFAULT_RESERVE_PERCENT = 5.0
MAX_RUNTIME_MINUTES = 7 * 24 * 60.0
ANSI_RE = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")
DURATION_PART_RE = re.compile(
    r"(?P<value>\d+(?:\.\d+)?)\s*(?P<unit>days?|d|hours?|hrs?|hr|h|minutes?|mins?|min|m|seconds?|secs?|sec|s)\b",
    re.IGNORECASE,
)


def finite(value: object) -> float | None:
    try:
        number = float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def nested(mapping: Mapping[str, Any], path: str) -> object | None:
    value: object = mapping
    for part in path.split("."):
        if not isinstance(value, Mapping) or part not in value:
            return None
        value = value[part]
    return value


def first_numeric(mapping: Mapping[str, Any], paths: Iterable[str]) -> tuple[float | None, str | None]:
    for path in paths:
        value = finite(nested(mapping, path))
        if value is not None:
            return value, path
    return None, None


def walk_values(root: object, prefix: str = "") -> Iterable[tuple[str, str, object]]:
    stack: list[tuple[str, object]] = [(prefix, root)]
    seen = 0
    while stack and seen < 1600:
        current_path, value = stack.pop(0)
        seen += 1
        if isinstance(value, Mapping):
            for key, child in value.items():
                key_text = str(key)
                path = f"{current_path}.{key_text}" if current_path else key_text
                yield path, key_text, child
                if isinstance(child, (Mapping, list, tuple)):
                    stack.append((path, child))
        elif isinstance(value, (list, tuple)):
            for index, child in enumerate(value):
                path = f"{current_path}[{index}]"
                if isinstance(child, (Mapping, list, tuple)):
                    stack.append((path, child))


def parse_duration_minutes(value: object, unit_hint: str | None = None) -> float | None:
    number = finite(value)
    if number is not None:
        hint = (unit_hint or "").lower()
        if "millisecond" in hint or hint.endswith("_ms"):
            minutes = number / 60000.0
        elif "second" in hint or hint.endswith("_s") or hint.endswith("seconds"):
            minutes = number / 60.0
        elif "hour" in hint or hint.endswith("_h") or hint.endswith("hours"):
            minutes = number * 60.0
        else:
            minutes = number
        return minutes if 0 <= minutes <= MAX_RUNTIME_MINUTES else None

    text = str(value or "").strip().lower()
    if not text:
        return None
    # HH:MM or HH:MM:SS
    if re.fullmatch(r"\d{1,3}:\d{2}(?::\d{2})?", text):
        parts = [int(part) for part in text.split(":")]
        if len(parts) == 2:
            minutes = parts[0] * 60 + parts[1]
        else:
            minutes = parts[0] * 60 + parts[1] + parts[2] / 60.0
        return minutes if minutes <= MAX_RUNTIME_MINUTES else None

    total = 0.0
    found = False
    for match in DURATION_PART_RE.finditer(text):
        found = True
        amount = float(match.group("value"))
        unit = match.group("unit").lower()
        if unit.startswith("d"):
            total += amount * 1440.0
        elif unit.startswith("h"):
            total += amount * 60.0
        elif unit.startswith("s"):
            total += amount / 60.0
        else:
            total += amount
    if found and 0 <= total <= MAX_RUNTIME_MINUTES:
        return total
    return None


def runtime_from_mapping(raw: Mapping[str, Any]) -> tuple[float | None, str | None]:
    exact: tuple[tuple[str, str], ...] = (
        ("battery.runtime_seconds", "seconds"),
        ("battery.runtime_s", "seconds"),
        ("battery.remaining_seconds", "seconds"),
        ("battery.time_remaining_seconds", "seconds"),
        ("battery.runtime_minutes", "minutes"),
        ("battery.remaining_minutes", "minutes"),
        ("battery.time_remaining_minutes", "minutes"),
        ("battery.runtime_hours", "hours"),
        ("battery.remaining_hours", "hours"),
        ("battery.time_remaining_hours", "hours"),
        ("battery.runtime", "runtime"),
        ("battery.time_remaining", "runtime"),
        ("runtime_seconds", "seconds"),
        ("runtime_minutes", "minutes"),
        ("runtime_hours", "hours"),
        ("runtime", "runtime"),
        ("estimated_runtime_seconds", "seconds"),
        ("estimated_runtime_minutes", "minutes"),
        ("estimated_runtime_hours", "hours"),
        ("estimated_runtime", "runtime"),
        ("time_remaining", "runtime"),
    )
    for path, hint in exact:
        value = nested(raw, path)
        minutes = parse_duration_minutes(value, hint)
        if minutes is not None:
            return minutes, path

    aliases = {
        "runtime", "runtime_s", "runtime_seconds", "runtime_minutes", "runtime_hours",
        "estimated_runtime", "estimated_runtime_s", "estimated_runtime_seconds",
        "estimated_runtime_minutes", "estimated_runtime_hours", "time_remaining",
        "time_remaining_s", "time_remaining_seconds", "time_remaining_minutes",
        "remaining_runtime", "remaining_seconds", "remaining_minutes", "remaining_hours",
    }
    for path, key, value in walk_values(raw):
        normalized = key.lower().replace("-", "_").replace(" ", "_")
        if normalized not in aliases:
            continue
        if any(token in path.lower() for token in ("reserve", "history", "capacity")):
            continue
        minutes = parse_duration_minutes(value, normalized)
        if minutes is not None:
            return minutes, path
    return None, None


def score_power_path(path: str, external: bool) -> int:
    normalized = path.lower().replace("-", "_").replace(" ", "_")
    tokens = set(re.split(r"[^a-z0-9]+", normalized))
    score = 0
    if "net_battery" in normalized or ("net" in tokens and "battery" in tokens):
        score += 150
    if "battery" in tokens:
        score += 35
    is_discharge = "discharge" in normalized or "discharging" in normalized
    is_charge = ("charge" in tokens or "charging" in tokens) and not is_discharge
    if is_discharge:
        score += 110 if not external else -80
    if is_charge:
        score += 110 if external else -120
    if "output" in tokens or "5v" in normalized or "load" in tokens:
        score -= 45
    if normalized.endswith("power_w") or normalized.endswith("current_a"):
        score += 15
    if "instant" in tokens:
        score -= 2
    return score


def best_semantic_numeric(raw: Mapping[str, Any], kind: str, external: bool) -> tuple[float | None, str | None, int]:
    if kind == "power":
        aliases = {"power_w", "power_watts", "watts", "power"}
        milli_aliases = {"power_mw", "milliwatts"}
    else:
        aliases = {"current_a", "current_amps", "amps", "current"}
        milli_aliases = {"current_ma", "milliamps", "milliamperes"}
    candidates: list[tuple[int, float, str]] = []
    for path, key, value in walk_values(raw):
        normalized_key = key.lower().replace("-", "_").replace(" ", "_")
        number = finite(value)
        if number is None:
            continue
        scale = 1.0
        if normalized_key in milli_aliases:
            scale = 0.001
        elif normalized_key not in aliases:
            continue
        number *= scale
        score = score_power_path(path, external)
        candidates.append((score, number, path if scale == 1.0 else f"scaled:{path}"))
    if not candidates:
        return None, None, -999
    score, number, path = max(candidates, key=lambda item: item[0])
    return number, path, score


def parse_cli_snapshot(text: str) -> dict[str, object]:
    clean = ANSI_RE.sub("", text.replace("\r", "\n"))
    result: dict[str, object] = {}
    runtime_match = re.search(r"\bBattery\b[^\n]*\bruntime\s+([^\n]+)", clean, re.IGNORECASE)
    if runtime_match:
        runtime = parse_duration_minutes(runtime_match.group(1), "runtime")
        if runtime is not None:
            result["runtime_minutes"] = runtime
            result["runtime_source"] = "cli:battery-runtime"

    net_match = re.search(
        r"^\s*Net\s+battery\s+([+-]?\d+(?:\.\d+)?)\s*A\s+([+-]?\d+(?:\.\d+)?)\s*W\s*$",
        clean,
        re.IGNORECASE | re.MULTILINE,
    )
    if net_match:
        result["current_a"] = abs(float(net_match.group(1)))
        result["power_w"] = abs(float(net_match.group(2)))
        result["current_source"] = "cli:net-battery"
        result["power_source"] = "cli:net-battery"
        result["power_score"] = 200

    if "power_w" not in result:
        path_name = "Charge" if re.search(r"State\s+.*(?:EXTERNAL|CHARG|AC)", clean, re.IGNORECASE) else "Discharge"
        path_match = re.search(
            rf"^\s*{path_name}[^\n]*?([+-]?\d+(?:\.\d+)?)\s*A\s+([+-]?\d+(?:\.\d+)?)\s*W",
            clean,
            re.IGNORECASE | re.MULTILINE,
        )
        if path_match:
            result["current_a"] = abs(float(path_match.group(1)))
            result["power_w"] = abs(float(path_match.group(2)))
            result["current_source"] = f"cli:{path_name.lower()}"
            result["power_source"] = f"cli:{path_name.lower()}"
            result["power_score"] = 120
    return result


class RuntimeEstimator:
    def __init__(
        self,
        configured_capacity_wh: float,
        reserve_percent: float,
        cli_path: str | None,
        prefer_monitor_runtime: bool,
    ) -> None:
        self.configured_capacity_wh = configured_capacity_wh if configured_capacity_wh > 0 else 0.0
        self.reserve_percent = min(25.0, max(0.0, reserve_percent))
        self.cli_path = cli_path
        self.prefer_monitor_runtime = prefer_monitor_runtime
        self.lock = threading.Lock()
        self.ema_power_w: float | None = None
        self.ema_current_a: float | None = None
        self.last_epoch: float | None = None
        self.last_external: bool | None = None
        self.capacity_samples: deque[float] = deque(maxlen=31)
        self.inferred_capacity_wh: float | None = None
        self.cli_cache_at = 0.0
        self.cli_cache: dict[str, object] = {}

    def _cli_snapshot(self) -> dict[str, object]:
        if not self.cli_path:
            return {}
        now = time.monotonic()
        if now - self.cli_cache_at < 4.0:
            return dict(self.cli_cache)
        output = ""
        for args, timeout in (((self.cli_path,), 2.0), ((self.cli_path, "--watch"), 1.4)):
            try:
                completed = subprocess.run(
                    args,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    text=True,
                    timeout=timeout,
                    check=False,
                    env={**os.environ, "TERM": "dumb", "NO_COLOR": "1"},
                )
                output = completed.stdout or ""
            except subprocess.TimeoutExpired as exc:
                partial = exc.stdout or ""
                if isinstance(partial, bytes):
                    partial = partial.decode("utf-8", errors="replace")
                output = str(partial)
            except OSError:
                output = ""
            parsed = parse_cli_snapshot(output)
            if parsed:
                self.cli_cache = parsed
                self.cli_cache_at = now
                return dict(parsed)
        self.cli_cache = {}
        self.cli_cache_at = now
        return {}

    def _extract_power(self, raw: Mapping[str, Any], voltage: float, external: bool) -> dict[str, object]:
        power, power_source, power_score = best_semantic_numeric(raw, "power", external)
        current, current_source, current_score = best_semantic_numeric(raw, "current", external)

        # The JSON schema may be minimal. The installed monitor CLI prints an
        # explicit "Net battery" line and is used as a read-only fallback.
        if power is None or current is None or max(power_score, current_score) < 80:
            cli = self._cli_snapshot()
            cli_score = int(finite(cli.get("power_score")) or -999)
            if (power is None or cli_score > power_score) and finite(cli.get("power_w")) is not None:
                power = finite(cli.get("power_w"))
                power_source = str(cli.get("power_source") or "cli")
                power_score = cli_score
            if (current is None or cli_score > current_score) and finite(cli.get("current_a")) is not None:
                current = finite(cli.get("current_a"))
                current_source = str(cli.get("current_source") or "cli")
                current_score = cli_score

        derived = False
        if power is None and current is not None and voltage > 0:
            power = current * voltage
            power_source = f"derived:{current_source or 'current'}*battery.voltage_v"
            power_score = current_score - 5
            derived = True
        if current is None and power is not None and voltage > 0:
            current = power / voltage
            current_source = f"derived:{power_source or 'power'}/battery.voltage_v"
            current_score = power_score - 5
            derived = True

        if current is not None and abs(current) > 20.0:
            current, current_source, current_score = None, None, -999
        if power is not None and abs(power) > 120.0:
            power, power_source, power_score = None, None, -999

        return {
            "current_a_raw": abs(current) if current is not None else None,
            "power_w_raw": abs(power) if power is not None else None,
            "current_source": current_source,
            "power_source": power_source,
            "current_score": current_score,
            "power_score": power_score,
            "derived": derived,
        }

    def _monitor_runtime(self, raw: Mapping[str, Any]) -> tuple[float | None, str | None]:
        minutes, source = runtime_from_mapping(raw)
        if minutes is not None:
            return minutes, f"monitor:{source}"
        # Bothy's own monitor says "no estimate" with an empty value (on the charger, for example). Its command
        # prints the same status file, so it can't know more: don't start it for every request of the top bar.
        battery = raw.get("battery")
        if isinstance(battery, Mapping) and "estimated_runtime_hours" in battery:
            return None, None
        cli = self._cli_snapshot()
        minutes = finite(cli.get("runtime_minutes"))
        if minutes is not None and 0 <= minutes <= MAX_RUNTIME_MINUTES:
            return minutes, str(cli.get("runtime_source") or "cli:runtime")
        return None, None

    def _explicit_capacity_from_raw(self, raw: Mapping[str, Any]) -> tuple[float, str]:
        wh, source = first_numeric(raw, (
            "battery.capacity_wh", "battery.nominal_capacity_wh", "battery.energy_wh",
            "capacity_wh", "nominal_capacity_wh", "pack_capacity_wh", "energy_wh",
        ))
        if wh is not None and 0.5 <= wh <= 500.0:
            return wh, f"monitor:{source}"
        ah, ah_source = first_numeric(raw, (
            "battery.capacity_ah", "battery.nominal_capacity_ah", "capacity_ah", "nominal_capacity_ah",
        ))
        mah, mah_source = first_numeric(raw, (
            "battery.capacity_mah", "battery.nominal_capacity_mah", "capacity_mah", "nominal_capacity_mah",
        ))
        nominal_v, v_source = first_numeric(raw, (
            "battery.nominal_voltage_v", "nominal_voltage_v", "pack_nominal_voltage_v",
        ))
        if ah is None and mah is not None:
            ah = mah / 1000.0
            ah_source = mah_source
        if ah is not None and nominal_v is not None:
            candidate = ah * nominal_v
            if 0.5 <= candidate <= 500.0:
                return candidate, f"monitor:{ah_source}+{v_source}"
        return 0.0, "none"

    def _update_ema(self, power_w: float | None, current_a: float | None, external: bool, epoch: float) -> None:
        if self.last_epoch is not None and epoch <= self.last_epoch:
            return
        state_changed = self.last_external is not None and external != self.last_external
        alpha = 0.32
        if state_changed:
            self.ema_power_w = None
            self.ema_current_a = None
        if power_w is not None:
            self.ema_power_w = power_w if self.ema_power_w is None or state_changed else alpha * power_w + (1 - alpha) * self.ema_power_w
        if current_a is not None:
            self.ema_current_a = current_a if self.ema_current_a is None or state_changed else alpha * current_a + (1 - alpha) * self.ema_current_a
        self.last_epoch = epoch
        self.last_external = external

    def _learn_capacity(self, runtime_minutes: float | None, power_w: float | None, percent: float, external: bool) -> None:
        if external or runtime_minutes is None or power_w is None or power_w < 0.15:
            return
        usable_fraction = (percent - self.reserve_percent) / 100.0
        if usable_fraction < 0.08 or runtime_minutes < 2.0:
            return
        candidate = (runtime_minutes / 60.0) * power_w / usable_fraction
        if not 0.5 <= candidate <= 500.0:
            return
        self.capacity_samples.append(candidate)
        median = statistics.median(self.capacity_samples)
        if self.inferred_capacity_wh is None:
            self.inferred_capacity_wh = median
        else:
            self.inferred_capacity_wh = 0.18 * median + 0.82 * self.inferred_capacity_wh

    def process(
        self,
        raw: Mapping[str, Any],
        voltage: float,
        percent: float,
        epoch: float,
        external: bool,
    ) -> tuple[dict[str, object], dict[str, object]]:
        with self.lock:
            extracted = self._extract_power(raw, voltage, external)
            current_raw = finite(extracted["current_a_raw"])
            power_raw = finite(extracted["power_w_raw"])
            self._update_ema(power_raw, current_raw, external, epoch)
            smoothed_power = self.ema_power_w
            smoothed_current = self.ema_current_a
            monitor_runtime, monitor_runtime_source = self._monitor_runtime(raw)
            self._learn_capacity(monitor_runtime, smoothed_power, percent, external)

            explicit_capacity, explicit_source = self._explicit_capacity_from_raw(raw)
            if self.configured_capacity_wh > 0:
                fallback_capacity = self.configured_capacity_wh
                fallback_source = "configured"
            elif explicit_capacity > 0:
                fallback_capacity = explicit_capacity
                fallback_source = explicit_source
            elif self.inferred_capacity_wh is not None:
                fallback_capacity = self.inferred_capacity_wh
                fallback_source = "auto:monitor-runtime+net-battery-power"
            else:
                fallback_capacity = 0.0
                fallback_source = "none"

            runtime_minutes: float | None = None
            method = "none"
            reason = "unavailable"
            runtime_source: str | None = None
            if external:
                reason = "external_power"
            elif percent <= self.reserve_percent:
                runtime_minutes = 0.0
                method = "reserve"
                reason = "ready"
                runtime_source = "reserve"
            elif self.prefer_monitor_runtime and monitor_runtime is not None:
                runtime_minutes = monitor_runtime
                method = "monitor"
                reason = "ready"
                runtime_source = monitor_runtime_source
            elif smoothed_power is not None and smoothed_power >= 0.15 and fallback_capacity > 0:
                remaining_wh = fallback_capacity * max(0.0, percent - self.reserve_percent) / 100.0
                runtime_minutes = min(MAX_RUNTIME_MINUTES, (remaining_wh / smoothed_power) * 60.0)
                method = "auto_capacity" if fallback_source.startswith("auto:") else "capacity"
                reason = "ready"
                runtime_source = fallback_source
            elif monitor_runtime is not None:
                runtime_minutes = monitor_runtime
                method = "monitor"
                reason = "ready"
                runtime_source = monitor_runtime_source
            elif smoothed_power is None or smoothed_power < 0.15:
                reason = "power_unavailable"
            else:
                reason = "calibrating"

            power_payload: dict[str, object] = {
                "available": smoothed_power is not None or smoothed_current is not None,
                "current_a": round(smoothed_current, 4) if smoothed_current is not None else None,
                "power_w": round(smoothed_power, 3) if smoothed_power is not None else None,
                "instant_current_a": round(current_raw, 4) if current_raw is not None else None,
                "instant_power_w": round(power_raw, 3) if power_raw is not None else None,
                "current_source": extracted["current_source"],
                "power_source": extracted["power_source"],
                "derived": bool(extracted["derived"]),
                "provisional": True,
            }
            runtime_payload: dict[str, object] = {
                "available": runtime_minutes is not None and reason == "ready",
                "minutes": round(runtime_minutes, 1) if runtime_minutes is not None else None,
                "method": method,
                "reason": reason,
                "source": runtime_source,
                "monitor_minutes": round(monitor_runtime, 1) if monitor_runtime is not None else None,
                "capacity_wh": round(fallback_capacity, 3) if fallback_capacity > 0 else None,
                "capacity_source": fallback_source,
                "auto_capacity_wh": round(self.inferred_capacity_wh, 3) if self.inferred_capacity_wh is not None else None,
                "reserve_percent": self.reserve_percent,
                "provisional": True,
            }
            return power_payload, runtime_payload


class Handler(BaseHTTPRequestHandler):
    server_version = "BothyUPSBridge/3.3"

    def handle(self) -> None:
        try:
            super().handle()
        except (BrokenPipeError, ConnectionResetError):
            # Navigating away can close a polling connection before its reply.
            self.close_connection = True

    def log_message(self, fmt: str, *args: object) -> None:
        return

    def send_common(self, status: int, length: int) -> None:
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Accept, Content-Type")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()

    def payload(self) -> tuple[int, dict[str, object]]:
        source: Path = self.server.source  # type: ignore[attr-defined]
        estimator: RuntimeEstimator = self.server.estimator  # type: ignore[attr-defined]
        driver = None
        try:
            raw = json.loads(source.read_text(encoding="utf-8"))
            if not isinstance(raw, Mapping):
                raise ValueError("monitor JSON is not an object")
            driver = raw.get("driver") if isinstance(raw.get("driver"), str) else None
            battery = raw.get("battery") if isinstance(raw.get("battery"), Mapping) else {}
            voltage = finite(battery.get("voltage_v", battery.get("voltage")))
            percent = finite(battery.get("estimated_percent", battery.get("percent")))
            epoch = finite(raw.get("timestamp_epoch", raw.get("updated_epoch", time.time())))
            if raw.get("ok") is not True:
                raise ValueError("monitor reports not ok")
            if percent is None or not 0.0 <= percent <= 100.0:
                raise ValueError("battery percent out of range")
            # The RP15 is one cell, so anything else is a bad reading. A Linux battery can be
            # a pack of several cells, and some drivers report no voltage at all.
            pack = raw.get("driver") == "linux-battery"
            if voltage is None and not pack:
                raise ValueError("battery voltage out of range")
            if voltage is not None and not 2.0 < voltage < (60.0 if pack else 5.5):
                raise ValueError("battery voltage out of range")
            if epoch is None:
                raise ValueError("monitor timestamp unavailable")
            external = raw.get("charger_present") is True
            power, runtime = estimator.process(raw, voltage or 0.0, percent, epoch, external)
            return 200, {
                "ok": True,
                "version": VERSION,
                "timestamp_epoch": epoch,
                "charger_present": external,
                "battery": {
                    "voltage_v": voltage,
                    "estimated_percent": percent,
                },
                "power": power,
                "runtime": runtime,
            }
        except Exception as exc:
            if driver == "none":  # no battery is a fact about the device, not a failure: 200, no console error
                return 200, {"ok": False, "version": VERSION, "driver": "none", "error": "No battery on this device"}
            return 503, {
                "ok": False,
                "version": VERSION,
                "error": "UPS status unavailable",
                "detail": str(exc)[:160],
                # "none": this device has no battery (BOTHY_POWER=none, or auto found none), so the
                # top bar leaves the battery button out instead of showing it as unavailable.
                "driver": driver,
            }

    def do_OPTIONS(self) -> None:
        self.send_common(204, 0)

    def do_HEAD(self) -> None:
        path = self.path.split("?", 1)[0]
        if path == "/health":
            body = json.dumps({"ok": True, "service": "bothy-ups-widget-v3-api", "version": VERSION}, separators=(",", ":")).encode()
            self.send_common(200, len(body))
            return
        if path != "/status.json":
            self.send_common(404, 0)
            return
        status, payload = self.payload()
        body = json.dumps(payload, separators=(",", ":")).encode()
        self.send_common(status, len(body))

    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0]
        if path == "/health":
            estimator: RuntimeEstimator = self.server.estimator  # type: ignore[attr-defined]
            status, payload = 200, {
                "ok": True,
                "service": "bothy-ups-widget-v3-api",
                "version": VERSION,
                "configured_capacity_wh": estimator.configured_capacity_wh or None,
                "auto_capacity_wh": round(estimator.inferred_capacity_wh, 3) if estimator.inferred_capacity_wh is not None else None,
                "reserve_percent": estimator.reserve_percent,
                "prefer_monitor_runtime": estimator.prefer_monitor_runtime,
                "cli_path": estimator.cli_path,
            }
        elif path == "/status.json":
            status, payload = self.payload()
        else:
            status, payload = 404, {"ok": False, "error": "not found"}
        body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        self.send_common(status, len(body))
        self.wfile.write(body)


def env_bool(name: str, default: bool) -> bool:
    value = str(os.environ.get(name, "1" if default else "0")).strip().lower()
    return value not in {"0", "false", "no", "off"}


def resolve_cli(value: str) -> str | None:
    value = value.strip()
    if not value or value.lower() in {"none", "off", "disabled"}:
        return None
    if value.lower() == "auto":
        return shutil.which("bothy-ups")
    path = shutil.which(value) if "/" not in value else value
    return path if path and os.path.isfile(path) and os.access(path, os.X_OK) else None


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=18788)
    parser.add_argument("--source", type=Path, default=Path("/run/bothy-ups-monitor/status.json"))
    parser.add_argument("--capacity-wh", type=float, default=finite(os.environ.get("BATTERY_CAPACITY_WH")) or 0.0)
    parser.add_argument("--reserve-percent", type=float, default=finite(os.environ.get("RUNTIME_RESERVE_PERCENT")) or DEFAULT_RESERVE_PERCENT)
    parser.add_argument("--cli", default=os.environ.get("UPS_MONITOR_CLI", "auto"))
    parser.add_argument("--prefer-monitor-runtime", action=argparse.BooleanOptionalAction, default=env_bool("PREFER_MONITOR_RUNTIME", True))
    args = parser.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    server.source = args.source  # type: ignore[attr-defined]
    server.estimator = RuntimeEstimator(
        args.capacity_wh,
        args.reserve_percent,
        resolve_cli(args.cli),
        args.prefer_monitor_runtime,
    )  # type: ignore[attr-defined]
    server.serve_forever()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
