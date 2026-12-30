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
    # Seat the open rim just above the ear. Keep the brow pad at its
    # original height and blend back into the skirt behind the ear.
    depth = dome(theta, lower)[:, 2]
    lower -= np.interp(depth, [-15, 18, 50, 90, 124, 155, 180], [0, 5, 14, 10, 8, 4, 3])
    # Keep the skirt clear of full-length hair under the rear bill.
    lower = np.maximum(lower, 1703)
    # Round the transition from the open ear to the nape so the liner
    # cannot form square black corners behind the harness in front view.
    nape = dome(theta, lower)[:, 2]
    lower = np.maximum(
        lower, np.interp(nape, [-70, -52, -25, 0, 18], [1703, 1706, 1719, 1724, 1725])
    )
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
    return p[f], p[:count]


def bill(mesh, lod, edge):
    """Grow the rear visor from the actual rim between the ears at each LOD."""
    mid = len(edge) // 2
    span = [6, 4, 2][lod]
    root = edge[mid - span : mid + span + 1][::-1]
    columns = len(root)
    angle = np.linspace(-np.pi / 2, np.pi / 2, columns)
    reach = np.cos(angle)
    tip = np.stack(
        [
            (root[-1, 0] - 1) * np.sin(angle),
            1694 + (root[-1, 1] - 1698) * (1 - reach) ** 2,
            root[-1, 2] - 6 - (root[-1, 2] + 119) * reach,
        ],
        1,
    )
    # Blend the skirt into a gently curved bill with a rounded leading edge.
    points = []
    for t in np.linspace(0, 1, [4, 3, 2][lod]):
        curve = root * (1 - t) + tip * t
        curve[:, 1] += 10 * t * (1 - t) * reach
        points.extend(curve)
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
    count = [36, 22, 16][lod]
    for side in (-1, 1):
        # Ease from behind the side rail to the temple, over the ear and
        # down to the nape. Project both selvages onto the actual LOD.
        a = np.arange(round(count / 6), count // 2 + 1) * 2 * np.pi / count
        a = np.r_[0.88, 1.03, a[1:]] if lod < 2 else np.r_[0.97, a]
        y = np.interp(
            a, [0.9, 1.3, 1.7, 2.3, 2.85, np.pi], [-8, -17, -19, -23, -40, -40]
        )
        direction = np.stack([side * 115 * np.sin(a), y, 115 * np.cos(a)], 1)
        left, right = [
            contact(surface, unit(direction + [0, d, 0])) for d in (-12.5, 12.5)
        ]
        # Stagger the two edges around the front corner, tucking the tip behind the frame.
        right[:2] = contact(
            surface, unit(np.array([[side * 93, -12, 70], [side * 101, -5, 60]]))
        )
        left[0] = contact(surface, unit(np.array([[side * 86, -21, 78]])))[0]
        lead = np.array(
            [[side * 88, 1720, 121], [side * 89, 1723, 116], [side * 90, 1730, 112]]
        )
        if lod == 2:
            lead = lead[:1]
        spread = np.array([12.5, 12, 10])[: len(lead), None] * [0, 1, 0]
        band(
            mesh,
            np.vstack([lead - spread, left]),
            np.vstack([lead + spread, right]),
            unit(np.vstack([np.tile([side, 0, 0], (len(lead), 1)), direction])),
            lod == 0,
        )
    # Divide around the 40 mm league patch before meeting the lower strap.
    all_points = surface.reshape(-1, 3) - CENTRE
    axis = all_points[(np.abs(all_points[:, 0]) < 0.001) & (all_points[:, 1] > 0)]
    a = np.unique(np.r_[0.085, np.arctan2(axis[:, 1], axis[:, 2]), 2.88])
    a = a[a <= 2.88]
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
    for sign in [-1, 1]:
        # The shoulder of the fork stays above the lettering.
        forks = [[0, 32, 11], [20, 27, 10], [35, 14, 10], [37, -6, 10], [34, -30, 10]]
        if lod == 2:
            forks = [forks[i] for i in (0, 2, 4)]
        stations = []
        for x, y, w in forks:
            for edge in (-1, 1):
                u, v = (0, edge * w) if x < 25 else (edge * w, 0)
                stations.append([sign * (x + u), y + v, -125])
        d = unit(np.array(stations))
        mesh.add("strap", contact(surface, d) + 2 * d, grid(len(forks), 2))


def mask(mesh, lod):
    sides = [5, 4, 3][lod]
    # The low bow guards the throat. Above it the side rails flare into
    # cheek wings, leaving a wide window between eye and brow rails.
    rows = [
        (1568, 29, 192, 206),
        (1610, 69, 156, 214),
        (1654, 86, 134, 214),
        (1696, 89, 122, 214),
        (1751, 90, 140, 210),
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
                [[s * 89, 1696, 122], [s * 87, 1721, 110], [s * 90, 1751, 140]],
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
    for y, z in [(1767, 190), (1608, 197)]:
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
    # Leave the face of the brow cushion in dark leather, with the team's
    # colour around the edges. Run the profile clockwise from the outside.
    brow = path[0, 1] > 1750
    face = 1 if lod else 2
    faces = []
    for i in range(len(path) - 1):
        for j in range(n):
            if brow and j == face:
                continue
            a, b = i * n + j, i * n + (j + 1) % n
            faces.extend([[a, b, a + n], [b, b + n, a + n]])
    end = n * (len(path) - 1)
    for j in range(1, n - 1):
        faces.extend([[0, j + 1, j], [end, end + j, end + j + 1]])
    mesh.add(
        "pad" if brow else "lining", vertices.reshape(-1, 3), np.array(faces)[:, ::-1]
    )
    if brow:
        leather = vertices[:, face : face + 2]
        mesh.add("lining", leather.reshape(-1, 3), grid(len(path), 2)[:, ::-1])
    elif lod == 0:
        # Welt around the front edge of each leather pad.
        side = np.argmax(depth[len(depth) // 2, 2] * np.array(section)[:, 0])
        mesh.sweep("pad", vertices[:, side], 1.5, 4)


def build(level):
    lod = LEVELS.index(level)
    body, guard = Mesh(), Mesh()
    surface, edge = helmet_body(body, lod)
    bill(body, lod, edge)
    harness(guard, lod, surface)
    mask(guard, lod)
    save("classic", level, body, guard)


if __name__ == "__main__":
    for level in LEVELS:
        build(level)
