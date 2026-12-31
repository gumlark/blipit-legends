"""A tied cloth skullcap and rolled sweatband. Original geometry. GPL-3.0-only."""

import numpy as np
from accessory import material, save
from hockey.gear import LEVELS, Mesh, grid, unit

# Common attachment for both loose ends, in bind millimetres.
ANCHORS = {None: [0, 1709, -46], "cap": [0, 1709, -47], "helmet": [0, 1651, -33]}


def section(hat, lod):
    """Half width, forward and rear radii from z=52, and top of the cloth.
    The low-detail lining cuts across the corners of the skull."""
    if hat == "helmet":
        return [(77, 102, 85, 1837), (74, 99, 83, 1831), (57, 79, 68, 1814)][lod]
    if hat == "cap":
        return [(75, 105, 98, 1837), (74, 104, 96, 1835), (70, 99, 91, 1830)][lod]
    return (81.5, 113, 98, 1849)


def strip(rows, cols, closed=False):
    cells = grid(rows + int(closed), cols + 1)
    return (cells // (cols + 1) % rows) * cols + cells % (cols + 1) % cols


def middle_lining(y, x, z):
    # The classic catcher's middle LOD has a deep support inside the crown.
    u = np.clip((y - 1719) / 76, 0, 1)
    return x * (1 - 0.22 * u), 52 + (z - 52) * (1 - 0.21 * u)


def skullcap(lod, hat):
    """Hem, short sides and one continuous dome, gathered down into the knot."""
    count = [48, 32, 16][lod]
    a = np.arange(count) * 2 * np.pi / count
    c, s = np.cos(a), np.sin(a)
    rear = np.maximum(0, -c)
    x, front, back, top = section(hat, lod)
    hem = 1746 - 7 * s**2 - 43 * rear**2
    if hat == "helmet":
        hem += 8 * np.maximum(0, c) - 60 * rear**3
    if hat == "cap":
        hem += 2 * np.maximum(0, c)
    # Pack samples along the rolled edge and over the turn of the crown.
    side = [
        [
            (0, -2),
            (0, -0.7),
            (0.045, 0.05),
            (0.12, 0.4),
            (0.19, -0.2),
            (0.33, 0.2),
            (0.54, 0),
            (0.76, 0),
        ],
        [(0, -1.6), (0, 0.1), (0.16, 0.3), (0.4, 0), (0.72, 0)],
        [(0, -1.4), (0, 0.1), (0.44, 0)],
    ][lod]
    equator = 1775 if hat != "helmet" or lod < 2 else 1767
    rings = []

    def ring(y, radius, t, edge):
        # A few shallow pleats running diagonally into the nape. Fade
        # them before they reach the top so the pole has a single normal.
        drape = np.sin(3 * a + 3 * t) + 0.55 * np.sin(6 * a - 2 * t)
        fold = (1 - t) ** 2 * np.sin(6 * a + 9 * t) * 1.6 + rear**2 * np.sin(
            13 * a - 4 * t
        ) * 2
        if hat is None:
            # A pair of converging folds under tension along each side.
            h = (y - hem) / (equator - hem)
            phase = (h - 0.16 - 0.18 * s**2) * (1.5 + rear)
            fold += (1.1 + 1.9 * rear) * (
                np.exp(-(((phase - 0.32) / 0.19) ** 2)) - np.exp(-((phase / 0.16) ** 2))
            )
        relief = radius**2 * (fold + 0.5 * drape) * (1 if hat is None else 0.4)
        if hat is None:
            relief -= 2 * rear**2 * np.clip(1 - (y - hem) / 35, 0, 1)
            # Creases fan out from the gathering point to the temples.
            reach = np.maximum(16, 98 * abs(s))
            slope = (y - 1706) / reach
            relief += (
                radius
                * rear
                * np.clip(abs(s) * 6, 0, 1)
                * (
                    3 * np.exp(-(((slope - 0.80) / 0.16) ** 2))
                    - 3.6 * np.exp(-(((slope - 0.58) / 0.14) ** 2))
                    + 2.5 * np.exp(-(((slope - 0.40) / 0.12) ** 2))
                )
            )
        dx = (radius * x + edge + relief) * s
        z = 52 + (radius * np.where(c > 0, front, back) + edge + relief) * c
        if hat == "helmet":
            # Leave the lining only below its bottom return.
            # Draw the gathers inside the foam at the back of the helmet.
            z += 12 * rear * np.clip((1716 - y) / 32, 0, 1)
            z -= (97 - back) * np.clip((1670 - y) / 14, 0, 1) * rear**2
            if lod == 1:
                dx, z = middle_lining(y, dx, z)
        if hat == "cap":
            z -= (99 - back) * np.clip((1727 - y) / 17, 0, 1) * rear**2
        rings.append(np.column_stack([dx, y + 0.7 * radius * drape, z]))

    for t, edge in side:
        ring(hem + (equator - hem) * t, 1, 0.5 * t, edge)
    steps = [12, 7, 4][lod]
    for t in np.arange(steps) / steps:
        theta = t * np.pi / 2
        ring(equator + (top - equator) * np.sin(theta), np.cos(theta), 0.5 + 0.5 * t, 0)
    p = np.array(rings)
    apex = np.array([0, top, 52])
    n = unit(np.cross(np.roll(p, -1, 1) - np.roll(p, 1, 1), np.gradient(p, axis=0)))
    i = np.arange(count)
    last = (len(rings) - 1) * count
    fan = np.column_stack(
        [last + i, last + (i + 1) % count, np.full(count, p.size // 3)]
    )
    mesh = Mesh()
    mesh.add(
        "strap",
        np.vstack([p.reshape(-1, 3), apex]),
        np.vstack([strip(len(p), count), fan]),
        np.vstack([n.reshape(-1, 3), [0, 1, 0]]),
    )
    return mesh


def sweatband(lod, hat):
    """A soft closed section with both edges rolled into the head."""
    count = [52, 36, 20][lod]
    a = np.arange(count) * 2 * np.pi / count
    s, c = np.sin(a), np.cos(a)
    back = np.maximum(0, -c)
    w, front, rear, _ = section(hat, lod)
    low = 1747 - 7 * s**2 - 34 * back**2
    height = 42 - 7 * s**2
    if hat == "cap":
        low += 6 * np.maximum(0, c)
        height = np.minimum(height, 18 - 2 * s**2 + 2 * back)
    elif hat == "helmet":
        low += 10 * np.maximum(0, c)
        height = np.minimum(height, [34, 30, 17][lod])
    profile = [
        [
            (0, -2),
            (0.014, -1),
            (0.044, -0.3),
            (0.09, 0),
            (0.15, 0.12),
            (0.22, -0.18),
            (0.35, 0.18),
            (0.53, 0.2),
            (0.68, -0.14),
            (0.81, 0.08),
            (0.9, 0),
            (0.955, -0.32),
            (0.985, -1),
            (1, -2),
            (0.965, -3),
            (0.04, -3),
        ],
        [
            (0, -2),
            (0.04, -0.4),
            (0.15, 0),
            (0.36, 0.15),
            (0.57, -0.1),
            (0.8, 0.15),
            (0.96, -0.35),
            (1, -2),
            (0.5, -3),
        ],
        [(0, -2), (0.08, 0), (0.5, 0.2), (0.91, 0), (1, -2)],
    ][lod]
    rows = []
    for t, roll in profile:
        wave = np.sin(a * 4 + 1.4 * t) + 0.5 * np.sin(9 * a - 3 * t)
        # Curve back in above the brow and turn the upper edge under.
        bend = (4 + 4 * np.maximum(0, c)) * t * t
        if hat is None:
            bend += 7.5 * np.maximum(0, c) ** 3 * t * t - 3 * back**2 * t
        if hat == "cap" and lod == 2:
            bend += 5 * t
        r = roll - bend + 0.23 * wave
        x, y, z = (
            (w + r) * s,
            low + height * t + 0.6 * wave,
            52 + (np.where(c > 0, front, rear) + r) * c,
        )
        if hat == "helmet" and lod == 1:
            x, z = middle_lining(y, x, z)
        rows.append(np.column_stack([x, y, z]))
    p = np.array(rows)
    n = unit(
        np.cross(
            np.roll(p, -1, 1) - np.roll(p, 1, 1), np.roll(p, -1, 0) - np.roll(p, 1, 0)
        )
    )
    mesh = Mesh()
    mesh.add("strap", p.reshape(-1, 3), strip(len(p), count, True), n.reshape(-1, 3))
    return mesh


def tie(lod, hat):
    """A cinched loop with two different folds hanging from the same anchor."""
    mesh = Mesh()
    anchor = np.array(ANCHORS[hat])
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
    for lod, level in enumerate(LEVELS):
        for tied in [True, False]:
            variants = {}
            for hat in [None, "cap", "helmet"]:
                if tied:
                    variants[hat] = {
                        "bandana": skullcap(lod, hat),
                        "bandana_tie": tie(lod, hat),
                    }
                else:
                    variants[hat] = {"headband": sweatband(lod, hat)}
            color = (0.68, 0.054, 0.022) if tied else (0.035, 0.123, 0.48)
            bare = variants.pop(None)
            save(
                "bandana" if tied else "headband-wide",
                level,
                bare,
                [material(key, color, 0.87) for key in bare],
                {"under_" + k: v for k, v in variants.items()},
            )
