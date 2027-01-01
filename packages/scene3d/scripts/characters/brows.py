"""Finds the eyebrows on the photographed faces and writes where they are.

  python brows.py [picture.jpg]      from this folder; the picture shows what was found, to check

A brow is the dark band between forehead and lid. For each side of the face, `brows.json` gets the
middle and half the height of that band at the places in `XS`, as shares of the map's size.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
FACES = ROOT / "public/broadcast/characters/faces"
CHARACTERS = ROOT / "src/renderer/characters"
SIZE = 1024
# How far from the middle of the face. The same as in features/brows.ts.
XS = [0.018, 0.03, 0.045, 0.06, 0.075, 0.09, 0.105, 0.118, 0.13]
# Between which heights the middle of a brow can be, there.
LOWEST = ([0.015, 0.045, 0.075, 0.1, 0.12, 0.135], [0.738, 0.743, 0.745, 0.741, 0.731, 0.722])
HIGHEST = ([0.015, 0.05, 0.09, 0.105, 0.118, 0.135], [0.768, 0.772, 0.768, 0.756, 0.746, 0.736])
TOP, BOTTOM = int((1 - 0.785) * SIZE), int((1 - 0.715) * SIZE)
HEIGHTS = 1 - (np.arange(TOP, BOTTOM) + 0.5) / SIZE


def smooth(values):
    return np.convolve(np.pad(np.array(values, float), 4, "edge"), np.ones(9) / 9, "valid")


def trace(light, side):
    xs = np.linspace(0.014, 0.138, 63)
    count = len(HEIGHTS)
    columns = [int((0.5 + side * x) * SIZE) for x in xs]
    shade = np.stack([light[TOP:BOTTOM, c - 2 : c + 3].mean(1) for c in columns])
    cost = np.full(shade.shape, 9.0)
    for reach in (7, 10):
        above = np.pad(shade, ((0, 0), (reach, 0)), "edge")[:, :count]
        below = np.pad(shade, ((0, 0), (0, reach)), "edge")[:, reach:]
        contrast = 0.6 * (above - shade) + 0.4 * (below - shade)
        cost = np.minimum(cost, -10 * contrast / shade.max(1, keepdims=True))
    for j, x in enumerate(xs):
        cost[j][(HEIGHTS < np.interp(x, *LOWEST)) | (HEIGHTS > np.interp(x, *HIGHEST))] = 50
    # The darkest line from the nose to the temple that never jumps.
    total, before = cost.copy(), np.zeros(cost.shape, int)
    for j in range(1, len(xs)):
        for y in range(count):
            near = np.arange(max(0, y - 2), min(count, y + 3))
            costs = total[j - 1][near] + 0.12 * (near - y) ** 2
            before[j, y] = near[costs.argmin()]
            total[j, y] += costs.min()
    line = [int(total[-1].argmin())]
    for j in range(len(xs) - 1, 0, -1):
        line.append(before[j, line[-1]])
    tops, bottoms = [], []
    for column, y in zip(shade, line[::-1]):
        skin = column[max(0, y - 22) : y + 1].max()
        top = y
        while top > 0 and y - top < 18 and column[top] < column[y] + 0.5 * (skin - column[y]):
            top -= 1
        lid = max(column[y : y + 13].max(), column[y] + 0.25 * (skin - column[y]))
        bottom = y
        while bottom < count - 1 and bottom - y < 12 and column[bottom] < column[y] + 0.5 * (lid - column[y]):
            bottom += 1
        tops.append(top)
        bottoms.append(bottom)
    top, bottom = (np.interp(XS, xs, 1 - (smooth(v) + TOP + 0.5) / SIZE) for v in (tops, bottoms))
    half = np.minimum((top - bottom) / 2, np.interp(XS, [0.09, 0.13], [1, 0.005]))
    return [[round(float(m), 4), round(float(h), 4)] for m, h in zip((top + bottom) / 2, half)]


people = [p["face"] for p in json.loads((CHARACTERS / "people.json").read_text()) if not p["veteran"]]
found, views = {}, []
for face in people:
    photo = Image.open(FACES / f"{face}.webp").convert("RGB")
    light = np.asarray(photo.filter(ImageFilter.GaussianBlur(2.2)), float) @ [0.3, 0.59, 0.11]
    found[face] = [trace(light, -1), trace(light, 1)]
    if len(sys.argv) > 1:
        left, top = int(0.33 * SIZE), int(0.17 * SIZE)
        view = photo.crop((left, top, int(0.67 * SIZE), int(0.3 * SIZE))).resize((696, 266))
        draw = ImageDraw.Draw(view)
        for side, brow in zip((-1, 1), found[face]):
            for sign in (-1, 1):
                draw.line([(2 * ((0.5 + side * x) * SIZE - left), 2 * ((1 - m - sign * h) * SIZE - top))
                           for x, (m, h) in zip(XS, brow)], fill=(0, 255, 255))  # fmt: skip
        draw.text((4, 4), f"{len(views) + 1} {face}", fill="yellow")
        views.append(view)
lines = ",\n".join(f'  "{face}": {json.dumps(sides)}' for face, sides in found.items())
(CHARACTERS / "features/brows.json").write_text("{\n" + lines + "\n}\n")
if views:
    sheet = Image.new("RGB", (3 * 696, -(-len(views) // 3) * 266))
    for i, view in enumerate(views):
        sheet.paste(view, (i % 3 * 696, i // 3 * 266))
    sheet.save(sys.argv[1])
