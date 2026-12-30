"""Cuts the knocks of real baseballs into public/broadcast/audio/ball_knocks.mp3. See README.md.

Usage: python3 knocks.py <folder with 199402.mp3 and 199479.mp3>
Needs numpy, scipy and ffmpeg. The order and the lengths have to match effects/knocks.ts.
"""

import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, iirpeak, lfilter, sosfilt, sosfiltfilt

RATE = 44100
SLOT, LASTS, LEAD = 0.3, 0.17, 0.002
# Seconds into each recording at which one ball meets another, with nothing else close to it.
KNOCKS = [
    ("199402", 6.51), ("199402", 8.26), ("199402", 8.85), ("199402", 9.54),
    ("199402", 10.06), ("199402", 12.73), ("199479", 4.86), ("199479", 8.23),
]  # fmt: skip
# Balls on plastic start from the deeper ones.
DEEP = [
    ("199402", 5.02), ("199402", 11.53), ("199479", 11.33), ("199479", 4.71),
    ("199479", 8.23), ("199402", 10.06), ("199402", 8.26), ("199479", 4.86),
]  # fmt: skip


def read(folder: Path, name: str) -> np.ndarray:
    command = ["ffmpeg", "-v", "error", "-i", folder / f"{name}.mp3", "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"]  # fmt: skip
    wave = np.frombuffer(subprocess.check_output(command), "<f4").astype(float)
    # The rumble of whoever holds the microphone.
    return sosfiltfilt(butter(2, 110, "high", fs=RATE, output="sos"), wave)


def cut(wave: np.ndarray, at: float) -> np.ndarray:
    """From the moment they touch: back from the loudest one until it is still quiet."""
    first = int((at - 0.02) * RATE)
    near = wave[first : first + int(0.06 * RATE)]
    loud = np.sqrt(np.convolve(near**2, np.ones(88) / 88, "same"))
    peak = int(loud.argmax())
    quiet = np.flatnonzero(loud[:peak] < 0.2 * loud[peak])
    start = first + (int(quiet[-1]) if quiet.size else 0)
    out = wave[start - int(LEAD * RATE) : start + int(LASTS * RATE)].copy()
    rise, fall = int(LEAD * RATE), int(0.07 * RATE)
    out[:rise] *= np.linspace(0, 1, rise)
    out[-fall:] *= np.cos(np.linspace(0, np.pi / 2, fall)) ** 2
    return out


def brighter(knock: np.ndarray) -> np.ndarray:
    """A phone's speaker leaves out the low part, so what is above it gets louder."""
    edge = sosfilt(butter(1, 380, "high", fs=RATE, output="sos"), knock)
    return knock + 1.6 * sosfilt(butter(2, 1500, "low", fs=RATE, output="sos"), edge)


def ring(knock: np.ndarray, places: list[tuple[float, float, float]]) -> np.ndarray:
    """What the knock sets going in the thing it hits: (Hz, how narrow, how loud)."""
    out = np.zeros_like(knock)
    for hz, narrow, gain in places:
        out += gain * lfilter(*iirpeak(hz, narrow, fs=RATE), knock)
    return out


def level(knock: np.ndarray) -> np.ndarray:
    return 0.5 * knock / np.abs(knock).max()


def main(folder: Path) -> None:
    waves = {name: read(folder, name) for name in ("199402", "199479")}
    vary = np.random.default_rng(7)
    slots = []
    for name, at in KNOCKS:
        slots.append(level(brighter(cut(waves[name], at))))
    for name, at in DEEP:
        k = vary.uniform(0.92, 1.08)
        knock = cut(waves[name], at)
        # The air in a bucket and its loose wall: broad, so that it booms and never rings.
        hollow = ring(knock, [(185 * k, 3, 1.6), (330 * k, 3.5, 1.6), (560 * k, 4, 1.2)])
        slots.append(level(brighter(knock * 0.6 + hollow)))
    for name, at in KNOCKS[::-1]:
        knock = level(brighter(cut(waves[name], at)))
        # Loose wires tick against each other for a moment after the thud.
        wires = np.zeros_like(knock)
        for _ in range(9):
            start = int(vary.uniform(0.002, 0.07) * RATE)
            tick = vary.normal(size=int(0.012 * RATE)) * np.exp(-np.arange(int(0.012 * RATE)) / (0.003 * RATE))  # fmt: skip
            wires[start : start + tick.size] += tick * vary.uniform(0.3, 1) * np.exp(-start / (0.04 * RATE))  # fmt: skip
        wires = sosfilt(butter(1, [700, 1900], "band", fs=RATE, output="sos"), wires)
        slots.append(level(knock + 0.07 * wires / np.abs(wires).max()))
    out = np.zeros(int(SLOT * RATE) * len(slots) + RATE // 10)
    for i, knock in enumerate(slots):
        out[i * int(SLOT * RATE) :][: knock.size] = knock
    target = Path(__file__).resolve().parents[3] / "public/broadcast/audio/ball_knocks.mp3"
    command = ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-b:a", "48k", target]  # fmt: skip
    subprocess.run(command, input=out.astype("<f4").tobytes(), check=True)


main(Path(sys.argv[1]))
