"""Traditional catcher kit, GPL-3.0-only. Run python -m hockey.build_classic.

Reuses helmet.py's dome, OPEN silhouette, shell and foam thicknesses and vent
layout. The short rear bill is the owner's choice. See docs/broadcast/assets.md
for sources. All dimensions below in millimetres unless calling helmet.py.
"""

import helmet
import numpy as np

from .gear import LEVELS, Mesh, band, grid, rim, save, unit

CENTRE = 1000 * helmet.CENTRE


def dome(angle, y):
    """Solve the batting helmet field along a horizontal ray."""
    dx, dz = np.sin(angle), np.cos(angle)
    lower, upper = 0, 145
    for _ in range(22):
        r = (lower + upper) / 2
        inside = helmet.dome(dx * r / 1000, y / 1000, (47 + dz * r) / 1000) < 0
        lower = np.where(inside, r, lower)
        upper = np.where(inside, upper, r)
    return np.stack([dx * r, y, 47 + dz * r], -1)


def bottom(angles):
    # Sample the open side on BOTH halves. Iterate because the nape hugs the head.
    shape = helmet.region(helmet.OPEN)
    edge = helmet.LOW_Y + np.argmax(shape < 0, axis=0) * helmet.STEP
    z = helmet.LOW_Z + np.arange(len(edge)) * helmet.STEP
    y = np.full_like(angles, 1752.0)
    for _ in range(5):
        y = np.interp(dome(angles, y)[:, 2] / 1000, z, edge) * 1000
    return y


def helmet_body(mesh, lod):
    count = [36, 22, 16][lod]
    theta = np.arange(count) * 2 * np.pi / count
    lower = bottom(theta)
    # Leave room for full-length hair at the nape, including the coarse far mesh.
    lower = np.maximum(lower, 1696 if lod < 2 else 1702)
    # A ring on either side of the horizontal elastic, then the rounded crown.
    levels = [
        [1773, 1791, 1808, 1825, 1839, 1851, 1860, 1865],
        [1773, 1800, 1825, 1840, 1856, 1864],
        [1773, 1825, 1856],
    ][lod]
    ys = [lower]
    if lod == 0:
        ys.append(lower + (1758 - lower) * 0.65)
    ys.extend(np.full(count, h) for h in levels)
    p = dome(np.tile(theta, len(ys)), np.concatenate(ys))
    p = np.vstack([p, CENTRE + [0, helmet.HIGH * 1000, 0]])
    f = []
    for row in range(len(ys) - 1):
        for j in range(count):
            a, b = row * count + j, row * count + (j + 1) % count
            f.extend([[a, b, a + count], [b, b + count, a + count]])
    for j in range(count):
        a, b = (len(ys) - 1) * count + j, (len(ys) - 1) * count + (j + 1) % count
        f.append([a, b, len(p) - 1])
    f = np.array(f)
    # Use field normals across the seam and the coarse meshes.
    n = unit(
        np.stack(
            [
                helmet.dome(*((p + axis) / 1000).T)
                - helmet.dome(*((p - axis) / 1000).T)
                for axis in np.eye(3)
            ],
            1,
        )
    )
    mesh.add("helmet", p, f, n)
    inner = p - n * helmet.SHELL * 1000
    if lod < 2:
        rim(mesh, p, f.tolist(), inner, "lining")
    # Inner foam follows the OPEN edge, set slightly above it.
    q = p - n * (helmet.SHELL + helmet.FOAM) * 1000
    q[:count, 1] += 3
    if lod == 0:
        mesh.add("lining", q, f[: 4 * count, ::-1])
    elif lod == 1:
        lower_ring = np.vstack(
            [q[:count], q[(len(ys) - 2) * count : (len(ys) - 1) * count]]
        )
        mesh.add("lining", lower_ring, f[: 2 * count, ::-1])
    if lod < 2:
        rim(mesh, inner, f.tolist(), q)
        # Vents use the exact pitch, azimuth and 11 mm width of the batting helmet.
        for s in (-1, 1):
            for start, end in helmet.VENTS:
                t, e = np.linspace(start, end, 5 if lod == 0 else 3).T
                v = dome(s * t, CENTRE[1] + helmet.HIGH * 1000 * np.sin(e))
                normal = unit(v - CENTRE)
                lateral = unit(np.cross(normal, np.gradient(v, axis=0)))
                # The inset lip sits just above the reduced triangle surface.
                width = np.full(len(t), 5.5)
                width[[0, -1]] = 2.5
                slot = v + normal * 0.65
                strip = np.stack(
                    [slot - width[:, None] * lateral, slot + width[:, None] * lateral],
                    1,
                )
                mesh.add("lining", strip.reshape(-1, 3), grid(len(t), 2))
    return p[f]


def bill(mesh, lod):
    """A short visor at the nape. Keep the dome dimensions independent of it."""
    columns = [15, 9, 5][lod]
    points = []
    for along in np.linspace(0, 1, [4, 3, 2][lod]):
        for u in np.linspace(-1, 1, columns):
            points.append(
                [
                    u * 77,
                    1714 - 12 * u * u - 20 * along,
                    -67 + 40 * u * u - along * (52 - 45 * u * u),
                ]
            )
    f = grid(len(points) // columns, columns)
    p = np.array(points)
    mesh.add("helmet", p, f)
    if lod < 2:
        rim(mesh, p, f.tolist(), p - [0, 3, 0], "helmet")
        if lod == 0:
            mesh.add("lining", p - [0, 3, 0], f[:, ::-1])


def contact(triangles, directions):
    """Ray to the actual reduced shell, not an ideal sphere."""
    a, b, c = triangles.transpose(1, 0, 2) - CENTRE
    distances = []
    for d in directions:
        h = np.cross(d, c - a)
        det = ((b - a) * h).sum(1)
        inv = 1 / np.where(abs(det) < 1e-8, 1e16, det)
        u = (-a * h).sum(1) * inv
        q = np.cross(-a, b - a)
        v = (q @ d) * inv
        t = ((c - a) * q).sum(1) * inv
        hit = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1.000001) & (t > 0)
        distances.append(t[hit].max())
    return CENTRE + directions * (np.array(distances) + 0.78)[:, None]


def harness(mesh, lod, surface):
    for side in (-1, 1):
        # Align with the facets even at distance. The last two stations
        # wrap around the nape, where the crown strap joins the sides.
        count = [36, 22, 16][lod]
        a = np.arange(round(count / 6), count // 2 + 1) * 2 * np.pi / count
        direction = np.stack(
            [side * 115 * np.sin(a), np.zeros_like(a), 115 * np.cos(a)], 1
        )
        left, right = [
            contact(surface, unit(direction + [0, y, 0])) for y in (-12.5, 12.5)
        ]
        # Bridge from the frame to the ear, then wrap the helmet.
        edge = np.array([side * 89, 1720, 121])
        band(
            mesh,
            np.vstack([edge - [0, 12.5, 0], left]),
            np.vstack([edge + [0, 12.5, 0], right]),
            unit(np.vstack([[side, 0, 0], direction])),
            lod == 0,
        )
    # Follow the actual crown meridian. A third run of vertices on the
    # centreline keeps a chord from cutting through the top at low detail.
    all_points = surface.reshape(-1, 3) - CENTRE
    axis = all_points[(np.abs(all_points[:, 0]) < 0.001) & (all_points[:, 1] > 0)]
    a = np.unique(np.r_[0.085, np.arctan2(axis[:, 1], axis[:, 2]), np.pi])
    direction = np.stack([np.zeros_like(a), 115 * np.sin(a), 115 * np.cos(a)], 1)
    left, centre, right = [
        contact(surface, unit(direction + [x, 0, 0])) for x in (-12.5, 0, 12.5)
    ]
    out = np.stack([left, centre, right], 1) + unit(direction)[:, None] * 2
    mesh.add("strap", out.reshape(-1, 3), grid(len(a), 3))
    if lod == 0:
        inner = np.stack([left, centre, right], 1)
        mesh.add("strap", inner.reshape(-1, 3), grid(len(a), 3)[:, ::-1])
        for edge in (0, 2):
            mesh.add(
                "strap",
                np.stack([inner[:, edge], out[:, edge]], 1).reshape(-1, 3),
                grid(len(a), 2),
            )


def mask(mesh, lod):
    sides = [5, 4, 3][lod]
    # The low bow guards the throat. Above it the side rails flare into
    # cheek wings, leaving a wide window between eye and brow rails.
    rows = [
        (1568, 29, 192, 206),
        (1610, 69, 156, 214),
        (1654, 86, 134, 214),
        (1696, 89, 122, 214),
        (1748, 88, 124, 210),
        (1781, 57, 161, 205),
    ]
    if lod == 2:
        rows.pop(2)
    bars = []
    for y, w, z, d in rows:
        half = [[0, y, d], [w * 0.67, y, d - 7], [w, y, z]]
        if lod < 2:
            half.insert(2, [w * 0.98, y, d - 24])
        path = np.array([[-a, b, c] for a, b, c in half[:0:-1]] + half)
        bars.append(path)
        mesh.sweep("cage", path, 3.8, sides)
    for s in (-1, 1):
        for i in (-1, len(bars[0]) // 2 + 1):
            path = np.array([p[i] for p in bars]) * [s, 1, 1]
            if i != -1:
                path[:, 2] += 2
                path[-2, 0] = s * 67
                path[-3, 0] = s * 67
            mesh.sweep("cage", path, 3.8, sides, axis=[1, 0, 0])
        if lod < 2:
            mesh.sweep(
                "cage",
                [[s * 89, 1696, 122], [s * 87, 1721, 110], [s * 88, 1748, 124]],
                3.2,
                4,
            )
        pad = [
            [s * 58, 1604, 174],
            [s * 74, 1626, 166],
            [s * 78, 1665, 161],
            [s * 80, 1693, 154],
        ]
        if lod == 2:
            pad.pop(1)
        cushion(mesh, pad, [1, 0, 0], lod)
    for y, z in [(1767, 188), (1608, 197)]:
        x = np.linspace(-1, 1, [7, 5, 3][lod])
        path = np.stack(
            [67 * x, y + (-1 if y > 1700 else 7) * x * x, z - 15 * x * x], 1
        )
        cushion(mesh, path, [0, 1, 0], lod)
    if lod < 2:
        # Bow around the nose, mirroring the short loop above the sight line.
        mesh.sweep(
            "cage",
            [
                [-18, 1654, 212],
                [-13, 1689, 213],
                [0, 1696, 214],
                [13, 1689, 213],
                [18, 1654, 212],
            ],
            3.3,
            4,
            axis=[0, 0, 1],
        )
    if lod == 0:
        mesh.sweep(
            "cage",
            [
                [-20, 1781, 205],
                [-15, 1754, 211],
                [0, 1747, 213],
                [15, 1754, 211],
                [20, 1781, 205],
            ],
            3.2,
            4,
            axis=[0, 0, 1],
        )
        mesh.sweep("cage", [[0, 1568, 206], [0, 1610, 214]], 3.5, 4)


def cushion(mesh, path, axis, lod):
    """25 mm thick foam, with rolled corners on the leather envelope."""
    path = np.array(path, float)
    tangent = unit(np.gradient(path, axis=0))
    depth = unit(np.cross(tangent, axis))
    across = np.cross(depth, tangent)
    section = [
        (-9, -16),
        (9, -16),
        (12.5, -11),
        (12.5, 11),
        (9, 16),
        (-9, 16),
        (-12.5, 11),
        (-12.5, -11),
    ]
    if lod:
        section = [(-12.5, -16), (12.5, -16), (12.5, 16), (-12.5, 16)]
    vertices = np.stack([path + depth * d + across * w for d, w in section], 1)
    vertices[[0, -1]] = path[[0, -1], None] + 0.81 * (
        vertices[[0, -1]] - path[[0, -1], None]
    )
    n = len(section)
    faces = []
    for i in range(len(path) - 1):
        for j in range(n):
            a, b = i * n + j, i * n + (j + 1) % n
            faces.extend([[a, b, a + n], [b, b + n, a + n]])
    end = n * (len(path) - 1)
    for j in range(1, n - 1):
        faces.extend([[0, j + 1, j], [end, end + j, end + j + 1]])
    mesh.add("pad" if path[0, 1] > 1750 else "lining", vertices.reshape(-1, 3), faces)
    if lod == 0 and path[0, 1] < 1750:
        # Welt around the front edge of each leather pad.
        side = np.argmax(depth[len(depth) // 2, 2] * np.array(section)[:, 0])
        mesh.sweep("pad", vertices[:, side], 1.5, 4)


def build(level):
    lod = LEVELS.index(level)
    body, guard = Mesh(), Mesh()
    surface = helmet_body(body, lod)
    bill(body, lod)
    harness(guard, lod, surface)
    mask(guard, lod)
    save("classic", level, body, guard)


if __name__ == "__main__":
    for level in LEVELS:
        build(level)
