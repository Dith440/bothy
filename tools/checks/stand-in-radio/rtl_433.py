"""Stands in for rtl_433: a few sensors, as rtl_433 prints them."""
import json, math, sys, threading, time
threading.Thread(target=lambda: [None for _ in iter(lambda: sys.stdin.buffer.read(65536), b"")], daemon=True).start()
t = 0
while True:
    for one in ({"model": "Nexus-TH", "id": 147, "channel": 1, "battery_ok": 1, "temperature_C": round(21.4 + math.sin(t / 5), 1), "humidity": 46},
                {"model": "Bresser-5in1", "id": 112, "battery_ok": 1, "temperature_C": round(4.8 + math.sin(t / 9), 1), "humidity": 87,
                 "wind_max_m_s": 5.2, "wind_avg_m_s": 3.1, "wind_dir_deg": 225.0, "rain_mm": 12.4},
                {"model": "Toyota", "type": "TPMS", "id": "f7b2c91a", "pressure_PSI": 33.5, "temperature_C": 11.0, "battery_ok": 0}):
        print(json.dumps({"time": time.strftime("%F %T" if sys.platform != "win32" else "%Y-%m-%d %H:%M:%S"), **one, "mod": "ASK", "freq": 433.92, "rssi": -4.2, "snr": 18.3, "noise": -22.5}), flush=True)
    t += 1
    time.sleep(2)
