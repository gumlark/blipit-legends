"""Sewn bands, gathered tie and free tails. Original geometry. GPL-3.0-only."""

import numpy as np
from accessory import material, save
from hockey.gear import LEVELS, Mesh, grid, unit


def loop_faces(rows, columns):
    f = grid(rows + 1, columns + 1)
    return (f // (columns + 1) % rows) * columns + f % (columns + 1) % columns


def wrap(style, lod, hat):
    # The lower hem sweeps up over the ears. The upper hem rolls inward,
    # following the smaller opening under a cap or the deeper helmet lining.
    tied = style == "bandana"
    narrow = style == "headband-narrow"
    count = [56, 36, 20][lod]
    if tied:
        count = [44, 28, 16][lod]
    a = np.arange(count) * (2 * np.pi / count)
    s, c = np.sin(a), np.cos(a)
    back = np.maximum(0, -c)
    nape = back**3
    bottom = 1747 - 7 * s**2 - 34 * back**2
    if hat == "helmet":
        bottom += 11 * np.maximum(0, c)
        if tied:
            bottom -= 69 * nape
    height = (18 if narrow else 43) - (2 if narrow else 7) * s**2
    if tied:
        height = 51 - 11 * s**2 - 32 * back**2
    if hat == "cap":
        bottom += 6 * np.maximum(0, c)
        height = np.minimum(height, 18 - 2 * s**2 + 2 * back)
    if hat == "helmet":
        height = np.minimum(height, [35, 32, 17][lod])
    # Irregular, shallow tension creases pull into the tie. Use a smaller
    # number of profile sections at distance and retain the turned edges.
    profiles = [
        [
            (0, -2),
            (0, -0.6),
            (0.045, 0.4),
            (0.105, 0.6),
            (0.15, -0.1),
            (0.21, 0.4),
            (0.35, 0.05),
            (0.46, -0.65),
            (0.62, 0.7),
            (0.78, -0.3),
            (0.86, 0.2),
            (0.92, 0.7),
            (0.98, 0.5),
            (1, -0.4),
            (1, -2),
        ],
        [
            (0, -1.7),
            (0, 0),
            (0.1, 0.6),
            (0.23, 0),
            (0.45, -0.5),
            (0.7, 0.5),
            (0.91, 0.4),
            (1, 0),
            (1, -1.7),
        ],
        [(0, -1.6), (0, 0), (0.5, 0.6), (1, 0), (1, -1.6)],
    ]
    rows = []
    for t, fold in profiles[lod]:
        wave = np.sin(a * 4 + 1.4 * t) + 0.5 * np.sin(9 * a - 3 * t)
        crease = np.sin(np.pi * t) * (1.0 if tied else 0.42)
        y = bottom + height * t + wave * (0.6 + crease)
        inset = (t**2) * (1 if narrow else 4)
        if hat == "cap":
            inset = 10 + 2 * t + 1.5 * lod + (6 * t if lod == 2 else 0)
        r = fold + crease * np.sin(5 * a + t * 8) - inset
        x, z = (84 + r) * s, 51 + (117 + r) * c
        if hat == "cap":
            z += 14 * back + 3 * np.maximum(0, c) * (1 - t)
        if hat == "helmet":
            # The low detail shell cuts farther into the lining at the nape.
            x = (79 + r - [0, 3, 10][lod]) * s
            rear = (83 if tied else 101) - [0, 5, 19][lod]
            z = 51 + (np.where(c < 0, rear, [103, 96, 64][lod]) + r) * c
            if tied:
                # Slip out under the rear edge of the helmet to the free knot.
                z -= (4 + [0, 5, 19][lod]) * np.clip((1668 - y) / 14, 0, 1) * nape
        rows.append(np.column_stack([x, y, z]))
    p = np.array(rows)
    n = unit(
        np.cross(
            np.roll(p, -1, 1) - np.roll(p, 1, 1), np.roll(p, -1, 0) - np.roll(p, 1, 0)
        )
    )
    mesh = Mesh()
    mesh.add("strap", p.reshape(-1, 3), loop_faces(len(p), count), n.reshape(-1, 3))
    return mesh


def tie(lod, hat):
    """A cinched loop with two different folds hanging from the same anchor."""
    mesh = Mesh()
    anchor = np.array(
        [
            0,
            1654 if hat == "helmet" else 1713 if hat == "cap" else 1722,
            -34 if hat == "helmet" else -44 if hat == "cap" else -65,
        ]
    )
    # A soft, pinched cross-section with a slant across the knot.
    count = [16, 10, 6][lod]
    a = np.arange(count) * (2 * np.pi / count)
    sections = [
        [-16, 4],
        [-13, 9],
        [-9, 11],
        [-4, 10],
        [0, 8],
        [5, 10],
        [10, 11],
        [14, 8],
        [16, 4],
    ]
    if lod:
        sections = sections[:: 2 if lod == 1 else 4]
    loops = []
    for x, r in sections:
        loops.append(
            np.column_stack(
                [x + 2.8 * np.sin(a), r * np.sin(a) + 0.09 * x, -5 + r * np.cos(a)]
            )
        )
    p = np.vstack(loops)
    f = grid(len(loops), count + 1)
    f = f // (count + 1) * count + f % (count + 1) % count
    cap = np.array([[0, i, i + 1] for i in range(1, count - 1)])
    f = np.vstack([f, cap[:, ::-1], cap + (len(loops) - 1) * count])
    mesh.add("strap", anchor + p, f[:, ::-1])
    for side in [-1, 1]:
        along, across = [(10, 6), (6, 4), (4, 2)][lod]
        rows = []
        for t in np.linspace(0, 1, along):
            u = np.linspace(-1, 1, across + 1)
            width = 6 + 4 * np.sin(t * 2.4)
            x = (
                side * (6 + (20 if side < 0 else 29) * t + 4 * np.sin(3 * t))
                + width * u
            )
            y = (
                -(54 if side < 0 else 39) * t
                + side * u * (5 + 4 * t)
                + 4 * abs(u) * t**6
            )
            z = (
                -8
                - 35 * t
                - 4 * np.sin(5 * t + side)
                + 4 * u * np.sin(4 * t)
                + 2.5 * u**2
            )
            rows.append(np.column_stack([x, y, z]))
        p = np.vstack(rows) + anchor
        f = grid(along, across + 1)
        mesh.add("strap", p, f)
    return mesh


def build():
    for style in ["bandana", "headband-narrow", "headband-wide"]:
        for lod, level in enumerate(LEVELS):

            def parts(hat, style=style, lod=lod):
                if style == "bandana":
                    return {
                        "bandana": wrap(style, lod, hat),
                        "bandana_tie": tie(lod, hat),
                    }
                return {"headband": wrap(style, lod, hat)}

            bare = parts(None)
            fits = {"under_cap": parts("cap")}
            fits["under_helmet"] = parts("helmet")
            color = (0.68, 0.054, 0.022) if style == "bandana" else (0.035, 0.123, 0.48)
            save(style, level, bare, [material(key, color, 0.87) for key in bare], fits)
