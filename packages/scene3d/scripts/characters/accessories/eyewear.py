"""Original shield and twin-lens sports frames. Coordinates in mm. GPL-3.0-only."""

from copy import deepcopy

import numpy as np
from accessory import material, save
from hockey.gear import LEVELS, Mesh, grid, unit
from scipy.interpolate import PchipInterpolator


def tube(mesh, path, radii, sides, up, loop=False, zone="cage"):
    """Rounded, tapering sections along the brow, rim or temple."""
    p = np.asarray(path, float)
    tangent = unit(
        np.roll(p, -1, 0) - np.roll(p, 1, 0) if loop else np.gradient(p, axis=0)
    )
    a = unit(np.cross(tangent, up))
    b = np.cross(tangent, a)
    angle = (np.arange(sides) + 0.5) * (2 * np.pi / sides)
    u = np.cos(angle)[:, None] * a[:, None]
    v = np.sin(angle)[:, None] * b[:, None]
    w, h = np.broadcast_to(radii, (len(p), 2)).T[:, :, None, None]
    points = p[:, None] + u * w + v * h
    shading = unit(u / w + v / h)
    rows = len(p) if loop else len(p) - 1
    cells = grid(rows + 1, sides + 1)
    f = cells // (sides + 1) % len(p) * sides + cells % (sides + 1) % sides
    mesh.add(zone, points.reshape(-1, 3), f, shading.reshape(-1, 3))
    if not loop:
        ends = np.array([[0, k, k + 1] for k in range(1, sides - 1)])
        for i, sign in [(0, -1), (-1, 1)]:
            mesh.add(
                zone, points[i], ends[:, ::sign], np.tile(tangent[i] * sign, (sides, 1))
            )


# Brow and cheek sections across the 35 near heads, from centre to hinge.
# At the pupil (x = 33), the lids are at z = 150 and the lens is at 163.
X = [0, 10, 20, 33, 45, 55, 60, 65, 69, 72]
BEND = {
    "wrap": PchipInterpolator(X, [174, 170, 165, 163, 158, 151, 146, 137, 126, 116]),
    "flat": PchipInterpolator(X, [173, 169, 164, 163, 159, 151, 144, 134, 122, 112]),
    "clear": PchipInterpolator(X, [173, 169, 164, 163, 158, 151, 143, 133, 121, 111]),
}


def surface(style, x, y):
    curve = BEND[style]
    # Cant the upper edge over the brow. Keep the optical axis level.
    h = (y - 1719) / 20
    z = curve(abs(x)) + 2 * h + 2.5 * h * h
    n = np.stack(
        [-np.sign(x) * curve(abs(x), 1), -0.1 - 0.25 * h, np.ones_like(x)], axis=-1
    )
    return np.stack([x, y, z], axis=-1), unit(n)


def shield(frame, lenses, lod, sides):
    stations = [0, 5, 10, 16, 22, 36, 53, 61, 66, 69, 71]
    top = [1740, 1740, 1740, 1740, 1740, 1740, 1738, 1735, 1732, 1730, 1729]
    bottom = [1723, 1722, 1716, 1704, 1698, 1696, 1697, 1700, 1706, 1712, 1721]
    half = [
        np.linspace(0, 71, 29),
        np.linspace(0, 71, 16),
        np.array([0, 7, 16, 23, 41, 57, 65, 71]),
    ][lod]
    x = np.r_[-half[:0:-1], half]
    heights = [PchipInterpolator(stations, edge)(abs(x)) for edge in [bottom, top]]
    rows = [6, 4, 2][lod]
    y = np.linspace(*heights, rows)
    p, n = surface("wrap", np.broadcast_to(x, y.shape), y)
    lenses.add("metal", p.reshape(-1, 3), grid(rows, len(x)), n.reshape(-1, 3))
    tube(frame, p[-1], (2.65, 2.3), sides, [0, 1, 0])
    bridge = np.array(
        [-20, -15, -9, -5, 0, 5, 9, 15, 20] if lod < 2 else [-20, -9, 0, 9, 20]
    )
    path = surface("wrap", bridge, PchipInterpolator(stations, bottom)(abs(bridge)))[0]
    tube(frame, path, (1.9, 2.25), sides, [0, 0, 1])


def twin(frame, lenses, lod, sides, style):
    clear = style == "clear"
    steps = [44, 24, 12][lod]
    rings = [5, 3, 1][lod]
    t = np.arange(steps) * 2 * np.pi / steps

    def rounded(a):
        return np.sign(a) * abs(a) ** (0.72 if clear else 0.62)

    wide = rounded(np.cos(t))
    high = rounded(np.sin(t))
    x = (37 if clear else 38) + (26.5 if clear else 28) * wide + high * 1.1
    y = 1718 + (17 if clear else 18.5) * high + wide * (1.5 if clear else 2.5)
    outline = np.column_stack([x, y])
    centre = outline.mean(0)
    xy = centre + np.linspace(1 / rings, 1, rings)[:, None, None] * (outline - centre)
    points = np.vstack([centre, xy.reshape(-1, 2)])
    p, n = surface(style, *points.T)
    k = np.arange(steps)
    faces = np.column_stack([k * 0, k + 1, (k + 1) % steps + 1])
    if rings > 1:
        cells = grid(rings, steps + 1)[:, ::-1]
        faces = np.vstack(
            [faces, 1 + cells // (steps + 1) * steps + cells % (steps + 1) % steps]
        )
    for side in [-1, 1]:
        sign = [side, 1, 1]
        lenses.add("metal", p * sign, faces[:, ::side], n * sign)
        r = np.full_like(high, 1.58) if clear else 2.35 + (high + 1) * 0.32
        tube(frame, p[-steps:] * sign, np.column_stack([r, r]), sides, [0, 0, 1], True)
    bridge = [
        [-11, 1723, 169],
        [-6, 1726, 173],
        [0, 1727, 174],
        [6, 1726, 173],
        [11, 1723, 169],
    ]
    tube(frame, bridge, (1.65, 1.65) if clear else (2.5, 2.2), sides, [0, 1, 0])


def rests(frame, lod, sides, style):
    # Small integral pads. Start inside the rim and turn in alongside the
    # nasal bridge, with a wider contact patch and a rolled-off end.
    for s in [-1, 1]:
        start = [9, 1717, 171] if style == "wrap" else [10, 1718, 169]
        path = [
            start,
            [11, 1717, 164],
            [9.7, 1715, 158],
            [9.6, 1711, 154.2],
            [10.2, 1709, 154.8],
        ]
        section = [(1.45, 1.5), (1.4, 1.4), (2.7, 1.6), (2.5, 1.7), (1.1, 1.15)]
        if lod == 2:
            path, section = path[::2], section[::2]
        tube(frame, np.array(path) * [s, 1, 1], section, sides, [1, 0, 0], zone="pad")


def arms(frame, lod, sides, style, fit):
    # Start in the actual lens rim, then arch above the ear and hook inward.
    turn = {
        "wrap": [70, 1729, 122],
        "flat": [65, 1727, 134],
        "clear": [62.8, 1726, 139],
    }[style]
    path = np.array(
        [
            turn,
            [70, 1729, 121],
            [72, 1729, 109],
            [74, 1729, 98],
            [77, 1729, 84],
            [79, 1729, 70],
            [80, 1728, 56],
            [80, 1726, 44],
            [79, 1721, 33],
            [77, 1712, 24],
            [76, 1706, 19],
            [75, 1705, 17],
        ],
        float,
    )
    if style == "wrap":
        path[1] = [71, 1728, 117]
        path[2] = [72, 1727, 106]
    if fit == "wide":
        path[1:, 0] += [1, 3, 5, 6, 6, 6, 6, 6, 6, 6, 6]
    elif fit == "under_helmet":
        path[1:, 0] = [68, 69, 70, 72, 74, 76, 77, 76, 74, 73, 72]
        if lod == 2:
            path[7:, 0] -= [3, 5, 7, 8, 9]
    elif fit == "on_brim":
        path[1:, 0] = [74, 77, 79, 81, 82, 83, 83, 83, 82, 82, 82]
    widths = [3.5, 4.4, 4.5, 4, 3.4, 3, 2.8, 2.9, 3.2, 3.2, 2.7, 1.25]
    keep = [range(len(path)), [0, 1, 2, 4, 6, 8, 10, 11], [0, 2, 5, 7, 11]][lod]
    for side in [-1, 1]:
        line = path[list(keep)] * [side, 1, 1]
        dims = [(1.75, widths[i] * (0.76 if style == "clear" else 1)) for i in keep]
        tube(frame, line, dims, sides, [0, 1, 0])
        if lod < 2:
            hinge = line[2]
            tube(
                frame,
                [hinge, hinge + [side * 2.2, 0, 0]],
                (1.45, 1.45),
                sides,
                [0, 1, 0],
                zone="metal",
            )


def build():
    for name, tint in [
        ("sunglasses-wrap", (0.009, 0.127, 0.21)),
        ("sunglasses-flat", (0.18, 0.043, 0.009)),
        ("glasses-clear", (0.75, 0.91, 1.0)),
    ]:
        style = name.split("-")[-1]
        clear = style == "clear"
        for lod, level in enumerate(LEVELS):
            base, lenses = Mesh(), Mesh()
            sides = [8, 6, 3][lod]
            if style == "wrap":
                shield(base, lenses, lod, sides)
            else:
                twin(base, lenses, lod, sides, style)
            rests(base, lod, sides, style)
            variants = {}
            for fit in ["default", "wide", "under_helmet", "on_brim"]:
                frame = deepcopy(base)
                arms(frame, lod, sides, style, fit)
                parts = {"glasses_frame": frame, "glasses_lens": lenses}
                if fit == "on_brim":
                    parts["glasses_lens"] = deepcopy(lenses)
                    lift = {"wrap": 69.8, "flat": 70.1, "clear": 67.4}[style]
                    for part in parts.values():
                        for _, points, _ in part.parts:
                            points += [0, lift, 24]
                variants[fit] = parts
            materials = [
                material("frame", (0.024, 0.034, 0.055), 0.36),
                material(
                    "lens", tint, 0.115, 0.0 if clear else 0.69, 0.12 if clear else 1.0
                ),
            ]
            save(name, level, variants.pop("default"), materials, variants)
