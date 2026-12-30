"""Build a separate hockey mask in the player rig's bind space.

Original geometry for BlipIt Legends. Visual references only (product photos
copyright their respective owners, no reuse license assumed or images shipped):
https://all-starsports.com/products/mvp-pro-helmet-large
https://smashitsports.com/products/all-star-mvp-pro-catchers-helmet
https://spcsports.com/products/all-star-mvp-pro-series-baseball-catchers-helmet-mvp5-m

Fit and test inputs from public/broadcast/characters: Microsoft Rocketbox
heads (MIT, LICENSE-rocketbox.txt), MakeHuman rig (CC0), project equipment.
See ../README.md for upstream sources. No scanned gear or decals in the mask.
Review pictures use the project's catcher_crouch pose and existing uniform,
including the adapted CC BY 4.0 cleats credited in the character pipeline.
Model and build script: GPL-3.0-only, like @blipit/scene3d.
"""

# Run from scripts/characters with python -m hockey.build_mask.
# NumPy (BSD-3-Clause) and meshoptimizer (MIT), versions in ../README.md.
import json
from pathlib import Path

import numpy as np
from glb import Writer
from meshops import normals
from part import ZONES

ASSETS = Path(__file__).resolve().parents[3] / "public/broadcast/characters"
LEVELS = ("near", "mid", "far")
REST = ASSETS.parents[2] / "src/motion/skeletonRest.json"
HEAD = list(json.loads(REST.read_text())["bones"]).index("head")


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def unwrap(p, faces, zones):
    """Box unwrap the painted parts. Split at chart boundaries but retain smooth normals."""
    a, b, c = p[faces].transpose(1, 0, 2)
    axis = np.abs(np.cross(b - a, c - a)).argmax(axis=1)
    # Project each triangle along its dominant normal so even the plate returns
    # and the raised vent edges have a nonzero UV derivative.
    chart = np.where(zones[faces[:, 0]] == ZONES.index("helmet"), axis, -1)
    pairs = np.column_stack([faces.ravel(), np.repeat(chart, 3)])
    keys, remap = np.unique(pairs, axis=0, return_inverse=True)
    source, planes = keys.T
    uv = np.zeros((len(keys), 2))
    # Reuse the unmarked interior of the existing catcher's helmet island.
    # All three charts tile the same lacquer, 80 px square plus a mip margin.
    local = (p[source] - [0, 1.710, 0.05]) / 0.32
    for axis, columns in enumerate(((2, 1), (0, 2), (0, 1))):
        mask = planes == axis
        uv[mask] = ([1034, 1725] + 80 * local[mask][:, columns]) / 2048
    return source, remap.reshape(-1, 3), uv


class Mesh:
    """Millimetres, +Z toward the pitcher. Keep material seams split."""

    def __init__(self):
        self.parts = []

    def add(self, zone, points, triangles):
        self.parts.append((zone, np.array(points, float), np.array(triangles, int)))

    def sweep(self, zone, path, radius, sides, flat=None, axis=None):
        p = np.array(path, float)
        tangent = unit(np.gradient(p, axis=0))
        up = axis or ([0, 1, 0] if abs(tangent[0, 1]) < 0.8 else [1, 0, 0])
        u = unit(np.cross(tangent, up))
        v = np.cross(tangent, u)
        angle = np.arange(sides) * (2 * np.pi / sides)
        if flat:
            # Rectangular webbing, thickness along u, width along v.
            a, b = np.sign(np.cos(angle + 0.785)), np.sign(np.sin(angle + 0.785))
        else:
            a, b = np.cos(angle), np.sin(angle)
        rings = (
            p[:, None]
            + u[:, None] * (radius * a[:, None])
            + v[:, None] * ((flat or radius) * b[:, None])
        )
        f = []
        for i in range(len(p) - 1):
            for j in range(sides):
                x, y = i * sides + j, i * sides + (j + 1) % sides
                f.extend([[x, y, x + sides], [y, y + sides, x + sides]])
        end = (len(p) - 1) * sides
        for j in range(1, sides - 1):
            f.extend([[0, j + 1, j], [end, end + j, end + j + 1]])
        self.add(zone, rings.reshape(-1, 3), f)

    def export(self, writer, name):
        vertices, faces, zones = [], [], []
        start = 0
        for zone, p, f in self.parts:
            vertices.extend(p)
            faces.extend(f + start)
            zones.extend([ZONES.index(zone)] * len(p))
            start += len(p)
        p, f = np.array(vertices) * 0.001, np.array(faces)
        zones = np.array(zones)
        source, triangles, uv = unwrap(p, f, zones)
        start = len(source)
        writer.mesh(
            name,
            triangles,
            p[source],
            normals(p, f)[source],
            uv,
            np.tile([HEAD, 0, 0, 0], (start, 1)),
            np.tile([1.0, 0, 0, 0], (start, 1)),
            zones[source],
            np.empty((start, 0, 3)),
            [],
        )
        return len(f)


def shell(mesh, lod):
    # Each section runs from the centreline (or the sight opening) around
    # to the nape. Lift the lower edge behind the jaw to clear the neck.
    half = [10, 11, 6][lod]
    cut = [4, 4, 2][lod]
    rows = [
        # height, width radius, front, rear, rear lift, opening angle
        (1558, 120, 184, -84, 124, 0),
        (1607, 119, 198, -85, 99, 0),
        (1649, 115, 200, -86, 74, 66),
        (1719, 119, 193, -86, 25, 81),
        (1762, 116, 187, -85, 0, 0),
        (1798, 104, 166, -73, 0, 0),
        (1826, 81, 139, -51, 0, 0),
        (1845, 53, 104, -18, 0, 0),
        (1854, 27, 74, 12, 0, 0),
    ]
    if lod == 2:
        rows.pop()
        rows.pop(6)
    else:
        rows.insert(5, (1781, 112, 178, -81, 0, 0))
    points, faces, ids, lining = [], [], {}, []
    for r, (height, width, front, rear, lift, opening) in enumerate(rows):
        for i in range(-half + 1, half + 1):
            j = abs(i)
            if opening and j < cut:
                continue
            # Match the aperture corners to the temples.
            angle = np.deg2rad(
                np.interp(
                    j,
                    [0, cut, half],
                    [0, opening or [34, 44, 66, 81, 76, 72, 68, 66, 66, 66][r], 180],
                )
            )
            c = np.cos(angle)
            x = np.sign(i) * width * np.sin(angle)
            if lod == 2 and r < 4 and c < 0:
                x *= 1.06
            y = height + lift * (1 - c) / 2
            z = (front + rear + (front - rear) * c) / 2
            if r == 0:
                y += 14 * (1 - c * c)
                x *= 1 - 0.28 * max(c, 0) ** 2
            if r == 4:
                y -= 4 * (1 - c * c)
            if lod == 2 and r == 0:
                y += 23 * (1 - c * c)
            if r == 6 and j in (1, 2):
                y += 2
            ids[r, i] = len(points)
            points.append([x, y, z])
        if r:
            for i in range(-half, half):
                if 2 <= r <= 4 and -cut <= i < cut:
                    continue
                a, b = (half if i == -half else i), i + 1
                x, y, z, w = ids[r - 1, a], ids[r - 1, b], ids[r, a], ids[r, b]
                faces.extend([[x, y, z], [z, y, w]])
                if r <= 3 and all(points[k][2] > 15 for k in (x, y, z, w)):
                    lining.extend([[z, y, x], [w, y, z]])
    top = len(points)
    points.append([0, 1857, 43])
    for i in range(-half, half):
        faces.append([ids[r, half if i == -half else i], ids[r, i + 1], top])
    # Roll the open rims inward. Separate normals keep the lip sharp.
    edges = {(a, b) for f in faces for a, b in zip(f, f[1:] + f[:1])}
    border = sorted((a, b) for a, b in edges if (b, a) not in edges)
    mesh.add("helmet", points, faces)
    if lod < 2:
        # Dark inside of the chin and cheek wings, visible from behind.
        used, index = np.unique(lining, return_inverse=True)
        inside = np.array(points)[used]
        mesh.add(
            "lining", inside - unit(inside - [0, 1710, 50]) * 4, index.reshape(-1, 3)
        )
    p = np.array(points)
    if lod < 2:
        # Swept ventilation insets, with a raised leading edge.
        for s in (-1, 1):
            for j in (2, 4):
                a, b, c = p[[ids[6, s * j], ids[6, s * (j + 1)], ids[7, s * j]]]
                n = unit(np.cross(b - a, c - a)) * s
                vent = (
                    np.array(
                        [
                            a + 0.09 * (b - a) + 0.15 * (c - a),
                            a + 0.91 * (b - a) + 0.06 * (c - a),
                            a + 0.07 * (b - a) + 0.62 * (c - a),
                        ]
                    )
                    + n * 1.2
                )
                mesh.add("lining", vent, [[0, 1, 2][::s]])
                mesh.add(
                    "helmet", [*vent, vent[2] + n * 3], [[1, 3, 2][::s], [2, 3, 0][::s]]
                )
    inner = p - unit(p - [0, 1710, 50]) * 7
    if lod < 2:
        for a, b in border:
            mesh.add("lining", [p[a], p[b], inner[a], inner[b]], [[0, 2, 1], [1, 2, 3]])
    # Foam bolsters follow both sides of the opening and the brow.
    for sign in (-1, 1):
        if lod < 2:
            # Taper the cheek pad to the jaw. Keep the front edge behind the
            # cage rail and the outside tucked under the hard shell.
            pad = []
            for y, left, right, front in [
                (1641, 77, 94, 140),
                (1667, 68, 101, 120),
                (1700, 66, 108, 100),
                (1759, 73, 108, 82),
            ]:
                pad.extend(
                    [
                        [sign * x, y, z]
                        for x, z in [
                            (left, front),
                            (right, front - 12),
                            (right, front - 42),
                            (left, front - 26),
                        ]
                    ]
                )
            # The front flap overlaps the chin cushion below the cheekbone.
            pad.extend([[sign * 54, 1616, 174], [sign * 55, 1650, 151]])
            triangles = [
                [0, 16, 17],
                [0, 17, 4],
                [4, 17, 8],
                [0, 1, 16],
                [0, 2, 1],
                [0, 3, 2],
                [12, 13, 14],
                [12, 14, 15],
            ]
            for row in (0, 4, 8):
                for j in range(4):
                    a, b = row + j, row + (j + 1) % 4
                    triangles.extend([[a, b, a + 4], [a + 4, b, b + 4]])
            mesh.add("lining", pad, np.array(triangles)[:, ::sign])
        else:
            # At distance a folded foam panel closes the same ear opening.
            edge = p[[ids[i, sign * cut] for i in (1, 2, 3, 4)]]
            foam = [
                [sign * 71, 1615, 150],
                [sign * 64, 1695, 95],
                [sign * 70, 1762, 84],
            ]
            mesh.add(
                "lining",
                [*edge, *foam],
                [[0, 1, 4], [4, 1, 5], [5, 1, 2], [5, 2, 6], [6, 2, 3]],
            )
    for row in (1, 4):
        line = inner[[ids[row, i] for i in range(-cut, cut + 1)]]
        line[:, 1] += 6 if row == 1 else 0
        if lod == 2:
            line = line[::2]
        mesh.sweep("pad" if row == 1 else "lining", line, 11 if row == 1 else 7, 4)


# Half the width of a strap, and how thick it is.
STRAP, THICK = 10, 3
# Degrees round from the front at which each strap is laid down, from the plate to its end.
TURNS = [(168, 155, 141, 124, 106)] * 2 + [(168, 141, 106)]


def onto(hard, way, start):
    """The outermost point of the hard parts from `start` along `way`."""
    way, start = np.array(way, float), np.array(start, float)
    a, u, v = hard[:, 0], hard[:, 1] - hard[:, 0], hard[:, 2] - hard[:, 0]
    h = np.cross(way, v)
    whole = np.einsum("ij,ij->i", u, h)
    ok = np.abs(whole) > 1e-9
    whole = np.where(ok, whole, 1)
    q = np.cross(start - a, u)
    first, second = np.einsum("ij,ij->i", start - a, h) / whole, q @ way / whole
    far = np.einsum("ij,ij->i", v, q) / whole
    hit = ok & (first >= -1e-6) & (second >= -1e-6) & (first + second <= 1 + 1e-6)
    return start + way * far[hit].max()


def strap(mesh, hard, ways, turned):
    """Webbing that follows the shell. Nobody sees the side that lies on it, so it has none."""
    points = []
    for way, start, wide in ways:
        way, wide = np.array(way, float), np.array(wide, float)
        for edge in (-1, 1):
            at = onto(hard, way, start + edge * wide)
            points.extend([at - way, at + way * THICK])
    faces = [[0, 1, 3], [0, 3, 2]]
    for i in range(0, len(points) - 4, 4):
        for a, b in ((0, 1), (1, 3), (3, 2)):
            faces.extend([[i + a, i + a + 4, i + b], [i + b, i + a + 4, i + b + 4]])
    end = len(points) - 4
    faces.extend([[end, end + 3, end + 1], [end, end + 2, end + 3]])
    mesh.add("strap", points, np.array(faces)[:, ::turned])


def harness(mesh, lod):
    # Raised occipital plate, flared at the top, with a centre spine.
    rows = [(1686, 39, -95), (1730, 58, -101), (1799, 46, -87)]
    p = [
        [x * w, y, z + 17 * x * x - 4 * (x == 0)]
        for y, w, z in rows
        for x in [-1, -0.55, 0, 0.55, 1]
    ]
    f = []
    for i in range(10):
        if i % 5 != 4:
            f.extend([[i, i + 5, i + 1], [i + 1, i + 5, i + 6]])
    # Return the edges of the plate into the cap.
    loop = [0, 5, 10, 11, 12, 13, 14, 9, 4, 3, 2, 1]
    for i, j in zip(loop, loop[1:] + loop[:1]):
        if lod == 2 and i < 5 and j < 5:
            continue
        f.extend([[j, i, i + 15], [j, i + 15, j + 15]])
    mesh.add("helmet", p + [(x, y, z + 11) for x, y, z in p], f)
    if lod < 2:
        for i in (0, 4):
            mesh.sweep("lining", [p[i + k] for k in [0, 5, 10]], 4, 4)
    # The straps lie on whatever is under them: the plate first, and then the shell.
    hard = np.concatenate(
        [points[f] for zone, points, f in mesh.parts if zone == "helmet"]
    )
    for s in (-1, 1):
        for y, dy in [(1702, 0), (1768, -6)]:
            path = [
                (np.deg2rad(turn), y + dy * share)
                for turn, share in zip(TURNS[lod], np.linspace(0, 1, len(TURNS[lod])))
            ]
            ways = [
                [(s * np.sin(turn), 0, np.cos(turn)), (0, at, 40), (0, STRAP, 0)]
                for turn, at in path
            ]
            strap(mesh, hard, ways, -s)
            if lod == 0:
                end = onto(hard, *ways[-1][:2])
                mesh.sweep(
                    "metal",
                    [
                        [end[0] - s * 4, end[1], end[2] + 2],
                        [end[0] + s * 5, end[1], end[2] + 2],
                    ],
                    5,
                    4,
                )
        if lod == 0:
            # Recessed ear slots and cage anchor studs.
            for y in [1710, 1726]:
                mesh.sweep("lining", [[s * 116, y, 25], [s * 120, y + 5, 53]], 2, 4, 4)
            for y, z in [(1665, 106), (1755, 66)]:
                mesh.sweep("metal", [[s * 109, y, z], [s * 120, y, z]], 5, 4)
    if lod < 2:
        ways = [
            [(0, np.sin(rise), -np.cos(rise)), (0, 1740, 0), (STRAP, 0, 0)]
            for rise in np.deg2rad([22, 34, 46, 58, 70])
        ]
        strap(mesh, hard, ways, 1)


def cage(mesh, lod):
    sides = 3 if lod == 2 else 4
    steps = [6, 6, 4][lod]

    def bar(y):
        ys = [1600, 1640, 1685, 1758]
        depth = np.interp(y, ys, [207, 218, 224, 198])
        side = np.interp(y, ys, [154, 124, 84, 65])
        width = np.interp(y, ys, [89, 106, 114, 111])
        x = np.interp(y, ys, [44, 55, 67, 70])
        half = [[0, y, depth], [x, y, depth - 14], [width, y, side]]
        if steps == 6:
            half.insert(2, [(x + width) * 0.54, y, depth - 44])
        return np.array([[-a, b, c] for a, b, c in half[:0:-1]] + half)

    heights = [1600, 1642, 1693, 1756] if lod < 2 else [1600, 1693, 1756]
    bars = [bar(y) for y in heights]
    for k, path in enumerate(bars):
        mesh.sweep("cage", path, 4 if k in (0, len(bars) - 1) else 3, sides)
    for i in (0, steps // 2 - 1, steps // 2, steps // 2 + 1, steps):
        path = np.array([b[i] for b in bars])
        if i in (0, steps):
            path[:, 0] -= np.sign(path[0, 0])
        else:
            path[:, 2] += 3
            if i != steps // 2:
                path = np.vstack(([np.sign(path[0, 0]) * 30, 1568, 184], path))
            else:
                path = path[2 if lod < 2 else 1 :]
        mesh.sweep("cage", path, 3.4, sides)
    mesh.sweep("cage", [[-30, 1568, 184], [0, 1564, 190], [30, 1568, 184]], 3.4, sides)


def build(level, path):
    lod = LEVELS.index(level)
    body, guard = Mesh(), Mesh()
    shell(body, lod)
    harness(body, lod)
    cage(guard, lod)
    writer = Writer("BlipIt Legends | GPL-3.0-only")
    count = body.export(writer, "hockey_shell") + guard.export(writer, "hockey_cage")
    print(level, count, writer.save(path))


if __name__ == "__main__":
    for level in LEVELS:
        build(level, ASSETS / f"hockey-{level}.glb")
