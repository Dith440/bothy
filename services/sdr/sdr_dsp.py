"""Signal processing for the Radio app: turns the stick's samples into a spectrum and sound (numpy only).

The stick delivers RATE complex samples a second. They are cut into overlapping blocks of N and transformed once
(one FFT per block). Both results come out of that one transform:

  spectrum   the power of each bin, for the waterfall. Zooming in only means looking at fewer bins.
  channel    the bins around the tuned frequency times a filter, transformed back with a smaller FFT. That is the
             signal at a low rate (fast convolution, "overlap-save"), which the demodulators turn into sound.

Tuning inside the visible range therefore needs no retuning of the stick.
"""
from __future__ import annotations

import numpy as np

RATE = 2_048_000
N = 65536                 # samples in a block: 31.25 Hz per bin
OVERLAP = N // 4          # what neighbouring blocks share; also the longest filter
HOP = N - OVERLAP         # new samples per block: 24 ms
BIN_HZ = RATE / N
AUDIO_RATE = 32000
POINTS = 1024             # values in a spectrum line

# mode: (channel width in Hz, its limits, output rate of the channel)
MODES = {
    "wfm": (180_000, (80_000, 220_000), 256_000),
    "nfm": (12_500, (5_000, 30_000), 32_000),
    "am": (9_000, (3_000, 20_000), 32_000),
    "usb": (2_700, (500, 4_000), 32_000),
    "lsb": (2_700, (500, 4_000), 32_000),
}


def to_complex(raw: bytes | memoryview) -> np.ndarray:
    """The stick's unsigned 8-bit I/Q pairs as complex numbers between -1 and 1."""
    return ((np.frombuffer(raw, np.uint8).astype(np.float32) - 127.5) / 127.5).view(np.complex64)


def lowpass(cutoff: float, rate: float, taps: int) -> np.ndarray:
    t = np.arange(taps) - (taps - 1) / 2
    h = np.sinc(2 * cutoff / rate * t) * np.blackman(taps)
    return (h / h.sum()).astype(np.float64)


class Stream:
    """A FIR filter over a stream of blocks; keeps the tail of the last block. step > 1 also thins the result out."""

    def __init__(self, taps: np.ndarray, step: int = 1) -> None:
        self.taps = taps.astype(np.float32)
        self.step = step
        self.tail = np.zeros(len(taps) - 1, np.float32)

    def __call__(self, x: np.ndarray) -> np.ndarray:
        x = np.concatenate((self.tail, x.astype(np.float32)))
        self.tail = x[len(x) - len(self.taps) + 1:]
        return np.convolve(x, self.taps, "valid")[::self.step]


class Blocks:
    """Collects samples into overlapping blocks and transforms them."""

    def __init__(self) -> None:
        self.old = np.zeros(OVERLAP, np.complex64)
        self.count = 0

    def transform(self, new: np.ndarray) -> np.ndarray:
        block = np.concatenate((self.old, new))
        self.old = block[HOP:]
        self.count += 1
        return np.fft.fft(block)


def spectrum_power(spec: np.ndarray, first: int, count: int) -> np.ndarray:
    """Power of `count` bins from bin `first` (negative: below the centre), as if the block had a Hann window."""
    index = np.arange(first - 1, first + count + 1) % N
    x = spec[index]
    y = 0.5 * x[1:-1] - 0.25 * (x[:-2] + x[2:])
    power = (y.real ** 2 + y.imag ** 2) / (N * N * 0.375)
    if 8 <= -first < count - 8:               # the stick adds a thin line of its own in the middle
        power[-first - 2:-first + 3] = (power[-first - 8:-first - 2].mean() + power[-first + 3:-first + 9].mean()) / 2
    return power


def to_points(power: np.ndarray, points: int = POINTS) -> np.ndarray:
    """Fewer values for the screen. The strongest bin counts half, so a thin signal doesn't disappear."""
    n = len(power) // points
    if n <= 1:
        return power[:points]
    p = power[:n * points].reshape(points, n)
    return 0.5 * p.max(1) + 0.5 * p.mean(1)


class Channel:
    """One station: filters it out of the blocks and turns it into sound."""

    def __init__(self, mode: str, width: float = 0) -> None:
        self.asked = width
        default, (low, high), self.rate = MODES[mode]
        self.mode = mode
        self.width = float(min(high, max(low, width or default)))
        self.k = round(self.rate / BIN_HZ)
        self.skip = self.k * OVERLAP // N
        taps = lowpass(self.width / 2, RATE, OVERLAP + 1 - OVERLAP % 2)
        if mode in ("usb", "lsb"):
            side = 1 if mode == "usb" else -1
            t = np.arange(len(taps))
            taps = taps * np.exp(2j * np.pi * side * (self.width / 2 + 200) / RATE * t)
        response = np.fft.fft(taps, N)
        self.bins = np.fft.fftfreq(self.k, 1 / self.k).astype(int)
        self.filter = (response[self.bins % N] * self.k / N).astype(np.complex64)
        self.last = 1 + 0j
        self.carrier = 0.0
        self.gain = 0.0
        if mode == "wfm":
            # 15 kHz lowpass and the 50 µs de-emphasis used in Europe, then 256 kHz -> 32 kHz
            t = np.arange(96) / self.rate
            soft = np.exp(-t / 50e-6)
            self.audio = Stream(np.convolve(lowpass(14_500, self.rate, 129), soft / soft.sum()), self.rate // AUDIO_RATE)
        elif mode == "nfm":
            band = lowpass(min(4_000, self.width / 2), self.rate, 257)
            band -= lowpass(220, self.rate, 257)          # takes out the sub-audible tones
            self.audio = Stream(band)
        self.level = -120.0
        self.noise = -120.0

    def baseband(self, spec: np.ndarray, offset_hz: float, count: int) -> np.ndarray:
        shift = round(offset_hz / BIN_HZ)
        y = np.fft.ifft(spec[(self.bins + shift) % N] * self.filter)
        # Blocks start HOP samples apart: carry on with the phase the last one ended with.
        turns = (-shift * (count - 1) * HOP) % N / N
        return (y[self.skip:] * np.exp(2j * np.pi * turns)).astype(np.complex64)

    def measure(self, spec: np.ndarray, offset_hz: float) -> None:
        """Strength of the channel and the noise beside it, both per Hz in dB, so their difference is the SNR."""
        half = max(2, round(self.width / BIN_HZ / 2))
        mid = round(offset_hz / BIN_HZ)
        if self.mode in ("usb", "lsb"):
            mid += (1 if self.mode == "usb" else -1) * half
        inside = spectrum_power(spec, mid - half, 2 * half)
        around = spectrum_power(spec, mid - 6 * half, 12 * half) if half < N // 24 else spectrum_power(spec, -N // 2, N)
        # 20 % of the bins beside the channel are quieter than this; for plain noise that is 6.5 dB under the mean
        floor = np.percentile(around, 20) * 4.48
        self.level += 0.4 * (float(10 * np.log10(inside.mean() + 1e-16)) - self.level)
        self.noise += 0.2 * (float(10 * np.log10(floor + 1e-16)) - self.noise)

    @property
    def snr(self) -> float:
        return self.level - self.noise

    def turns(self, y: np.ndarray) -> np.ndarray:
        """Frequency of the signal at each sample, in Hz."""
        z = np.concatenate(([self.last], y))
        self.last = z[-1]
        return np.angle(z[1:] * np.conj(z[:-1])) * (self.rate / (2 * np.pi))

    def _level_out(self, x: np.ndarray, want: float = 0.25) -> np.ndarray:
        """Automatic volume for SSB: fast when it gets loud, slow when it gets quiet, without steps."""
        peak = float(np.abs(x).max()) + 1e-9
        target = min(want * 2 / peak, 3e4)
        rate = 0.6 if target < self.gain or self.gain == 0 else 0.04
        new = self.gain + rate * (target - self.gain) if self.gain else target
        ramp = np.linspace(self.gain or new, new, len(x))
        self.gain = new
        return x * ramp

    def sound(self, y: np.ndarray) -> np.ndarray:
        """Sound between -1 and 1 at AUDIO_RATE."""
        if self.mode == "wfm":
            return self.audio(self.turns(y) / 75_000 * 0.6)
        if self.mode == "nfm":
            return self.audio(np.clip(self.turns(y) / max(2_500, self.width * 0.4), -1, 1) * 0.7)
        if self.mode == "am":
            size = np.abs(y)
            mean = float(size.mean()) + 1e-9
            new = mean if not self.carrier else self.carrier + 0.25 * (mean - self.carrier)
            ramp = np.linspace(self.carrier or new, new, len(size))
            self.carrier = new
            return np.clip(size / ramp - 1, -1.5, 1.5) * 0.5
        return self._level_out(y.real)


def pcm(x: np.ndarray) -> bytes:
    return (np.clip(x, -1, 1) * 32000).astype("<i2").tobytes()


class Resampler:
    """32 kHz sound to another rate by straight lines between samples; good enough for data below 3 kHz."""

    def __init__(self, out_rate: int) -> None:
        self.step = AUDIO_RATE / out_rate
        self.at = 0.0
        self.last = 0.0

    def __call__(self, x: np.ndarray) -> np.ndarray:
        full = np.concatenate(([self.last], x))
        want = np.arange(self.at, len(full) - 1, self.step)
        self.at = float(want[-1] + self.step - (len(full) - 1)) if len(want) else self.at - (len(full) - 1)
        self.last = full[-1]
        return np.interp(want, np.arange(len(full)), full)


def pilot_strength(hz: np.ndarray, rate: int) -> float:
    """How far the 19 kHz tone of an FM station stands out of its surroundings, in dB.

    Every stereo station sends it, and noise and interference don't, so it tells stations from other signals."""
    size = rate // 5                                      # 200 ms pieces that overlap by half; 5 Hz per bin
    pieces = 2 * len(hz) // size - 1
    if pieces < 2:
        return 0.0
    win = np.hanning(size)
    p = np.mean([np.abs(np.fft.rfft(hz[i * size // 2:i * size // 2 + size] * win)) ** 2 for i in range(pieces)], 0)
    at = 19_000 // 5
    beside = np.concatenate((p[at - 200:at - 20], p[at + 21:at + 201]))
    return float(10 * np.log10(p[at - 1:at + 2].max() / (np.mean(beside) + 1e-30)))
