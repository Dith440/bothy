#!/usr/bin/env python3
"""Read-only battery monitor.

BOTHY_POWER in /etc/bothy/bothy.conf picks the battery (docs/hardware.md):

mcuzone-rp15   The McuZone RP15 21700 5V5A UPS. It exposes three INA219-compatible
               monitors on I2C bus 1. This program reads only the configuration,
               shunt-voltage and bus-voltage registers. It does not write INA219
               registers and it never controls or shuts down the device.
linux-battery  Any battery Linux reports in /sys/class/power_supply.
none           No battery: the top bar leaves the battery button out.
auto           The RP15 if it answers, then a Linux battery, and keeps looking for
               either while it finds nothing. A PC (no device tree) is never asked
               for the RP15: its I2C buses belong to the graphics card and memory.

Every driver writes the same status file, so nothing else depends on which one runs.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import signal
import statistics
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from collections.abc import Iterable, Mapping, MutableMapping
from typing import Any, Dict, Optional

sys.path.insert(0, "/usr/local/lib/bothy")
sys.path.insert(1, str(Path(__file__).resolve().parent.parent / "common"))
import bothy_hardware  # noqa: E402

VERSION = "1.1.0"
AUTO_RECHECK_SECONDS = 30.0
DEFAULT_CONFIG_PATH = Path("/etc/bothy-ups-monitor.json")
DEFAULT_STATE_PATH = Path("/run/bothy-ups-monitor/status.json")
EXPECTED_ADDRESSES = (0x40, 0x41, 0x44)

DEFAULT_CONFIG: Dict[str, Any] = {
    "i2c_bus": 1,
    "sample_count": 20,
    "sample_delay_ms": 25,
    "daemon_interval_seconds": 2.0,
    "state_max_age_seconds": 8.0,
    "channels": {
        "charge": {
            "address": "0x40",
            "label": "Battery charge path",
            "shunt_ohms": 0.009,
            "zero_offset_mv": -0.229,
            "deadband_amps": 0.08,
        },
        "output": {
            "address": "0x41",
            "label": "5V output",
            "shunt_ohms": 0.0045,
            "zero_offset_mv": 0.0,
            "deadband_amps": 0.05,
        },
        "discharge": {
            "address": "0x44",
            "label": "Battery discharge path",
            "shunt_ohms": 0.009,
            "zero_offset_mv": 0.0,
            "deadband_amps": 0.05,
        },
    },
    "battery": {
        "model": "2x Samsung INR21700-53G, 1S2P",
        "parallel_cells": 2,
        "minimum_capacity_ah_per_cell": 5.140,
        "rated_pack_capacity_ah": 10.280,
        "nominal_voltage": 3.63,
        "standard_full_voltage": 4.20,
        "board_cutoff_voltage": 2.70,
        "soc_curve": [
            [2.70, 0.0],
            [3.00, 1.0],
            [3.20, 3.0],
            [3.35, 7.0],
            [3.45, 12.0],
            [3.55, 20.0],
            [3.65, 35.0],
            [3.72, 50.0],
            [3.80, 65.0],
            [3.90, 78.0],
            [4.00, 88.0],
            [4.10, 96.0],
            [4.20, 100.0],
        ],
    },
    "calibration": {
        "status": "photo-derived-provisional",
        "note": (
            "R009 (9 milliohm) shunts inferred from the supplied PCB photo; "
            "the 5V output uses two equal shunts in parallel (4.5 milliohm effective)."
        ),
    },
}


class MonitorError(RuntimeError):
    """Raised for a clear, user-facing monitor failure."""


@dataclass(frozen=True)
class ChannelConfig:
    name: str
    label: str
    address: int
    shunt_ohms: float
    zero_offset_mv: float
    deadband_amps: float


class SMBusAdapter:
    """Small adapter so the hardware layer can be replaced in tests."""

    def __init__(self, bus_number: int):
        try:
            from smbus import SMBus  # type: ignore
        except ImportError:
            try:
                from smbus2 import SMBus  # type: ignore
            except ImportError as exc:
                raise MonitorError(
                    "Python SMBus support is missing. Install package python3-smbus."
                ) from exc
        try:
            self._bus = SMBus(bus_number)
        except (FileNotFoundError, PermissionError, OSError) as exc:
            raise MonitorError(f"Cannot open /dev/i2c-{bus_number}: {exc}") from exc

    def read_word(self, address: int, register: int) -> int:
        try:
            data = self._bus.read_i2c_block_data(address, register, 2)
        except OSError as exc:
            raise MonitorError(
                f"I2C read failed at 0x{address:02X}, register 0x{register:02X}: {exc}"
            ) from exc
        if len(data) != 2:
            raise MonitorError(
                f"I2C device 0x{address:02X} returned {len(data)} bytes, expected 2"
            )
        return (int(data[0]) << 8) | int(data[1])

    def close(self) -> None:
        self._bus.close()


def deep_merge(base: MutableMapping[str, Any], overlay: Mapping[str, Any]) -> MutableMapping[str, Any]:
    for key, value in overlay.items():
        if isinstance(value, Mapping) and isinstance(base.get(key), MutableMapping):
            deep_merge(base[key], value)  # type: ignore[index]
        else:
            base[key] = value
    return base


def load_config(path: Path = DEFAULT_CONFIG_PATH) -> Dict[str, Any]:
    config = json.loads(json.dumps(DEFAULT_CONFIG))
    if path.exists():
        try:
            overlay = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise MonitorError(f"Cannot read configuration {path}: {exc}") from exc
        if not isinstance(overlay, Mapping):
            raise MonitorError(f"Configuration {path} must contain a JSON object")
        deep_merge(config, overlay)
    validate_config(config)
    return config


def parse_address(value: Any) -> int:
    if isinstance(value, int):
        address = value
    elif isinstance(value, str):
        try:
            address = int(value, 0)
        except ValueError as exc:
            raise MonitorError(f"Invalid I2C address: {value!r}") from exc
    else:
        raise MonitorError(f"Invalid I2C address type: {type(value).__name__}")
    if not 0x03 <= address <= 0x77:
        raise MonitorError(f"I2C address out of range: 0x{address:02X}")
    return address


def validate_config(config: Mapping[str, Any]) -> None:
    try:
        bus_number = int(config["i2c_bus"])
        sample_count = int(config["sample_count"])
        sample_delay_ms = float(config["sample_delay_ms"])
        interval = float(config["daemon_interval_seconds"])
        channels = config["channels"]
        battery = config["battery"]
    except (KeyError, TypeError, ValueError) as exc:
        raise MonitorError(f"Invalid configuration: {exc}") from exc

    if bus_number < 0:
        raise MonitorError("i2c_bus must be zero or greater")
    if not 1 <= sample_count <= 500:
        raise MonitorError("sample_count must be between 1 and 500")
    if not 0 <= sample_delay_ms <= 1000:
        raise MonitorError("sample_delay_ms must be between 0 and 1000")
    if not 0.2 <= interval <= 3600:
        raise MonitorError("daemon_interval_seconds must be between 0.2 and 3600")
    if not isinstance(channels, Mapping):
        raise MonitorError("channels must be a JSON object")

    addresses = set()
    for name in ("charge", "output", "discharge"):
        item = channels.get(name)
        if not isinstance(item, Mapping):
            raise MonitorError(f"Missing channel configuration: {name}")
        address = parse_address(item.get("address"))
        addresses.add(address)
        try:
            shunt = float(item["shunt_ohms"])
            deadband = float(item.get("deadband_amps", 0.0))
        except (KeyError, TypeError, ValueError) as exc:
            raise MonitorError(f"Invalid channel {name}: {exc}") from exc
        if not 0.0001 <= shunt <= 1.0:
            raise MonitorError(f"Channel {name} shunt_ohms is implausible: {shunt}")
        if not 0 <= deadband <= 2.0:
            raise MonitorError(f"Channel {name} deadband_amps is implausible")

    if len(addresses) != 3:
        raise MonitorError("The three channels must use three different I2C addresses")
    if not isinstance(battery, Mapping):
        raise MonitorError("battery must be a JSON object")
    curve = battery.get("soc_curve")
    if not isinstance(curve, list) or len(curve) < 2:
        raise MonitorError("battery.soc_curve must have at least two points")


def channel_configs(config: Mapping[str, Any]) -> Dict[str, ChannelConfig]:
    result: Dict[str, ChannelConfig] = {}
    for name in ("charge", "output", "discharge"):
        item = config["channels"][name]
        result[name] = ChannelConfig(
            name=name,
            label=str(item.get("label", name)),
            address=parse_address(item["address"]),
            shunt_ohms=float(item["shunt_ohms"]),
            zero_offset_mv=float(item.get("zero_offset_mv", 0.0)),
            deadband_amps=float(item.get("deadband_amps", 0.0)),
        )
    return result


def signed_16(value: int) -> int:
    return value - 0x10000 if value & 0x8000 else value


def linear_soc(voltage: float, curve: Iterable[Iterable[float]]) -> float:
    points = sorted((float(point[0]), float(point[1])) for point in curve)
    if voltage <= points[0][0]:
        return max(0.0, min(100.0, points[0][1]))
    if voltage >= points[-1][0]:
        return max(0.0, min(100.0, points[-1][1]))
    for (v0, p0), (v1, p1) in zip(points, points[1:]):
        if v0 <= voltage <= v1:
            fraction = (voltage - v0) / (v1 - v0)
            return max(0.0, min(100.0, p0 + fraction * (p1 - p0)))
    return 0.0


def _round(value: float, digits: int = 4) -> float:
    return round(float(value), digits)


def read_snapshot(
    config: Mapping[str, Any],
    bus: Optional[Any] = None,
    include_raw: bool = False,
) -> Dict[str, Any]:
    channels = channel_configs(config)
    sample_count = int(config["sample_count"])
    delay = float(config["sample_delay_ms"]) / 1000.0
    owns_bus = bus is None
    if bus is None:
        bus = SMBusAdapter(int(config["i2c_bus"]))

    samples: Dict[str, Dict[str, list[float]]] = {
        name: {"bus_v": [], "shunt_mv": [], "config": [], "calibration": []}
        for name in channels
    }

    started = time.monotonic()
    try:
        # Read the channels interleaved. This makes input/output power comparisons
        # substantially more meaningful than reading each channel in a long block.
        for sample_index in range(sample_count):
            for name in ("charge", "output", "discharge"):
                channel = channels[name]
                config_register = bus.read_word(channel.address, 0x00)
                shunt_raw = signed_16(bus.read_word(channel.address, 0x01))
                bus_raw = bus.read_word(channel.address, 0x02)
                calibration_register = bus.read_word(channel.address, 0x05)

                samples[name]["config"].append(float(config_register))
                samples[name]["calibration"].append(float(calibration_register))
                samples[name]["shunt_mv"].append(shunt_raw * 0.01)
                samples[name]["bus_v"].append((bus_raw >> 3) * 0.004)
            if delay and sample_index + 1 < sample_count:
                time.sleep(delay)
    finally:
        if owns_bus:
            bus.close()

    measured: Dict[str, Any] = {}
    for name, channel in channels.items():
        bus_v_values = samples[name]["bus_v"]
        shunt_mv_values = samples[name]["shunt_mv"]
        bus_v = statistics.fmean(bus_v_values)
        raw_shunt_mv = statistics.fmean(shunt_mv_values)
        corrected_shunt_mv = raw_shunt_mv - channel.zero_offset_mv
        current_a = (corrected_shunt_mv / 1000.0) / channel.shunt_ohms
        if abs(current_a) < channel.deadband_amps:
            current_a = 0.0
        # These three board paths are expected to be positive in ordinary use.
        # Preserve a meaningful negative value if it exceeds the configured deadband.
        power_w = bus_v * current_a
        entry: Dict[str, Any] = {
            "label": channel.label,
            "address": f"0x{channel.address:02X}",
            "bus_voltage_v": _round(bus_v, 4),
            "shunt_voltage_mv": _round(raw_shunt_mv, 4),
            "corrected_shunt_voltage_mv": _round(corrected_shunt_mv, 4),
            "current_a": _round(current_a, 4),
            "power_w": _round(power_w, 4),
            "shunt_ohms": channel.shunt_ohms,
            "samples": sample_count,
            "range": {
                "bus_voltage_v_min": _round(min(bus_v_values), 4),
                "bus_voltage_v_max": _round(max(bus_v_values), 4),
                "shunt_voltage_mv_min": _round(min(shunt_mv_values), 4),
                "shunt_voltage_mv_max": _round(max(shunt_mv_values), 4),
            },
        }
        if include_raw:
            entry["raw"] = {
                "config_register": f"0x{int(samples[name]['config'][-1]):04X}",
                "calibration_register": f"0x{int(samples[name]['calibration'][-1]):04X}",
            }
        measured[name] = entry

    charge_a = max(0.0, float(measured["charge"]["current_a"]))
    discharge_a = max(0.0, float(measured["discharge"]["current_a"]))
    output_a = max(0.0, float(measured["output"]["current_a"]))
    charge_w = max(0.0, float(measured["charge"]["power_w"]))
    discharge_w = max(0.0, float(measured["discharge"]["power_w"]))
    output_w = max(0.0, float(measured["output"]["power_w"]))

    charger_present = charge_a >= 0.12
    net_battery_current_a = discharge_a - charge_a
    # The 0x40 channel remains at cell voltage even when its charge current is
    # zero, and is therefore the most useful voltage source for a rough SOC
    # estimate. The 0x44 value is retained separately because it is measured at
    # a different point in the converter path.
    battery_voltage_v = float(measured["charge"]["bus_voltage_v"])
    discharge_side_voltage_v = float(measured["discharge"]["bus_voltage_v"])
    # Use a common cell-voltage reference for net battery power. Channel power
    # fields still expose the INA219 bus voltage at each physical measurement
    # point.
    net_battery_power_w = battery_voltage_v * net_battery_current_a
    soc = linear_soc(battery_voltage_v, config["battery"]["soc_curve"])

    rated_capacity_ah = float(config["battery"]["rated_pack_capacity_ah"])
    nominal_voltage = float(config["battery"]["nominal_voltage"])
    rated_energy_wh = rated_capacity_ah * nominal_voltage
    remaining_energy_wh = rated_energy_wh * soc / 100.0

    runtime_hours: Optional[float] = None
    if not charger_present and net_battery_power_w > 0.5:
        runtime_hours = remaining_energy_wh / net_battery_power_w
        if not math.isfinite(runtime_hours) or runtime_hours > 240:
            runtime_hours = None

    if charger_present:
        if net_battery_current_a < -0.10:
            operating_state = "charging"
        elif net_battery_current_a > 0.10:
            operating_state = "external-power-net-discharging"
        else:
            operating_state = "external-power-balanced"
    else:
        operating_state = "on-battery"

    conversion_ratio: Optional[float] = None
    if not charger_present and discharge_w > 0.25:
        conversion_ratio = output_w / discharge_w

    now = datetime.now(timezone.utc)
    result: Dict[str, Any] = {
        "ok": True,
        "version": VERSION,
        "timestamp": now.isoformat(timespec="seconds"),
        "timestamp_epoch": time.time(),
        "sample_duration_seconds": _round(time.monotonic() - started, 3),
        "operating_state": operating_state,
        "charger_present": charger_present,
        "battery": {
            "model": str(config["battery"]["model"]),
            "voltage_v": _round(battery_voltage_v, 4),
            "discharge_side_voltage_v": _round(discharge_side_voltage_v, 4),
            "estimated_percent": _round(soc, 1),
            "rated_capacity_ah": rated_capacity_ah,
            "rated_energy_wh": _round(rated_energy_wh, 2),
            "estimated_remaining_wh": _round(remaining_energy_wh, 2),
            "net_current_a": _round(net_battery_current_a, 4),
            "net_power_w": _round(net_battery_power_w, 4),
            "estimated_runtime_hours": None if runtime_hours is None else _round(runtime_hours, 2),
        },
        "channels": measured,
        "diagnostics": {
            "output_to_battery_power_ratio": (
                None if conversion_ratio is None else _round(conversion_ratio, 3)
            ),
            "calibration_status": str(config["calibration"]["status"]),
            "calibration_note": str(config["calibration"]["note"]),
            "battery_path_voltage_delta_v": _round(
                discharge_side_voltage_v - battery_voltage_v, 4
            ),
            "charger_detection_note": (
                "Charger presence is inferred from measurable charge current; "
                "a connected charger at fully-tapered current may appear idle."
            ),
            "read_only": True,
        },
    }
    return result


def atomic_write_json(path: Path, payload: Mapping[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    data = json.dumps(payload, indent=2, sort_keys=True) + "\n"
    temporary.write_text(data, encoding="utf-8")
    os.chmod(temporary, 0o644)
    os.replace(temporary, path)


def read_state(path: Path, max_age: float) -> Dict[str, Any]:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise MonitorError(f"State file not found: {path}") from exc
    except (OSError, json.JSONDecodeError) as exc:
        raise MonitorError(f"Cannot read state file {path}: {exc}") from exc
    if not isinstance(payload, dict):
        raise MonitorError(f"State file {path} does not contain a JSON object")
    timestamp = payload.get("timestamp_epoch")
    if isinstance(timestamp, (int, float)):
        age = time.time() - float(timestamp)
        payload.setdefault("diagnostics", {})["state_age_seconds"] = _round(age, 2)
        payload["diagnostics"]["state_stale"] = age > max_age
    return payload


def format_runtime(hours: Optional[float]) -> str:
    if hours is None:
        return "--"
    total_minutes = max(0, int(round(hours * 60)))
    return f"{total_minutes // 60}h {total_minutes % 60:02d}m"


def format_text(payload: Mapping[str, Any]) -> str:
    if not payload.get("ok"):
        return f"BOTHY UPS MONITOR\nERROR: {payload.get('error', 'unknown error')}"

    battery = payload["battery"]
    channels = payload["channels"]
    diagnostics = payload["diagnostics"]
    state = str(payload["operating_state"]).replace("-", " ").upper()
    runtime = format_runtime(battery.get("estimated_runtime_hours"))
    if not channels:  # a battery without measuring channels (linux-battery)
        voltage = battery.get("voltage_v")
        return "\n".join([
            "BOTHY UPS MONITOR",
            "=" * 64,
            f"State              {state}",
            f"Battery            {battery['model']}",
            f"Charge             ~{battery['estimated_percent']:.1f}%   runtime {runtime}",
            f"Voltage            {'unknown' if voltage is None else format(voltage, '.3f') + ' V'}",
        ])
    lines = [
        "BOTHY UPS MONITOR",
        "=" * 64,
        f"State              {state}",
        (
            f"Battery            {battery['voltage_v']:>6.3f} V   "
            f"~{battery['estimated_percent']:>5.1f}%   runtime {runtime}"
        ),
        "",
        "Path                 Voltage     Current      Power      Shunt",
        "-------------------  ----------  -----------  ---------  ---------",
        (
            f"Charge  (0x40)     {channels['charge']['bus_voltage_v']:>7.3f} V  "
            f"{channels['charge']['current_a']:>8.3f} A  "
            f"{channels['charge']['power_w']:>7.3f} W  "
            f"{channels['charge']['shunt_ohms'] * 1000:>6.2f} mOhm"
        ),
        (
            f"Discharge (0x44)   {channels['discharge']['bus_voltage_v']:>7.3f} V  "
            f"{channels['discharge']['current_a']:>8.3f} A  "
            f"{channels['discharge']['power_w']:>7.3f} W  "
            f"{channels['discharge']['shunt_ohms'] * 1000:>6.2f} mOhm"
        ),
        (
            f"5V output (0x41)   {channels['output']['bus_voltage_v']:>7.3f} V  "
            f"{channels['output']['current_a']:>8.3f} A  "
            f"{channels['output']['power_w']:>7.3f} W  "
            f"{channels['output']['shunt_ohms'] * 1000:>6.2f} mOhm"
        ),
        "",
        (
            f"Net battery        {battery['net_current_a']:>8.3f} A  "
            f"{battery['net_power_w']:>7.3f} W"
        ),
    ]
    ratio = diagnostics.get("output_to_battery_power_ratio")
    if ratio is not None:
        lines.append(f"Power cross-check   output / battery = {float(ratio):.3f}")
    lines.extend(
        [
            f"Calibration         {diagnostics['calibration_status']}",
            f"Updated             {payload['timestamp']}",
            "",
            "Read-only monitor: no shutdown or UPS-control commands are enabled.",
        ]
    )
    return "\n".join(lines)


def linux_battery_snapshot() -> Dict[str, Any]:
    """The same status as read_snapshot(), from the first battery Linux reports."""
    batteries = [b for b in map(bothy_hardware.read_battery, bothy_hardware.battery_folders()) if b]
    if not batteries:
        raise MonitorError("Linux reports no battery with a charge level")
    battery = batteries[0]
    mains = bothy_hardware.mains_online()
    status = battery["status"]
    if status == "charging":
        operating_state, charger_present = "charging", True
    elif status in ("full", "not charging") or (mains and status != "discharging"):
        operating_state, charger_present = "external-power-balanced", True
    else:
        operating_state, charger_present = "on-battery", False

    percent = battery["percent"]
    power = battery["net_power_w"]
    full_wh = battery["full_energy_wh"]
    remaining_wh = None if full_wh is None else full_wh * percent / 100.0
    runtime_hours: Optional[float] = None
    if not charger_present:
        if battery["seconds_to_empty"]:
            runtime_hours = battery["seconds_to_empty"] / 3600.0
        elif remaining_wh is not None and power is not None and power > 0.5:
            runtime_hours = remaining_wh / power
        if runtime_hours is not None and (not math.isfinite(runtime_hours) or runtime_hours > 240):
            runtime_hours = None

    def rounded(value: Optional[float], digits: int) -> Optional[float]:
        return None if value is None else _round(value, digits)

    return {
        "ok": True,
        "version": VERSION,
        "driver": "linux-battery",
        "timestamp": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "timestamp_epoch": time.time(),
        "operating_state": operating_state,
        "charger_present": charger_present,
        "battery": {
            "model": battery["model"],
            "voltage_v": rounded(battery["voltage_v"], 4),
            "estimated_percent": _round(percent, 1),
            "rated_energy_wh": rounded(full_wh, 2),
            "capacity_wh": rounded(full_wh, 2),
            "estimated_remaining_wh": rounded(remaining_wh, 2),
            "net_current_a": rounded(battery["net_current_a"], 4),
            "net_power_w": rounded(power, 4),
            "estimated_runtime_hours": rounded(runtime_hours, 2),
        },
        "channels": {},
        # The names the battery API looks for (ups_widget_api.py best_semantic_numeric()).
        "net_battery": {"power_w": rounded(power, 4), "current_a": rounded(battery["net_current_a"], 4)},
        "diagnostics": {"read_only": True, "source": battery["name"]},
    }


def rp15_snapshot(config: Mapping[str, Any], include_raw: bool = False) -> Dict[str, Any]:
    return {**read_snapshot(config, include_raw=include_raw), "driver": "mcuzone-rp15"}


def choose_driver(config: Mapping[str, Any]) -> str:
    """The battery to read. With auto, only a battery that answers counts."""
    setting = bothy_hardware.power_setting()
    if setting != "auto":
        return setting
    if bothy_hardware.has_device_tree():
        try:
            rp15_snapshot(config)
            return "mcuzone-rp15"
        except Exception:  # no I2C, no board or a read error: all mean "not this one"
            pass
    return "linux-battery" if any(map(bothy_hardware.read_battery, bothy_hardware.battery_folders())) else "none"


def snapshot(driver: str, config: Mapping[str, Any], include_raw: bool = False) -> Dict[str, Any]:
    if driver == "mcuzone-rp15":
        return rp15_snapshot(config, include_raw)
    if driver == "linux-battery":
        return linux_battery_snapshot()
    raise MonitorError("No battery found")


def daemon_loop(config: Mapping[str, Any], state_path: Path) -> int:
    stop = False

    def request_stop(_signum: int, _frame: Any) -> None:
        nonlocal stop
        stop = True

    signal.signal(signal.SIGTERM, request_stop)
    signal.signal(signal.SIGINT, request_stop)
    interval = float(config["daemon_interval_seconds"])
    consecutive_errors = 0
    driver = choose_driver(config)
    checked = time.monotonic()

    while not stop:
        cycle_started = time.monotonic()
        # A UPS that wasn't ready at boot, or a battery plugged in later, is picked up.
        if driver == "none" and cycle_started - checked >= AUTO_RECHECK_SECONDS:
            driver, checked = choose_driver(config), cycle_started
        try:
            payload = snapshot(driver, config, include_raw=True)
            consecutive_errors = 0
        except Exception as exc:  # daemon must keep retrying after transient I2C errors
            consecutive_errors += 1
            payload = {
                "ok": False,
                "version": VERSION,
                "driver": driver,
                "timestamp": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "timestamp_epoch": time.time(),
                "error": str(exc),
                "consecutive_errors": consecutive_errors,
            }
        try:
            atomic_write_json(state_path, payload)
        except OSError as exc:
            print(f"Cannot write state file {state_path}: {exc}", file=sys.stderr, flush=True)
            return 1
        elapsed = time.monotonic() - cycle_started
        remaining = max(0.05, interval - elapsed)
        deadline = time.monotonic() + remaining
        while not stop and time.monotonic() < deadline:
            time.sleep(min(0.2, deadline - time.monotonic()))
    return 0


def obtain_payload(
    config: Mapping[str, Any],
    state_path: Path,
    direct: bool,
    include_raw: bool,
) -> Dict[str, Any]:
    if direct:
        return snapshot(choose_driver(config), config, include_raw)
    try:
        payload = read_state(state_path, float(config["state_max_age_seconds"]))
        if payload.get("diagnostics", {}).get("state_stale"):
            return snapshot(choose_driver(config), config, include_raw)
        return payload
    except MonitorError:
        return snapshot(choose_driver(config), config, include_raw)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Read-only battery monitor (McuZone RP15 UPS or a Linux battery)"
    )
    parser.add_argument("--json", action="store_true", help="print machine-readable JSON")
    parser.add_argument("--watch", action="store_true", help="refresh terminal output continuously")
    parser.add_argument("--direct", action="store_true", help="read I2C directly instead of service state")
    parser.add_argument("--raw", action="store_true", help="include raw INA219 register information")
    parser.add_argument("--daemon", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--config", type=Path, default=DEFAULT_CONFIG_PATH)
    parser.add_argument("--state-file", type=Path, default=DEFAULT_STATE_PATH)
    parser.add_argument("--version", action="version", version=f"%(prog)s {VERSION}")
    return parser


def main(argv: Optional[list[str]] = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        config = load_config(args.config)
        if args.daemon:
            return daemon_loop(config, args.state_file)
        if args.watch:
            while True:
                payload = obtain_payload(config, args.state_file, args.direct, args.raw)
                print("\033[2J\033[H" + (json.dumps(payload, indent=2) if args.json else format_text(payload)))
                time.sleep(1.0)
        payload = obtain_payload(config, args.state_file, args.direct, args.raw)
        if args.json:
            print(json.dumps(payload, indent=2, sort_keys=True))
        else:
            print(format_text(payload))
        return 0 if payload.get("ok") else 1
    except KeyboardInterrupt:
        return 130
    except MonitorError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1
    except (OSError, ValueError, KeyError, TypeError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
