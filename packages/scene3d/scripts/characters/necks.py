"""Gives the photographed faces a whole neck.

  python necks.py [face ...]      from this folder, once for every face that people.py built

The photographs end at a collar, each at its own height, with its shade, a hard edge or a bit of
cloth above it. From there down the neck gets the man's own skin color and pores from further up.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

PACKAGE = Path(__file__).resolve().parents[2]
FACES = PACKAGE / "public/broadcast/characters/faces"
PEOPLE = PACKAGE / "src/renderer/characters/people.json"
SIZE = 1024
# How far down the map a neck can reach.
END = int(0.93 * SIZE)
# Nobody's collar shades the neck above this line: from the middle of the face, and down the map.
HIGHEST = ([0, 0.05, 0.1, 0.17, 0.25, 0.35, 0.5], [0.622, 0.612, 0.588, 0.55, 0.51, 0.472, 0.452])
# The mouth and the eye are at the lower left: up to here, and from here down.
INSIDES = (0.17, 0.594)
# Whose long hair hides the back of his neck, and is as black as nothing at all.
LOCKS = {"sports-male-03"}
# Whose photograph ends right under the hair at the back, so that hair would be stretched down.
FRINGE = {"business-male-01": 432}
LUMA = np.array([0.3, 0.59, 0.11])


def smooth(low, high, x):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def blurred(image, radius):
    """A soft copy; the two edges of the map meet at the back of the neck."""
    pad = 4 * radius
    wide = np.concatenate([image[:, -pad:], image, image[:, :pad]], 1)
    for _ in range(2):
        for axis in (0, 1):
            sides = [(radius + 1, radius) if a == axis else (0, 0) for a in range(wide.ndim)]
            total = np.cumsum(np.pad(wide, sides, "edge"), axis)
            count = total.shape[axis]
            wide = (np.take(total, range(2 * radius + 1, count), axis) - np.take(total, range(count - 2 * radius - 1), axis)) / (2 * radius + 1)  # fmt: skip
    return wide[:, pad:-pad]


def spread(image, good):
    """Color carried from the good pixels over all the others, softly."""
    out, known = np.zeros(image.shape), np.zeros(good.shape)
    for radius in (24, 48, 96):
        weight = blurred(good.astype(float), radius)
        color = blurred(image * good[..., None], radius) / np.maximum(weight, 1e-6)[..., None]
        share = (1 - known) * smooth(0.02, 0.25, weight)
        out += color * share[..., None]
        known += share
    rest = np.average(image[good], 0, None)
    return out + rest * (1 - known)[..., None]


def is_skin(image):
    r, g, b = image[..., 0], image[..., 1], image[..., 2]
    return (r > 40) & (r > 1.12 * g) & (g > 1.04 * b)


def around(values, reach, share):
    """A percentile of the columns next to each one."""
    return np.array([np.nanpercentile(np.take(values, range(x - reach, x + reach + 1), mode="wrap"), share) for x in range(SIZE)])


def neck(image):
    """Down to where each column shows the man, and from where on it isn't his skin that shows."""
    away = np.abs((np.arange(SIZE) + 0.5) / SIZE - 0.5)
    line = SIZE * np.interp(away, *HIGHEST)
    r, b = image[..., 0], image[..., 2]
    # Black where there was nobody, blacker than any hair, or the blue and gray of a shirt.
    shirt = blurred(((b > 0.97 * r) & (image.sum(-1) > 130)).astype(float), 3) > 0.5
    gone = (blurred(image.sum(-1), 2) < 6) | shirt
    start = int(0.455 * SIZE)
    end = np.array([start + np.argmax(np.append(gone[start:END, x], True)) for x in range(SIZE)]).astype(float)
    end[: int(INSIDES[0] * SIZE)] = np.minimum(end[: int(INSIDES[0] * SIZE)], INSIDES[1] * SIZE)
    middle = around(end, 24, 50)
    end = np.clip(end, middle - 8, middle + 4)
    line = np.minimum(line, around(end, 40, 30) - 62)
    kernel = np.hanning(81) / np.hanning(81).sum()
    return end, np.convolve(np.pad(line, 40, "wrap"), kernel, "valid")


def repaired(image, name):
    end, line = neck(image)
    rows = np.arange(SIZE)[:, None]
    soft = blurred(image, 6)
    tone = np.median(soft[int(0.47 * SIZE) : int(0.6 * SIZE)][is_skin(soft[int(0.47 * SIZE) : int(0.6 * SIZE)])], 0) @ LUMA
    light = soft @ LUMA
    good = is_skin(soft) & (rows < line - 4) & (rows > 0.43 * SIZE) & (light > 0.8 * tone) & (light < 1.5 * tone)
    # Pores from the 24 rows above the line, up and down again, so that no ear or beard comes along.
    below = np.maximum(rows - line, 0) % 48
    mirror = np.clip(np.where(rows < line, rows, line - 6 - np.minimum(below, 48 - below)).astype(int), 0, SIZE - 1)
    across = np.broadcast_to(np.arange(SIZE), (SIZE, SIZE))
    bare = is_skin(soft)[mirror, across]
    fine = np.where(bare[..., None], (image / np.maximum(soft, 8))[mirror, across], 1).clip(0.94, 1.06)
    # What the camera didn't see is stretched out of the last row, so that has to be even.
    last = smooth(-44, -20, rows - end)
    behind = smooth(0.24, 0.31, np.abs(np.arange(SIZE) / SIZE - 0.5))
    # At the back, only hair is above the line.
    fine = 1 + (fine - 1) * ((1 - last) * (1 - behind))[..., None]
    even = spread(image, good)
    even += (blurred(even, 40) - even) * last[..., None]
    fresh = even * fine
    share = smooth(-16, 14, rows - line) * (rows < around(end, 20, 70) + 40)
    # Hair that hangs lower stays.
    last = np.maximum(last, (rows > FRINGE.get(name, SIZE)) * smooth(0.36, 0.4, np.abs(np.arange(SIZE) / SIZE - 0.5)))
    # Nobody's hair hangs down in front of here, so what is dark is a bit of a collar.
    alone = (rows > line + 14) & (np.abs(np.arange(SIZE) / SIZE - 0.5) < 0.32)
    share *= np.maximum.reduce([smooth(0.45, 0.65, blurred(image, 2) @ LUMA / tone), last, alone])
    if name in LOCKS:
        share *= (blurred(image, 2) @ LUMA > 0.6 * tone) & (np.abs(np.arange(SIZE) / SIZE - 0.5) < 0.3)
    share[int(INSIDES[1] * SIZE) :, : int(INSIDES[0] * SIZE)] = 0
    return image + (fresh - image) * share[..., None], share, np.maximum(last * (rows < end + 40), 0)


def arms(image):
    """Linear color of his arms: between his cheeks, in a studio's light, and his neck, a little nearer to it."""
    box = lambda x0, x1, v0, v1: image[int((1 - v1) * SIZE) : int((1 - v0) * SIZE), int(x0 * SIZE) : int(x1 * SIZE)].reshape(-1, 3)  # noqa: E731
    cheeks = np.concatenate([box(0.37, 0.42, 0.6, 0.67), box(0.58, 0.63, 0.6, 0.67)])
    sides = np.concatenate([box(0.25, 0.33, 0.44, 0.5), box(0.67, 0.75, 0.44, 0.5)])
    value = np.median(cheeks, 0) ** 0.4 * np.median(sides, 0) ** 0.6 / 255
    return [round(float(c), 4) for c in np.where(value < 0.04045, value / 12.92, ((value + 0.055) / 1.055) ** 2.4)]


def main(names):
    people = json.loads(PEOPLE.read_text())
    for color in sorted(FACES.glob("*[0-9].webp")):
        if names and color.stem not in names:
            continue
        image = np.asarray(Image.open(color).convert("RGB")).astype(float)
        fixed, share, last = repaired(image, color.stem)
        Image.fromarray(fixed.clip(0, 255).astype(np.uint8)).save(color, quality=84, method=6)
        for person in people:
            if person["face"] == color.stem:
                person["arms"] = arms(fixed)
        file = color.with_name(f"{color.stem}-normal.webp")
        bumps = np.asarray(Image.open(file).convert("RGB")).astype(float)
        shrink = lambda mask: np.asarray(Image.fromarray(mask.astype(np.float32), "F").resize(bumps.shape[1::-1]))  # noqa: E731, B023
        # The bumps of a collar go with it; black, where there was no man, would be a sharp edge.
        flat = np.maximum.reduce([0.8 * shrink(share), shrink(last * (share > 0)), (blurred((bumps.sum(-1) < 200).astype(float), 1) > 0) * 1.0])
        bumps += (np.array([128, 128, 255]) - bumps) * flat[..., None]
        Image.fromarray(bumps.clip(0, 255).astype(np.uint8)).save(file, quality=84, method=6)
    PEOPLE.write_text(json.dumps(people, indent=2) + "\n")


if __name__ == "__main__":
    main(sys.argv[1:])
