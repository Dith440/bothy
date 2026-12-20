"""Makes ADS-B messages, the other way round from services/sdr/sdr_adsb.py, for tests and the stand-in."""
import math


def crc(message):
    for bit in range(111, 23, -1):
        if message >> bit & 1:
            message ^= 0x1FFF409 << (bit - 24)
    return message & 0xFFFFFF


def frame(icao, me):
    msg = (17 << 3 | 5) << 104 | icao << 80 | me << 24
    return f"*{msg | crc(msg):028X};"


def zones(lat):
    return 59 if abs(lat) < 1e-9 else int(2 * math.pi / math.acos(1 - (1 - math.cos(math.pi / 30)) / math.cos(math.radians(lat)) ** 2))


def place(icao, lat, lon, feet, odd):
    dlat = 360 / (60 - odd)
    yz = math.floor(131072 * (lat % dlat) / dlat + .5)
    rlat = dlat * (yz / 131072 + math.floor(lat / dlat))
    dlon = 360 / max(zones(rlat) - odd, 1)
    xz = math.floor(131072 * (lon % dlon) / dlon + .5)
    n = (feet + 1000) // 25
    alt = (n & 0x7F0) << 1 | 0x10 | n & 0xF
    return frame(icao, 11 << 51 | alt << 36 | odd << 34 | (yz & 0x1FFFF) << 17 | xz & 0x1FFFF)


def name(icao, text):
    chars = "#ABCDEFGHIJKLMNOPQRSTUVWXYZ##### ###############0123456789######"
    me = 4 << 51
    for i, c in enumerate(text.ljust(8)):
        me |= chars.index(c) << (42 - 6 * i)
    return frame(icao, me)


def speed(icao, knots, track, climb=0):
    vx, vy = round(knots * math.sin(math.radians(track))), round(knots * math.cos(math.radians(track)))
    me = 19 << 51 | 1 << 48 | (vx < 0) << 42 | (abs(vx) + 1) << 32 | (vy < 0) << 31 | (abs(vy) + 1) << 21
    return frame(icao, me | (climb < 0) << 19 | (abs(climb) // 64 + 1) << 10)
