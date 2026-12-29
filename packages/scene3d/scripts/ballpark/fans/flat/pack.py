"""Shrinks the pictures from bake.mjs onto one sheet. See crowd/flatSheet.ts for the layout."""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

shots, out = Path(sys.argv[1]), Path(sys.argv[2])
bodies, across, wide, high = map(int, sys.argv[3:])


def linear(srgb):
    return np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)


def encoded(light):
    light = np.clip(light, 0, 1)
    return np.where(light <= 0.0031308, light * 12.92, 1.055 * light ** (1 / 2.4) - 0.055)


def shrunk(values):
    """Averages blocks of pixels."""
    k = values.shape[0] // high
    return values.reshape(high, k, wide * across, k, -1).mean(axis=(1, 3))


def blurred(channel, reach):
    """The average over a square that reaches this many pixels each way."""
    size = 2 * reach + 1
    padded = np.pad(channel, reach)
    rows = np.lib.stride_tricks.sliding_window_view(padded, size, axis=0).mean(axis=-1)
    return np.lib.stride_tricks.sliding_window_view(rows, size, axis=1).mean(axis=-1)


def spread(values, there):
    """Carries color past the outline, so that a blurred edge never goes dark."""
    done = np.concatenate([values, there], axis=2)
    total = done.copy()
    for reach in (1, 2, 4):
        soft = np.dstack([blurred(c, reach) for c in np.moveaxis(done, 2, 0)])
        total += soft * 10.0 ** (-3 * reach)
    return total[..., :-1] / np.maximum(total[..., -1:], 1e-12)


rows = []
for body in range(bodies):
    images = [np.asarray(Image.open(shots / f"{body}-{n}.png").convert("RGBA")) / 255 for n in ("plain", "shirt", "cap")]  # fmt: skip
    there = shrunk((images[0][..., 3:] > 0.5).astype(float))
    plain, shirt, cap = (shrunk(linear(i[..., :3]) * (i[..., 3:] > 0.5)) for i in images)
    parts = np.dstack([plain, (shirt - plain).mean(axis=2), (cap - plain).mean(axis=2)])
    parts = spread(parts, there)
    left = encoded(parts[..., :3])
    right = np.dstack([encoded(parts[..., 3]), there[..., 0], encoded(parts[..., 4])])
    rows.append(np.concatenate([left, right], axis=1))
sheet = Image.fromarray((np.concatenate(rows) * 255 + 0.5).astype(np.uint8))
sheet.save(out, quality=62, method=6, use_sharp_yuv=True)
print(out, sheet.size, out.stat().st_size, "bytes")
