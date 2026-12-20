"""Stands in for rtl_power: a noise floor with a few signals."""
import argparse, math, random, time
a = argparse.ArgumentParser()
for n in "figc":
    a.add_argument("-" + n)
a.add_argument("-1", dest="one", action="store_true")
a.add_argument("file")
a = a.parse_args()
low, high, step = (float(v) for v in a.f.split(":"))
signals = {89.2e6: 22, 93.0e6: 34, 98.4e6: 15, 104.7e6: 28, 145.5e6: 18, 433.92e6: 25, 868.3e6: 20, 1090e6: 14, 6.075e6: 30, 225.6e6: 24}
hop, at = 2e6, low
while at < high:
    top = min(high, at + hop)
    n = max(1, math.ceil((top - at) / step))
    w = (top - at) / n
    row = []
    for i in range(n):
        f = at + (i + .5) * w
        row.append(-38 + random.gauss(0, .6) + 4 * math.exp(-f / 60e6) + max([0] + [s * math.exp(-((f - c) / max(60e3, w)) ** 2) for c, s in signals.items()]))
    row.append(row[-1])
    print(f"2026-12-20, 12:00:00, {at:.0f}, {top:.0f}, {w:.2f}, 100, " + ", ".join(f"{v:.2f}" for v in row), flush=True)
    at = top
    time.sleep(.004)
