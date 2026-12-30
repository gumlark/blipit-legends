"""Closes the gap between the photographed men's ears and their sideburns.

  python sideburns.py [face ...]      from this folder, once, after necks.py

In the photographs hair ends in a point well in front of the ear, and some sideburns are loose
patches. Here a man's own hair runs down along his ear and thins out halfway, or runs on into his
beard. The ear of the model begins a little further back than the one in the photographs.
"""
import sys

import numpy as np
from PIL import Image

from necks import FACES, LUMA, SIZE, blurred, is_skin, smooth, spread

# Nobody's hair is here to paint with.
BALD = {"business-male-04"}
# Whose beard goes all the way up to his hair.
BEARDED = {"police-male-07", "male-adult-04", "male-adult-15"}
# Whose stubble or shade beside the ear is no loose end of a sideburn.
EVEN = {"male-adult-12", "military-male-06", "military-male-04"}
# Where the hair is that is painted with: this much higher up on the head.
HIGHER = {"pilot-male-02": 0.045}
# The front of a sideburn, from its lower end up, and the front of the model's ear.
FRONT = ([0.62, 0.655, 0.69, 0.72, 0.745], [0.196, 0.192, 0.189, 0.189, 0.194])
EAR = ([0.56, 0.62, 0.66, 0.69, 0.705, 0.72], [0.214, 0.22, 0.226, 0.23, 0.236, 0.27])


def side(image, name, bumps):
    """The left half of the map, and how much of each pixel is new; `bumps` go along with it."""
    v = 1 - (np.arange(SIZE)[:, None] + 0.5) / SIZE
    x = 0.5 - (np.arange(SIZE)[None, :] + 0.5) / SIZE
    soft = blurred(image, 5)
    front, ear = np.interp(v, *FRONT), np.interp(v, *EAR)
    cheek = image[int(0.36 * SIZE) : int(0.4 * SIZE), int(0.36 * SIZE) : int(0.4 * SIZE)].reshape(-1, 3)
    skin = np.median(cheek, 0)
    rows, columns = np.indices((SIZE, SIZE))
    beard = name in BEARDED
    away = np.broadcast_to(x, rows.shape)

    # Hair from straight above, so that it lies the way it does there.
    above = np.clip(rows - int(HIGHER.get(name, 0.095) * SIZE), 0, SIZE - 1)
    fresh, relief = image[above, columns], bumps[above, columns]
    if beard:
        # Down the ear a beard is as thick as it is a little nearer to the cheek.
        beside = np.clip(np.where(x > 0.2, columns + 2 * (SIZE * (x - 0.2)).astype(int), columns), 0, SIZE - 1)
        low = smooth(0.7, 0.67, v)[..., None]
        fresh = fresh + (image[rows, beside] - fresh) * low
        relief = relief + (bumps[rows, beside] - relief) * low
    hair = np.median(image[int(0.2 * SIZE) : int(0.24 * SIZE), int(0.27 * SIZE) : int(0.31 * SIZE)].reshape(-1, 3), 0)
    apart = max(1.0, np.sum((hair - skin) ** 2))
    own = smooth(0.45, 0.75, ((soft - skin) @ (hair - skin)) / apart)
    # As light as the hair it runs on from, which is often shorter there than higher up.
    near = (own > 0.6) & (v > 0.66) & (v < 0.755) & (x > 0.15) & (x < 0.25)
    if near.sum() > 400 and not beard:
        fresh = fresh * (spread(image, near) / np.maximum(blurred(fresh, 24), 6)).clip(0.6, 2.2)
    light = fresh @ LUMA
    detail = np.clip((blurred(fresh, 5) @ LUMA - light) / max(4, np.std(light[260:300, 270:330])), -1, 1)
    # Every hair ends at its own height, and leans back a little.
    tips = np.random.default_rng(1).normal(size=2 * SIZE)
    tips = np.convolve(tips, [0.3, 0.5, 0.3], "same") + 1.2 * np.convolve(tips[::-1], np.hanning(9) / 3, "same")
    hairs = 0.007 * tips[np.clip(columns + rows // 5, 0, 2 * SIZE - 1)].clip(-1.6, 1.6)

    end = smooth(0.545, 0.6, v) if beard else smooth(0.632, 0.684, v + hairs)
    edge = smooth(front - 0.008, front + 0.008, x + 0.3 * hairs) * (1 - smooth(ear - 0.004, ear + 0.004, x))
    want = end * edge * (1 - smooth(0.735, 0.76, v))
    share = smooth(0.15, 0.85, want + 0.12 * detail * (want > 0.02)) * (want > 0)
    # Where he has hair already it stays.
    share = share * (1 - own)

    out = image + (fresh - image) * share[..., None]
    normal = bumps + (relief - bumps) * share[..., None]
    if not beard and name not in EVEN:
        # What hangs below its end makes room for the skin next to it.
        place = smooth(0.135, 0.15, x) * (1 - smooth(0.222, 0.23, x)) * smooth(0.55, 0.575, v) * (1 - smooth(0.628, 0.655, v))
        patch = place * smooth(0.12, 0.3, blurred(((image - skin) @ (hair - skin) / apart).clip(0, 1), 4))
        clean = is_skin(soft) & (own < 0.02) & (place < 0.02) & (away < 0.2) & (v > 0.5) & (v < 0.66) & (away > 0.1)
        if clean.any() and patch.max() > 0.2:
            bare = spread(image, clean)
            pores = (image / np.maximum(blurred(image, 6), 8))[rows, np.clip(columns + 90, 0, SIZE - 1)].clip(0.92, 1.08)
            out += (bare * pores - out) * patch[..., None]
            normal += (bumps[rows, np.clip(columns + 90, 0, SIZE - 1)] - normal) * patch[..., None]
    half = x > 0
    return np.where(half[..., None], out, image), np.where(half[..., None], normal, bumps)


def main(names):
    for color in sorted(FACES.glob("*[0-9].webp")):
        if (names and color.stem not in names) or color.stem in BALD:
            continue
        file = color.with_name(f"{color.stem}-normal.webp")
        image = np.asarray(Image.open(color).convert("RGB")).astype(float)
        small = Image.open(file).convert("RGB")
        bumps = np.asarray(small.resize((SIZE, SIZE), Image.BICUBIC)).astype(float)
        for _ in range(2):
            image, bumps = side(image, color.stem, bumps)
            image, bumps = image[:, ::-1], bumps[:, ::-1]
        Image.fromarray(image.clip(0, 255).astype(np.uint8)).save(color, quality=84, method=6)
        Image.fromarray(bumps.clip(0, 255).astype(np.uint8)).resize(small.size, Image.BOX).save(file, quality=84, method=6)


if __name__ == "__main__":
    main(sys.argv[1:])
