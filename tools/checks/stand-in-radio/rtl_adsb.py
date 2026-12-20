"""Stands in for rtl_adsb: five aircraft around Alexanderplatz in Berlin."""
import math, sys, time
from adsb_encode import name, place, speed

PLANES = [(0x3C6586, "DLH4AB", 52.80, 13.10, 36000, 452, 118, 0), (0x4CA7B5, "RYR82KX", 52.31, 13.55, 4200, 190, 250, -900),
          (0x406A93, "BAW983", 52.62, 13.95, 11800, 310, 285, 1800), (0x3D2C4F, "DEABC", 52.48, 13.22, 1800, 96, 40, 0),
          (0x4B1815, "SWR96W", 52.05, 12.90, 24100, 405, 20, 600)]
began = time.time()
while True:
    t = time.time() - began
    for i, (icao, flight, lat, lon, feet, knots, track, climb) in enumerate(PLANES):
        km = knots * 1.852 * t / 3600
        la = lat + km * math.cos(math.radians(track)) / 111.2
        lo = lon + km * math.sin(math.radians(track)) / 111.2 / math.cos(math.radians(lat))
        ft = int(max(500, feet + climb * t / 60)) // 25 * 25
        for line in (name(icao, flight), place(icao, la, lo, ft, 0), place(icao, la, lo, ft, 1), speed(icao, knots, track, climb)):
            print(line)
    print("*8D4840D6202CC371C32CE0576099;")  # damaged on the way
    sys.stdout.flush()
    time.sleep(1)
