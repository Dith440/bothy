"""Stands in for rtl_tcp in tests and for trying the Radio page without a stick: a made-up radio band.

FM stations at 89.2, 93.0, 98.4 and 104.7 MHz (a tone and the 19 kHz pilot), AM at 6.075 MHz, a walkie-talkie tone at
446.00625 MHz and SSB tones at 7.1 MHz."""
import argparse, socket, struct, sys, threading, time
import numpy as np

STATIONS = {89.2e6: (440, .05), 93.0e6: (660, .12), 98.4e6: (880, .03), 104.7e6: (550, .08)}


def part(freq, center, rate, t, phase):
    """The signals inside the received range, at time t (s)."""
    x = np.zeros(len(t), np.complex64)
    for f, (tone, level) in STATIONS.items():
        d = f - center
        if abs(d) < rate / 2 - 60e3:
            m = -(0.6 * 75e3 / tone * np.cos(2 * np.pi * tone * t) + 0.09 * 75e3 / 19e3 * np.cos(2 * np.pi * 19e3 * t))
            x += level * np.exp(1j * (2 * np.pi * (d * t % 1) + m))
    d = 6.075e6 - center
    if abs(d) < rate / 2:
        x += .06 * (1 + .6 * np.sin(2 * np.pi * 500 * t)) * np.exp(2j * np.pi * (d * t % 1))
    d = 446.00625e6 - center
    if abs(d) < rate / 2:
        x += .05 * np.exp(1j * (2 * np.pi * (d * t % 1) - 2500 / 1000 * np.cos(2 * np.pi * 1000 * t)))
    d = 7.1e6 - center
    if abs(d) < rate / 2:
        x += .03 * np.exp(2j * np.pi * ((d + 900) * t % 1))
    return x


def main():
    a = argparse.ArgumentParser()
    for name in "apfsg":
        a.add_argument("-" + name)
    a = a.parse_args()
    state = {"freq": int(a.f), "gain": 20.0}
    server = socket.socket()
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server.bind((a.a, int(a.p)))
    server.listen(1)
    conn, _ = server.accept()
    conn.sendall(b"RTL0" + struct.pack(">II", 5, 29))

    def commands():
        while True:
            data = conn.recv(5, socket.MSG_WAITALL)
            if len(data) < 5:
                return
            code, value = struct.unpack(">BI", data)
            if code == 1:
                state["freq"] = value
            elif code == 4:
                state["gain"] = value / 10
    threading.Thread(target=commands, daemon=True).start()
    rate, size, done, began = int(a.s), 65536, 0, time.monotonic()
    noise = np.random.default_rng(1)
    try:
        while True:
            t = (done + np.arange(size)) / rate
            x = part(None, state["freq"], rate, t, 0)
            x = x * 10 ** ((state["gain"] - 25) / 20) + .012 * (noise.standard_normal(size) + 1j * noise.standard_normal(size))
            out = np.empty(size * 2, np.uint8)
            out[::2], out[1::2] = np.clip(x.real * 127.5 + 127.5, 0, 255), np.clip(x.imag * 127.5 + 127.5, 0, 255)
            conn.sendall(out.tobytes())
            done += size
            ahead = done / rate - (time.monotonic() - began)
            if ahead > 0:
                time.sleep(ahead)
            elif ahead < -1:
                began = time.monotonic() - done / rate
    except OSError:
        sys.exit(0)


main()
