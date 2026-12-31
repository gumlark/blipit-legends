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


def surface(x, y, wrap):
    # A continuous optical surface, with more curvature at the shield's wings.
    bend, wing = (0.0053, 2.4e-7) if wrap else (0.0030, 1.3e-7)
    z = 191 - bend * x**2 - wing * x**4 - 0.003 * (y - 1700) ** 2
    p = np.stack([x, y, z], axis=-1)
    n = np.stack(
        [2 * bend * x + 4 * wing * x**3, 0.006 * (y - 1700), np.ones_like(x)], axis=-1
    )
    return p, unit(n)


def shield(frame, lenses, lod, sides):
    # The bottom edge comes back up in the centre to clear the nose.
    stations = [0, 5, 10, 16, 22, 36, 53, 66, 74, 78, 80]
    top = [1725, 1725, 1725, 1725, 1725, 1725, 1724, 1723, 1722, 1721, 1719]
    bottom = [1707, 1706, 1699, 1686, 1679, 1676, 1677, 1682, 1691, 1701, 1711]
    half = [
        np.linspace(0, 80, 27),
        np.linspace(0, 80, 15),
        np.array([0, 7, 16, 23, 42, 62, 74, 80]),
    ][lod]
    x = np.r_[-half[:0:-1], half]
    heights = [PchipInterpolator(stations, edge)(abs(x)) for edge in [bottom, top]]
    rows = [6, 4, 2][lod]
    y = np.linspace(*heights, rows)
    p, n = surface(np.broadcast_to(x, y.shape), y, True)
    lenses.add("metal", p.reshape(-1, 3), grid(rows, len(x)), n.reshape(-1, 3))
    tube(frame, p[-1], (3.1, 2.7), sides, [0, 1, 0])
    bridge = np.array(
        [-20, -15, -9, -5, 0, 5, 9, 15, 20] if lod < 2 else [-20, -9, 0, 9, 20]
    )
    path = surface(bridge, PchipInterpolator(stations, bottom)(abs(bridge)), True)[0]
    tube(frame, path, (2.1, 3.0), sides, [0, 0, 1])


def twin(frame, lenses, lod, sides, clear):
    # Rounded square prescription rims and a wider, pitched sunglass aperture.
    steps = [40, 22, 12][lod]
    rings = [4, 2, 1][lod]
    t = np.arange(steps) * 2 * np.pi / steps

    def rounded(a):
        return np.sign(a) * abs(a) ** (0.67 if clear else 0.59)

    wide = rounded(np.cos(t))
    high = rounded(np.sin(t))
    x = (41 if clear else 43) + (31 if clear else 34) * wide + high * 1.8
    y = 1701 + (19 if clear else 21) * high + wide * (1.5 if clear else 3.5)
    outline = np.column_stack([x, y])
    centre = outline.mean(0)
    xy = centre + np.linspace(1 / rings, 1, rings)[:, None, None] * (outline - centre)
    points = np.vstack([centre, xy.reshape(-1, 2)])
    p, n = surface(*points.T, False)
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
        r = (1.9 if clear else 2.6) + (high + 1) * 0.40
        tube(
            frame,
            p[-steps:] * sign,
            np.column_stack([r, 1.15 * r]),
            sides,
            [0, 0, 1],
            True,
        )
    tube(
        frame,
        [
            [-12, 1705, 190],
            [-6, 1709, 191],
            [0, 1710, 191],
            [6, 1709, 191],
            [12, 1705, 190],
        ],
        (2.9, 2.5),
        sides,
        [0, 1, 0],
    )


def arms(frame, lod, sides, wrap, clear, helmet=False):
    start = [78, 1719, 147] if wrap else [72, 1713, 172] if clear else [76, 1716, 169]
    # Taper behind the hinge, then curl down just behind the top of the ear.
    arm = [
        start,
        [81, 1718, 142 if wrap else 163],
        [85, 1718, 131 if wrap else 150],
        [87, 1718, 121],
        [89, 1718, 100],
        [87, 1717, 76],
        [86, 1715, 55],
        [85, 1712, 43],
        [84, 1707, 30],
        [82, 1700, 21],
        [81, 1699, 19],
    ]
    if helmet:
        # Curve in ahead of the padded ear flap, then back out at the ear.
        for point, x in zip(arm[1:7], [78, 77, 77, 79, 84, 86]):
            point[0] = x
            if lod == 2:
                point[1] -= 3
    widths = [4, 6, 6, 5, 4, 3.4, 3.2, 3.3, 3.4, 3, 1.4]
    keep = [range(len(arm)), [0, 1, 2, 4, 6, 8, 10], [0, 1, 4, 6, 10]][lod]
    for s in [-1, 1]:
        path = np.array(arm)[list(keep)] * [s, 1, 1]
        tube(
            frame,
            path,
            [(2.4, widths[i] * (0.78 if clear else 1)) for i in keep],
            sides,
            [0, 1, 0],
        )
        # Short rubber nose rests sit behind the optical surface.
        if lod < 2:
            pad = [
                [s * 9, 1702, 188],
                [s * 12, 1701, 186],
                [s * 15, 1695, 184],
                [s * 18, 1690, 184],
            ]
            tube(frame, pad, (2.6, 3.6), sides, [1, 0, 0], zone="pad")
            hinge = path[2].copy()
            tube(
                frame,
                [hinge, hinge + [s * 3.0, 0, 0]],
                (1.9, 1.9),
                sides,
                [0, 1, 0],
                zone="metal",
            )


def seat(parts):
    """The pupil centres are 1718–1720 mm high. Tip the temples toward the ears."""
    for part in parts.values():
        for _, p, _ in part.parts:
            z = p[:, 2]
            p[:, 1] += 7 + 8.5 * np.clip((z - 55) / 80, 0, 1)
            p[:, 2] -= 11 * np.clip((z - 62) / 70, 0, 1)


def build():
    for style, tint in [
        ("sunglasses-wrap", (0.009, 0.127, 0.21)),
        ("sunglasses-flat", (0.18, 0.043, 0.009)),
        ("glasses-clear", (0.75, 0.91, 1.0)),
    ]:
        wrap = style == "sunglasses-wrap"
        clear = style == "glasses-clear"
        for lod, level in enumerate(LEVELS):
            frame, lenses = Mesh(), Mesh()
            sides = [8, 6, 4][lod]
            if wrap:
                shield(frame, lenses, lod, sides)
            else:
                twin(frame, lenses, lod, sides, clear)
            tucked = deepcopy(frame)
            arms(frame, lod, sides, wrap, clear)
            arms(tucked, lod, sides, wrap, clear, True)
            parts = {"glasses_frame": frame, "glasses_lens": lenses}
            materials = [
                material("frame", (0.024, 0.034, 0.055), 0.36),
                material(
                    "lens", tint, 0.115, 0.0 if clear else 0.69, 0.12 if clear else 1.0
                ),
            ]
            helmet = {"glasses_frame": tucked, "glasses_lens": lenses}
            brim = deepcopy(parts)
            lift = 89.1 if wrap else 85.6 if clear else 89.6
            for part in brim.values():
                for _, p, _ in part.parts:
                    p += [0, lift, 6]
            seat(parts)
            seat({"glasses_frame": tucked})
            save(
                style,
                level,
                parts,
                materials,
                {"under_helmet": helmet, "on_brim": brim},
            )
