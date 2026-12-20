"""Reads the messages aircraft send on 1090 MHz (ADS-B, Mode S extended squitter) for the Radio app.

rtl_adsb finds the messages and prints them as hex; this checks and reads them: who it is, where, how high, how fast.
Positions come in two halves (an "even" and an "odd" message) that are put together here (CPR decoding).
"""
from __future__ import annotations

import math
import time
from typing import Any

CHARS = "#ABCDEFGHIJKLMNOPQRSTUVWXYZ##### ###############0123456789######"
KEEP = 300          # seconds an aircraft stays in the list after its last message
PAIR = 10           # seconds between the two halves of a position
TRAIL = 60


def checksum(message: int) -> int:
    """CRC-24 of a 112-bit message; 0 when it arrived intact."""
    for bit in range(111, 23, -1):
        if message >> bit & 1:
            message ^= 0x1FFF409 << (bit - 24)
    return message & 0xFFFFFF


def zones(lat: float) -> int:
    """Number of longitude zones at a latitude (NL in the standard)."""
    lat = abs(lat)
    if lat < 1e-9:
        return 59
    if lat >= 87:
        return 2 if lat == 87 else 1
    return int(2 * math.pi / math.acos(1 - (1 - math.cos(math.pi / 30)) / math.cos(math.radians(lat)) ** 2))


def position(even: tuple[int, int], odd: tuple[int, int], odd_is_newer: bool) -> tuple[float, float] | None:
    """Latitude and longitude from both halves, or None when they don't belong together."""
    lat_e, lon_e, lat_o, lon_o = even[0] / 131072, even[1] / 131072, odd[0] / 131072, odd[1] / 131072
    j = math.floor(59 * lat_e - 60 * lat_o + 0.5)
    north_e = 6.0 * (j % 60 + lat_e)
    north_o = 360 / 59 * (j % 59 + lat_o)
    north_e -= 360 if north_e >= 270 else 0
    north_o -= 360 if north_o >= 270 else 0
    if zones(north_e) != zones(north_o):
        return None
    lat = north_o if odd_is_newer else north_e
    if not -90 <= lat <= 90:
        return None
    nl = zones(lat)
    n = max(nl - (1 if odd_is_newer else 0), 1)
    m = math.floor(lon_e * (nl - 1) - lon_o * nl + 0.5)
    lon = 360 / n * (m % n + (lon_o if odd_is_newer else lon_e))
    return round(lat, 5), round(lon - 360 if lon > 180 else lon, 5)


def altitude(code: int) -> int | None:
    """Feet from the 12-bit altitude field (25 ft steps; the old 100 ft code is rare and left out)."""
    if not code or not code & 0x10:
        return None
    return ((code & 0xFE0) >> 1 | code & 0xF) * 25 - 1000


class Aircraft:
    def __init__(self) -> None:
        self.planes: dict[str, dict[str, Any]] = {}
        self.messages = 0
        self.damaged = 0

    def add(self, line: str, now: float | None = None) -> bool:
        """One line from rtl_adsb, such as *8D4840D6202CC371C32CE0576098; True when it was a good message."""
        text = line.strip().strip("*;")
        if len(text) != 28:
            return False
        try:
            msg = int(text, 16)
        except ValueError:
            return False
        if msg >> 107 not in (17, 18) or checksum(msg):
            self.damaged += 1
            return False
        now = now or time.time()
        self.messages += 1
        icao = f"{msg >> 80 & 0xFFFFFF:06X}"
        plane = self.planes.setdefault(icao, {"icao": icao, "first": now, "count": 0, "trail": []})
        plane["seen"] = now
        plane["count"] += 1
        me = msg >> 24 & (1 << 56) - 1
        kind = me >> 51
        if 1 <= kind <= 4:
            name = "".join(CHARS[me >> shift & 63] for shift in range(42, -1, -6)).replace("#", "").strip()
            if name:
                plane["flight"] = name
        elif 9 <= kind <= 18 or 20 <= kind <= 22:
            if kind <= 18:
                feet = altitude(me >> 36 & 0xFFF)
                if feet is not None:
                    plane["alt"] = feet
            odd = me >> 34 & 1
            plane["odd" if odd else "even"] = ((me >> 17 & 0x1FFFF, me & 0x1FFFF), now)
            self._place(plane, bool(odd), now)
        elif 5 <= kind <= 8:
            plane["ground"] = True
        elif kind == 19:
            self._speed(plane, me)
        return True

    @staticmethod
    def _place(plane: dict[str, Any], odd_is_newer: bool, now: float) -> None:
        even, odd = plane.get("even"), plane.get("odd")
        if not even or not odd or abs(even[1] - odd[1]) > PAIR:
            return
        place = position(even[0], odd[0], odd_is_newer)
        if not place:
            return
        if "lat" in plane:
            # A jump no aircraft can make comes from two halves that don't belong together.
            hours = max(now - plane["placed"], 1) / 3600
            if distance(plane["lat"], plane["lon"], *place) > 2 + 1500 * hours:
                plane["jumps"] = plane.get("jumps", 0) + 1
                if plane["jumps"] < 3:
                    return
                plane["trail"].clear()
        plane.update(lat=place[0], lon=place[1], placed=now, jumps=0, ground=False)
        trail = plane["trail"]
        if not trail or now - trail[-1][2] >= 5:
            trail.append((place[0], place[1], now))
            del trail[:-TRAIL]

    @staticmethod
    def _speed(plane: dict[str, Any], me: int) -> None:
        sub = me >> 48 & 7
        if sub in (1, 2):
            scale = 4 if sub == 2 else 1
            east, north = me >> 32 & 0x3FF, me >> 21 & 0x3FF
            if east and north:
                vx = (east - 1) * scale * (-1 if me >> 42 & 1 else 1)
                vy = (north - 1) * scale * (-1 if me >> 31 & 1 else 1)
                plane["speed"] = round(math.hypot(vx, vy))
                plane["track"] = round(math.degrees(math.atan2(vx, vy)) % 360)
        elif sub in (3, 4):
            if me >> 42 & 1:
                plane["track"] = round((me >> 32 & 0x3FF) * 360 / 1024)
            air = me >> 21 & 0x3FF
            if air:
                plane["speed"] = (air - 1) * (4 if sub == 4 else 1)
        climb = me >> 10 & 0x1FF
        if climb:
            plane["climb"] = (climb - 1) * 64 * (-1 if me >> 19 & 1 else 1)

    def listing(self, now: float | None = None) -> list[dict[str, Any]]:
        now = now or time.time()
        for icao in [i for i, p in self.planes.items() if now - p["seen"] > KEEP]:
            del self.planes[icao]
        out = []
        for p in sorted(self.planes.values(), key=lambda p: p["first"]):
            one = {k: p[k] for k in ("icao", "flight", "alt", "speed", "track", "climb", "lat", "lon", "ground", "count") if k in p}
            one["age"] = round(now - p["seen"], 1)
            if "placed" in p:
                one["placeAge"] = round(now - p["placed"], 1)
            one["trail"] = [t[:2] for t in p["trail"]]
            out.append(one)
        return out


def distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Kilometres between two places."""
    a, b = math.radians(lat1), math.radians(lat2)
    h = math.sin((b - a) / 2) ** 2 + math.cos(a) * math.cos(b) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 12742 * math.asin(min(1, math.sqrt(h)))
