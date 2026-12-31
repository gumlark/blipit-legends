"""Original shield and twin-lens sports frames. Coordinates in mm. GPL-3.0-only."""

from copy import deepcopy

import numpy as np
from accessory import material, save
from hockey.gear import LEVELS, Mesh, grid, unit
from scipy.interpolate import PchipInterpolator


def tube(mesh, path, radii, sides, up, zone="cage", blade=False):
    """Rounded, tapering sections along the brow, rim or temple."""
    p = np.asarray(path, float)
    tangent = unit(np.gradient(p, axis=0))
    a = unit(np.cross(tangent, up))
    b = np.cross(tangent, a)
    angle = (np.arange(sides) + 0.5) * (2 * np.pi / sides)
    u = np.cos(angle)[:, None] * a[:, None]
    v = np.sin(angle)[:, None] * b[:, None]
    w, h = np.broadcast_to(radii, (len(p), 2)).T[:, :, None, None]
    if blade and sides > 3:
        # A rounded rectangular section leaves a flat outside on the arm.
        # The dual exponent gives the normal of the superellipse.
        def section(power):
            c, s = np.cos(angle), np.sin(angle)
            return (np.sign(c) * abs(c) ** power)[:, None] * a[:, None], (
                np.sign(s) * abs(s) ** power
            )[:, None] * b[:, None]

        u, v = section(0.45)
    points = p[:, None] + u * w + v * h
    if blade and sides > 3:
        u, v = section(1.55)
    shading = unit(u / w + v / h)
    rows = len(p) - 1
    cells = grid(rows + 1, sides + 1)
    f = cells // (sides + 1) % len(p) * sides + cells % (sides + 1) % sides
    mesh.add(zone, points.reshape(-1, 3), f, shading.reshape(-1, 3))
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
    "flat": PchipInterpolator(
        [0, 5, *X[1:]], [172, 171.3, 169, 164, 163, 159, 151, 144, 134, 122, 112]
    ),
    "clear": PchipInterpolator(
        [0, 5, *X[1:]], [172, 171.3, 169, 164, 163, 158, 151, 144, 136, 126, 116]
    ),
}


def surface(style, x, y):
    curve = BEND[style]
    # Cant the upper edge over the brow. Keep the optical axis level.
    h = (y - 1719) / 20
    z = curve(abs(x)) + 2 * h + 2.5 * h * h
    n = np.stack(
        [-np.sign(x) * curve(abs(x), 1), -0.1 - 0.25 * h, np.ones_like(x)], axis=-1
    )
    if style != "wrap":
        # Ease the thicker rims over the bridge of high noses and brows.
        # The offset and its slope both vanish on the pupil line.
        width = np.where(h < 0, 20, 34)
        relief = np.where(h < 0, 6.8, 3.35) * np.exp(-((x / width) ** 4))
        # Keep the flat top from flaring out between the eyebrows.
        centre = np.where(h > 0, np.exp(-((x / 9) ** 2)), 0)
        n[..., 0] -= relief * h * h * centre * 2 * x / 9**2
        relief *= 1 - centre
        z += relief * h * h
        n[..., 0] += 4 * x**3 * relief * h * h / width**4
        n[..., 1] -= relief * h / 10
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


# Clockwise from the bridge, in mm above or below the eye line. The
# opening and the outside are independent, so the brow can carry more
# material than the edge over the cheek. Both halves meet at x = 0.
FLAT = [
    # inner x, y, outer x, y
    (13, 14, 0, 24),
    (18, 16.5, 16, 24),
    (26, 17, 26, 24),
    (40, 17, 40, 24),
    (54, 17, 55, 24),
    (59, 16, 60, 23.8),
    (62.5, 13, 65, 20),
    (64, 8, 68, 14),
    (64, 1, 69, 4),
    (62, -10, 67, -9),
    (59, -17, 64, -19),
    (54, -21, 58, -24.8),
    (45, -23, 46, -27.5),
    (33, -23.5, 32, -28),
    (24, -23, 22, -27),
    (18, -21, 14, -23),
    (15, -16, 10, -16),
    (12, -5, 7, -5),
    (10.5, 4, 5, 4),
    (11, 11, 0, 10),
]
PROTECTIVE = [
    (14, 12, 0, 19),
    (18, 15, 14, 21.5),
    (24, 17, 23, 23.5),
    (36, 18, 36, 24),
    (48, 17.5, 50, 23.8),
    (57, 16, 60, 22.5),
    (62, 13, 66, 19),
    (64, 8, 68, 13),
    (65, 1, 69.5, 2),
    (63, -7, 68, -8),
    (59, -13, 65, -16),
    (53, -18, 58, -21.5),
    (44, -21, 46, -26),
    (33, -22.5, 32, -28),
    (25, -22, 22, -27),
    (19, -19, 14, -23),
    (16, -14, 10, -16),
    (13, -5, 7, -6),
    (11.5, 3, 4, 3),
    (12, 8, 0, 6),
]


def contours(style, lod):
    outline = np.array(PROTECTIVE if style == "clear" else FLAT, float)
    outline[:, 1::2] += 1719
    if lod == 0:
        # Retain every corner and roll each transition into the next.
        knots = np.arange(len(outline))
        outline = PchipInterpolator(knots, outline)(np.arange(0, knots[-1] + 0.5, 0.5))
    elif lod == 2:
        outline = outline[[0, 2, 5, 6, 8, 10, 11, 13, 15, 16, 18, 19]]
    return outline[:, :2], outline[:, 2:]


def twin(frame, lenses, lod, style):
    inner, outer = contours(style, lod)
    count = len(inner)
    # The optical surface meets the inner wall at depth 0. Ring and
    # lens share edge samples even in the far version.
    rings = [5, 3, 1][lod]
    centre = np.array([37, 1719])
    xy = centre + np.linspace(1 / rings, 1, rings)[:, None, None] * (inner - centre)
    points = np.vstack([centre, xy.reshape(-1, 2)])
    p, n = surface(style, *points.T)
    k = np.arange(count)
    faces = np.column_stack([k * 0, (k + 1) % count + 1, k + 1])
    if rings > 1:
        cells = grid(rings, count + 1)
        faces = np.vstack(
            [faces, 1 + cells // (count + 1) * count + cells % (count + 1) % count]
        )

    # Mill the lens recess and a broad, gently bevelled face into one
    # piece of plastic. Round the return toward the cheek.
    section = [
        [
            (0, -1.8),
            (0, 1.7),
            (0.12, 3),
            (0.82, 3.5),
            (1, 2.5),
            (1, -1.6),
            (0.82, -2.5),
            (0.16, -2.5),
        ],
        [(0, -1.9), (0, 2), (0.19, 3.2), (0.88, 3.2), (1, 1.8), (1, -2)],
        [(0, -1.7), (0, 3), (1, 3), (1, -1.7)],
    ][lod]
    rows = []
    for t, depth in section:
        xy = inner + (outer - inner) * t
        rim, _ = surface(style, *xy.T)
        # Broaden the wall where it turns back toward the hinge.
        rim[:, 2] += depth * (1 + 0.75 * np.clip((xy[:, 0] - 50) / 17, 0, 1))
        rows.append(rim)
    rows = np.array(rows)
    cells = grid(len(rows) + 1, count + 1)
    cells = cells // (count + 1) % len(rows) * count + cells % (count + 1) % count
    # No internal wall across the join at the centre of the bridge.
    seam = next(i for i, (t, _) in enumerate(section) if t == 1)
    cells = np.delete(
        cells, [2 * ((seam + 1) * count - 1), 2 * (seam + 1) * count - 1], axis=0
    )
    normals = unit(
        np.cross(
            np.roll(rows, -1, 1) - np.roll(rows, 1, 1),
            np.roll(rows, -1, 0) - np.roll(rows, 1, 0),
        )
    )
    # The bridge is symmetric across its centreline. Suppress the
    # false crease where the two halves meet.
    if lod == 0:
        for i in [2, 3]:
            _, face = surface(style, *rows[i, :, :2].T)
            normals[i] = unit(normals[i] + 1.6 * face)
        # Continue the broad front surface right across the bridge.
        normals[3, [0, -1]] = face[[0, -1]]
    _, normals[seam, [0, -1]] = surface(style, *rows[seam, [0, -1], :2].T)
    normals[seam : seam + 2, [0, -1], 0] = 0
    normals = unit(normals)
    for side in [-1, 1]:
        sign = [side, 1, 1]
        lenses.add("metal", p * sign, faces[:, ::side], n * sign)
        frame.add(
            "cage",
            rows.reshape(-1, 3) * sign,
            cells[:, ::side],
            normals.reshape(-1, 3) * sign,
        )


def saddle(frame, lod, sides):
    # One padded bridge with its ends rolling down each side of the
    # nose. The rear contacts use the same seat as the sunglasses.
    half = np.array(
        [
            [5, 1724, 169],
            [8, 1721, 165],
            [9.7, 1715, 158],
            [9.6, 1711, 154.2],
            [10.2, 1709, 154.8],
        ]
    )
    if lod == 2:
        half = half[[0, 2, 4]]
    path = np.vstack([half[::-1] * [-1, 1, 1], [0, 1727, 171], half])
    tube(frame, path, (3.15, 3.25), sides, [0, 0, 1], zone="pad")


def rests(frame, lod, sides, style):
    # Small integral pads. Start inside the rim and turn in alongside the
    # nasal bridge, with a wider contact patch and a rolled-off end.
    for s in [-1, 1]:
        start = [9, 1717, 171] if style == "wrap" else [8, 1718, 170]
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
        "flat": [66.8, 1726, 128],
        "clear": [66.8, 1726, 130],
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
    blade = style != "wrap"
    if blade:
        path[:6, 1] = [1726, 1726, 1726, 1726, 1727, 1728]
    if fit == "wide":
        path[1:, 0] += [1, 3, 5, 6, 6, 6, 6, 6, 6, 6, 6]
    elif fit == "under_helmet":
        path[1:, 0] = [68, 69, 70, 72, 74, 76, 77, 76, 74, 73, 72]
        if blade:
            path[:4, 1] -= [1.8, 2.8, 1.8, 0.5]
        if lod == 2:
            path[7:, 0] -= [3, 5, 7, 8, 9]
    elif fit == "on_brim":
        path[1:, 0] = [74, 77, 79, 81, 82, 83, 83, 83, 82, 82, 82]
    widths = [3.5, 4.4, 4.5, 4, 3.4, 3, 2.8, 2.9, 3.2, 3.2, 2.7, 1.25]
    if blade:
        widths = [7.6, 9.3, 8.6, 7.9, 6.4, 5.4, 4.9, 4.8, 4.6, 4.3, 3.1, 1.7]
    keep = [range(len(path)), [0, 1, 2, 4, 6, 8, 10, 11], [0, 2, 5, 7, 11]][lod]
    for side in [-1, 1]:
        line = path[list(keep)] * [side, 1, 1]
        dims = [(2.1 if blade else 1.75, widths[i]) for i in keep]
        if blade:
            dims[0] = (0.95, widths[0])
        tube(
            frame,
            line,
            dims,
            8 if blade and lod == 1 else sides,
            [0, 1, 0],
            blade=blade,
        )
        if lod < 2:
            hinge = line[2]
            tube(
                frame,
                [hinge, hinge + [side * (2.65 if blade else 2.2), 0, 0]],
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
                twin(base, lenses, lod, style)
            if clear:
                saddle(base, lod, sides)
            else:
                rests(base, lod, sides, style)
            variants = {}
            for fit in ["default", "wide", "under_helmet", "on_brim"]:
                frame = deepcopy(base)
                arms(frame, lod, sides, style, fit)
                parts = {"glasses_frame": frame, "glasses_lens": lenses}
                if fit == "on_brim":
                    parts["glasses_lens"] = deepcopy(lenses)
                    lift = {"wrap": 69.8, "flat": 75.2, "clear": 75.2}[style]
                    for part in parts.values():
                        for _, points, _ in part.parts:
                            points += [0, lift, 24]
                variants[fit] = parts
            materials = [
                material(
                    "frame", (0.024, 0.034, 0.055), 0.36 if style == "wrap" else 0.62
                ),
                material(
                    "lens", tint, 0.115, 0.0 if clear else 0.69, 0.12 if clear else 1.0
                ),
            ]
            save(name, level, variants.pop("default"), materials, variants)
