"""Hockey-style catcher kit. Run python -m hockey.build_mask from scripts/characters.

Original geometry, GPL-3.0-only. Measurements and wearer references in PR 850,
review 6562927166. Product photos for observation only, no redistribution:
https://all-starsports.com/products/mvp-pro-helmet-large
https://smashitsports.com/products/all-star-mvp-pro-catchers-helmet
https://spcsports.com/products/all-star-mvp-pro-series-baseball-catchers-helmet-mvp5-m
See docs/broadcast/assets.md for rig, wearer and review picture credits.
"""

import numpy as np

from .gear import LEVELS, Mesh, band, grid, rim, save, unit


def shell(mesh, lod):
    # Horizontal sections from the face edge, around the ear, to the open back.
    # y, half-width, front x/z, widest z, rear x/z. Front cutout between rows 2 and 7.
    # At the jaw the cutaway starts earlier to clear the widest cheek and long hair.
    rows = [
        (1564, 36, 0, 182, 154, 31, 143),
        (1580, 53, 0, 188, 139, 49, 119),
        (1610, 79.8, 0, 189, 126, 78, 110),
        (1640, 89.6, 78, 134, 105, 89, 96),
        (1670, 102, 84, 116, 65, 101, 26),
        (1700, 108, 84, 98, 20 if lod == 2 else 44, 80 if lod == 2 else 78, -55),
        (1730, 108, 82, 92, 19 if lod == 2 else 39, 73, -55),
        (1756, 107, 0, 178, 41, 73, -55),
        (1790, 100, 0, 166, 44, 66, -55),
        (1808, 92, 0, 153, 48, 50, -55),
        (1820, 83, 0, 141, 50, 0, -47),
        (1845, 53, 0, 109, 51, 0, -9),
        (1857, 30, 0, 82, 51, 0, 19),
    ]
    flank = [7, 4, 2][lod]
    front = [6, 3, 2][lod]

    n = flank + front
    points, faces, index = [], [], {}
    vents = []
    for r, (y, width, x0, z0, mid, x1, z1) in enumerate(rows):
        open_face = 2 < r < 7
        # End of the brow and chin bridge meets the sloping cheeks.
        lip = {0: (24, 171), 1: (39, 169), 2: (69, 151), 7: (86, 102)}.get(r)
        if not lip:
            lip = (x0, z0) if open_face else (width * 0.78, mid + (z0 - mid) * 0.63)
        for j in range(-n, n + 1):
            k = abs(j)
            if open_face and k < front:
                continue
            if k <= front:
                u = k / front
                x = lip[0] * np.sin(u * 1.06) / np.sin(1.06)
                z = z0 + (lip[1] - z0) * (1 - np.cos(u * 1.06)) / (1 - np.cos(1.06))
            else:
                split = max(1, round(flank * 0.43))
                if k <= front + split:
                    t = (k - front) / split
                    x = width - (width - lip[0]) * (1 - t) ** 2
                    z = lip[1] + t * (mid - lip[1])
                else:
                    t = (k - front - split) / (flank - split)
                    x = width - (width - x1) * t**2
                    z = mid + t * (z1 - mid)
            h = y
            if r >= 10 and k == n:
                x = 0
            if r >= 8 and k in (max(1, front // 2), front):
                h += 2.0
            if r == 9 and k > front:
                h += 3 * (k - front) / flank
            if r == 7 and k <= front:
                h += 5 * (1 - (k / front) ** 2)
            if r == 2 and k >= front:
                z += 3
            if r == 2 and k <= front:
                h -= 5 * (1 - (k / front) ** 2)
            if r >= 10 and j == -n:
                continue
            index[r, j] = len(points)
            points.append([np.sign(j) * x, h, z])
        if r >= 10:
            index[r, -n] = index[r, n]
        if r:
            for j in range(-n, n):
                if 3 <= r <= 7 and -front <= j < front:
                    continue
                a, b, c, d = [
                    index[key]
                    for key in [(r - 1, j), (r - 1, j + 1), (r, j), (r, j + 1)]
                ]
                # Channel walls replace the panel, so there is no skin over the recess.
                slot = min(abs(j), abs(j + 1))
                if (
                    lod < 2
                    and r in ((9, 10) if lod == 0 else (9,))
                    and slot in ((1, 4, 7) if lod == 0 else (0, 2, 4))
                ):
                    vents.append((a, b, c, d, r))
                    continue
                faces.extend([[a, b, c], [b, d, c]])
    # Lip over the plate. The open channel below is for hair and elastic.
    centre = len(points)
    points.append([0, 1808, -55])
    faces.extend(
        [[index[9, n], centre, index[10, n]], [centre, index[9, -n], index[10, n]]]
    )
    top = len(points)
    points.append([0, 1862, 51])
    for j in range(-n, n):
        faces.append([index[12, j], index[12, j + 1], top])
    p = np.array(points, float)
    f = np.array(faces)
    mesh.add("helmet", p, f)
    inside = p - unit(p - [0, 1710, 45]) * 4
    if lod < 2:
        closed = (
            faces
            + [[a, b, c] for a, b, c, d, r in vents]
            + [[c, b, d] for a, b, c, d, r in vents]
        )
        rim(mesh, p, closed, inside)
        if lod == 0:
            mesh.add("lining", inside, f[:, ::-1])
        for a, b, c, d, r in vents:
            lower = 0.06 if r == 9 else 0
            upper = 0.94 if r == 10 or lod == 1 else 1
            lo = p[[a, b]] * (1 - lower) + p[[c, d]] * lower
            hi = p[[a, b]] * (1 - upper) + p[[c, d]] * upper
            # Split both ends around the central channel, taper at the top.
            v = []
            for pair, span in [
                (lo, 0.21 if r == 9 else 0.16),
                (hi, 0.09 if upper < 1 else 0.16),
            ]:
                mid = pair.mean(0)
                dx = (pair[1] - pair[0]) * span
                v.extend([mid - dx, mid + dx])
            outer = np.array(v)
            edge = [p[a], p[b], p[c], p[d], *outer]
            f = [[0, 4, 2], [2, 4, 6], [1, 3, 5], [3, 7, 5]]
            if lower:
                f.extend([[0, 1, 4], [4, 1, 5]])
            if upper < 1:
                f.extend([[6, 7, 2], [2, 7, 3]])
            mesh.add("helmet", edge, f)
            recess = outer - unit(outer - [0, 1710, 45]) * 3
            wall = [[0, 1, 2], [2, 1, 3], [0, 4, 2], [2, 4, 6], [1, 3, 5], [3, 7, 5]]
            mesh.add("lining", [*recess, *outer], wall)
    # Handed foam wedges taper down toward the chin cup.
    for s in (-1, 1):
        sections = [
            (1612, 57, 178),
            (1645, 66, 157),
            (1680, 73, 112),
            (1720, 78, 94),
            (1756, 78, 96),
        ]
        if lod == 2:
            sections = sections[::2]
        v = []
        for y, x, z in sections:
            depth = 12 if y < 1660 else 16
            wide = 16 if y <= 1645 else 12
            v.extend(
                [
                    [s * x, y, z],
                    [s * (x + wide), y, z - depth],
                    [s * (x + wide), y, z - depth - 12],
                    [s * max(x, 72), y, z - 22],
                ]
            )
        f = []
        for a in range(0, len(v) - 4, 4):
            for j in range(4 if lod < 2 else 2):
                i, k = a + j, a + (j + 1) % 4
                f.extend([[i, k, i + 4], [i + 4, k, k + 4]])
        mesh.add("lining", v, np.array(f)[:, ::s])
    for r in [2, 7]:
        line = inside[[index[r, j] for j in range(-front, front + 1)]]
        line[:, 1] += 3 if r == 2 else 4
        if r == 2:
            line[:, 2] += 4
        mesh.sweep("pad" if r == 2 else "lining", line, 8, 4 if lod < 2 else 3)


def back(mesh, lod):
    # The nape guard has its own convex front and padded back.
    rows = [
        (1663, 39, -71),
        (1680, 53, -73),
        (1725, 57.5, -75),
        (1770, 55, -72),
        (1792, 44, -66),
    ]
    if lod == 2:
        rows = rows[::2]
    count = [9, 7, 5][lod]
    # Curve the ends away from the corners, retaining full height at the spine.
    p = np.array(
        [
            [
                w * t,
                y + (8 if y == 1663 else -6 if y == 1792 else 0) * t**4,
                z + 13 * t * t,
            ]
            for y, w, z in rows
            for t in np.linspace(-1, 1, count)
        ]
    )
    f = grid(len(rows), count)[:, ::-1]
    mesh.add("helmet", p, f)
    if lod == 0:
        rim(mesh, p, f.tolist(), p + [0, 0, 4], "lining")
        mesh.add("lining", p + [0, 0, 4], f[:, ::-1])
    for sign in (-1, 1):
        for y, z in [(1712, -70), (1762, -67)]:
            path = np.array(
                [
                    [sign * x, y, d]
                    for x, d in [
                        (42, z),
                        (55, z + 5),
                        (70, -51),
                        (80 if y == 1712 else 74, -35),
                    ]
                ]
            )
            band(
                mesh,
                path - [0, 12.5, 0],
                path + [0, 12.5, 0],
                unit(path - [0, y, 44]),
                lod == 0,
            )
    path = np.array([[0, 1781, -66], [0, 1790, -68], [0, 1807, -51], [0, 1810, -29]])
    band(
        mesh,
        path - [12.5, 0, 0],
        path + [12.5, 0, 0],
        unit(path - [0, 1730, 44]),
        lod == 0,
    )


def cage(mesh, lod):
    sides = [6, 4, 3][lod]
    # Two depths. The lower box steps forward from the sight rail under the eyes.
    # height, frame half-width, anchor depth, rail depth, inner upright x
    bars = [
        (1584, 47, 159, 200, 27),
        (1628, 77, 138, 205, 38),
        (1661, 88, 111, 208, 47),
        (1698, 95, 91, 208, 53),
        (1756, 95, 83, 185, 62),
    ]
    if lod == 2:
        bars.pop(1)
    paths = []
    for y, w, z, d, x in bars:
        half = [[0, y, d], [x, y, d - 6], [w, y, z]]
        if lod < 2:
            half.insert(2, [(w + x) * 0.54, y, d - 25])
        path = np.array([[-a, b, c] for a, b, c in half[:0:-1]] + half)
        paths.append(path)
        mesh.sweep("cage", path, 3.5, sides)
    for s in (-1, 1):
        outer = np.array([b[-1] for b in paths])
        upright = np.array([b[len(b) // 2 + 1] for b in paths])
        upright = np.insert(upright, -1, [56, 1715, 182], axis=0)
        mesh.sweep("cage", outer * [s, 1, 1], 3.2, sides)
        mesh.sweep("cage", (upright + [0, 0, 2]) * [s, 1, 1], 3.1, sides)
        if lod == 0:
            for y, w, z in [(1756, 95, 83), (1628, 78, 132)]:
                mesh.sweep("metal", [[s * (w - 6), y, z], [s * (w + 4), y, z]], 5, 6)
    if lod < 2:
        for sign in (-1, 1):
            for y, z in [(1710, 36), (1724, 39), (1738, 42)]:
                mesh.sweep(
                    "lining",
                    [
                        [sign * 107, y - 3, z - 14],
                        [sign * 108.5, y, z],
                        [sign * 107, y + 3, z + 12],
                    ],
                    1.1,
                    4,
                    3,
                )
    mesh.sweep(
        "cage",
        [[0, 1697, 208], [0, 1715, 186], [0, 1754, 186]],
        3,
        sides,
        axis=[1, 0, 0],
    )


def build(level):
    lod = LEVELS.index(level)
    body, guard = Mesh(), Mesh()
    shell(body, lod)
    back(body, lod)
    cage(guard, lod)
    save("hockey", level, body, guard)


if __name__ == "__main__":
    for level in LEVELS:
        build(level)
