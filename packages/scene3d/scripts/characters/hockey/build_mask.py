"""Hockey-style catcher kit. Run python -m hockey.build_mask from scripts/characters.

Original geometry, GPL-3.0-only. Measurements and wearer references in PR 850,
reviews 6562927166, 6563549361 and 6564069151. Product photos for observation only, no redistribution:
https://all-starsports.com/products/mvp-pro-helmet-large
https://smashitsports.com/products/all-star-mvp-pro-catchers-helmet
https://spcsports.com/products/all-star-mvp-pro-series-baseball-catchers-helmet-mvp5-m
See docs/broadcast/assets.md for rig, wearer and review picture credits.
"""

import numpy as np
from meshops import normals

from .gear import LEVELS, Mesh, band, grid, rim, save, unit

# Cross sections from the brow up. The tighter vertical spacing near the
# pole keeps successive rings roughly equally spaced *along* the surface.
# Height, half width, front z, half width of opening, rear z.
CROWN = [
    (1774, 106.3, 182, 70, -55),
    (1790, 104.3, 182, 65, -55),
    (1804, 100.5, 174.16, 58, -55),
    (1815, 96, 168, 56, -50),
    (1832, 85, 154, 0, -50),
    (1839, 79, 143.77, 0, -39.77),
    (1845, 72.7, 135, 0, -31),
    (1852, 59, 117.5, 0, -12.1),
    (1855, 50, 110, 0, -4),
    (1857, 44, 99.2, 0, 6),
    (1860, 28, 83, 0, 21),
    (1861.5, 14, 66.5, 0, 35.5),
]


def crown_point(row, column, n, split):
    y, width, front, opening, rear = row
    # An elliptical brow and a fuller curve around the occiput. Above
    # the rear opening both halves share the same centreline vertex.
    if column <= split:
        a = np.pi * column / (2 * split)
        return width * np.sin(a), 50 + (front - 50) * np.cos(a)
    t = (column - split) / (n - split)
    if opening:
        return width - (width - opening) * t**2, 50 + (rear - 50) * t
    # Carry the rear grid past the opening, avoiding a long diagonal
    # between the temple and the centre of the back.
    a = 1.04 * t if column <= n else 1.04 + (np.pi / 2 - 1.04) * (column - n) / 2
    x = width * np.cos(a)
    flatten = 0.13 * np.clip((1854 - y) / 22, 0, 1)
    z = 50 + (rear - 50) * np.sin(a) * (1 + flatten * np.cos(a) ** 2)
    return x, z


def shell_normals(points, faces):
    """Use one smooth dome field across ring diagonals and texture seams."""
    normal = normals(points, faces)
    x, y, z = points.T
    dome = y >= 1756
    rise = np.maximum((y[dome] - 1756) / 106, 0)
    length = np.where(z[dome] > 50, 133, 127)
    normal[dome] = unit(
        np.stack(
            [
                x[dome] / 107**2,
                rise**1.3 / 106,
                (z[dome] - 50) / length**2,
            ],
            1,
        )
    )
    return normal


def vents(mesh, shell, lod):
    """Lay two slim, round-ended dark inserts per side on the actual LOD.
    Keep the lacquer intact so the vents never pinch its highlights.
    """
    angle = np.radians(15)
    along = np.array([np.sin(angle), -np.cos(angle)])
    up = np.array([np.cos(angle), np.sin(angle)])
    # Intersect the outer triangles along x to follow the shell in y/z.
    a, b, c = shell.transpose(1, 0, 2)
    u, v = b - a, c - a
    det = u[:, 1] * v[:, 2] - u[:, 2] * v[:, 1]
    inv = 1 / np.where(np.abs(det) > 1e-6, det, np.inf)

    def on_shell(y, z, side):
        j = ((y - a[:, 1]) * v[:, 2] - (z - a[:, 2]) * v[:, 1]) * inv
        k = ((z - a[:, 2]) * u[:, 1] - (y - a[:, 1]) * u[:, 2]) * inv
        hits = (inv != 0) & (j >= 0) & (k >= 0) & (j + k <= 1)
        x = side * (a[:, 0] + j * u[:, 0] + k * v[:, 0])
        return [side * (x[hits].max() + (0.65 if lod == 0 else 1.2)), y, z]

    for side in [-1, 1]:
        for y, z, length, width in [(1788, 81, 60, 10), (1806, 12, 40, 9)]:
            r = width / 2
            span = length / 2 - r
            samples = np.linspace(-span, span, 8 if lod == 0 else 4)
            profile = [(t, r) for t in samples]
            if lod == 0:
                for angle_end in np.radians([30, 60]):
                    extent = span + r * np.sin(angle_end)
                    profile.insert(0, (-extent, r * np.cos(angle_end)))
                    profile.append((extent, r * np.cos(angle_end)))
            strip = [
                on_shell(*([y, z] + along * t + up * h * s), side)
                for t, h in profile
                for s in [-1, 1]
            ]
            f = grid(len(profile), 2).tolist()
            end = len(strip)
            strip.extend(
                on_shell(*([y, z] + along * (span + r) * s), side) for s in [-1, 1]
            )
            f.extend([[end, 1, 0], [end - 2, end - 1, end + 1]])
            mesh.add("lining", strip, np.array(f)[:, ::-side])


def apertures(mesh, points, faces, index, lod):
    """Inset the square jaw vents below the ears."""
    # Row, column, length and height. Columns run over the side from front to back.
    cheek = 9 if lod == 0 else 5
    slots = [(4, -cheek, 14, 18), (4, cheek, 14, 18)]
    panels = set()
    skin = points.tolist()
    bezel = []
    for row, col, length, height in slots:
        # Boundary winds from the lower left, as on the original panels.
        around = [
            index[row + i, col + j]
            for i, j in [
                (-1, -1),
                (-1, 0),
                (-1, 1),
                (0, 1),
                (1, 1),
                (1, 0),
                (1, -1),
                (0, -1),
            ]
        ]
        for j in (col - 1, col):
            for i in (row - 1, row):
                a, b, c, d = (
                    index[i, j],
                    index[i, j + 1],
                    index[i + 1, j],
                    index[i + 1, j + 1],
                )
                panels.update([(a, b, c), (b, d, c)])
        centre = points[index[row, col]].copy()
        centre[2] = 62
        centre[1] = 1676
        shape = [(-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0)]
        tangent = unit(points[around[3]] - points[around[7]])
        vertical = unit(points[around[5]] - points[around[1]])
        normal = unit(np.cross(tangent, vertical))
        vertical = unit(np.array([0, 1, -0.14]))
        ring = [
            centre
            + tangent * u * length / 2
            + vertical * v * height / 2
            - normal * (u * u * length**2 / 900)
            for u, v in shape
        ]
        start = len(skin)
        skin.extend(ring)
        floor = np.asarray(ring) - normal * 3

        def facing(pair, normal=normal):
            return min(
                np.cross(np.subtract(skin[v], skin[u]), np.subtract(skin[w], skin[u]))
                @ normal
                for u, v, w in pair
            )

        walls = []
        for i in range(8):
            j = (i + 1) % 8
            # Choose the diagonal that faces out on both triangles of this sloping lip.
            a, b, c, d = around[i], around[j], start + i, start + j
            bezel.extend(
                max(([[a, b, c], [c, b, d]], [[a, b, d], [a, d, c]]), key=facing)
            )
            if lod == 0:
                walls.extend([[i, j, 8 + i], [8 + i, j, 8 + j]])
        if lod == 0:
            mesh.add("lining", [*ring, *floor], walls)
        # A centre fan avoids zero-area triangles on the straight sides of the jaw vent.
        base = floor if lod == 0 else np.array(ring)
        mesh.add(
            "lining", [*base, base.mean(0)], [[i, (i + 1) % 8, 8] for i in range(8)]
        )
    return np.asarray(skin), np.asarray(
        [f for f in faces if tuple(f) not in panels] + bezel
    )


def shell(mesh, lod):
    # Horizontal sections in mm, front opening through the cheek to the nape.
    # y, half width, face x/z, widest z, rear x/z. Below the ears the back
    # boundary follows the jaw and bows out over the widest faces.
    rows = [
        (1564, 16, 0, 186, 164, 13, 145),
        (1580, 53, 0, 189, 144, 52, 123),
        (1610, 85.5, 0, 188, 111, 85, 91),
        (1640, 95.5, 78, 138, 86, 95.5, 58),
        (1670, 103, 84, 116, 48, 103, -7),
        (1700, 108, 84, 98, 24 if lod == 2 else 44, 78, -55),
        (1730, 108, 82, 92, 21 if lod == 2 else 39, 73, -55),
        (1756, 107, 0, 182, 41, 73, -55),
    ]
    # The far mesh uses a single last ring before the pole.
    samples = [[*range(9), 10, 11], [1, 3, 4, 6, 7, 10], [1, 3, 4, 6, 9]][lod]
    for i in samples:
        y, w, z, x1, z1 = CROWN[i]
        rows.append((y, w, 0, z, 50, x1, z1))
    shoulder = 8 + samples.index(3)
    flank = [8, 5, 2][lod]
    front = [6, 3, 2][lod]
    n = flank + front
    split = max(1, round(flank * 0.43))
    points, faces, index = [], [], {}
    for r, (y, width, x0, z0, mid, x1, z1) in enumerate(rows):
        extent = n + 2 if r >= shoulder else n
        open_face = 2 < r < 7
        lip = {0: (12, 175), 1: (39, 169), 2: (69, 151), 7: (86, 102)}.get(r, (x0, z0))
        for j in range(-extent, extent + 1):
            k = abs(j)
            h = y
            if open_face and k < front:
                continue
            if r >= shoulder and j == -extent:
                continue
            if r >= 8:
                if r == shoulder and k > n:
                    x, z = (40 if k == n + 1 else 0), -55
                else:
                    x, z = crown_point(CROWN[samples[r - 8]], k, n, front + split)
            elif k <= front:
                u = k / front
                x = lip[0] * np.sin(u * 1.06) / np.sin(1.06)
                z = z0 + (lip[1] - z0) * (1 - np.cos(u * 1.06)) / (1 - np.cos(1.06))
                if r == 2:
                    h -= 5 * (1 - u * u)
                if r == 7:
                    h += 3 * (1 - u * u)
                    # Ease into the brow rail without moving the centreline.
                    z += 11 * np.sin(np.pi * u) ** 2
            else:
                if k <= front + split:
                    t = (k - front) / split
                    x = width - (width - lip[0]) * (1 - t) ** 2
                    z = lip[1] + t * (mid - lip[1])
                else:
                    t = (k - front - split) / (flank - split)
                    x = width - (width - x1) * t**2
                    z = mid + t * (z1 - mid)
            index[r, j] = len(points)
            points.append([np.sign(j) * x, h, z])
        if r >= shoulder:
            index[r, -extent] = index[r, extent]
        if r:
            for j in range(-n, n) if r <= shoulder else range(-extent, extent):
                if 3 <= r <= 7 and -front <= j < front:
                    continue
                a, b, c, d = [
                    index[key]
                    for key in [(r - 1, j), (r - 1, j + 1), (r, j), (r, j + 1)]
                ]
                faces.extend([[a, b, c], [b, d, c]])
    # Return the edge around a 20 mm radius into the roof of the opening.
    for sign in (-1, 1):
        outside = index[shoulder, sign * n]
        edge = index[shoulder - 1, sign * n]
        for x, y in (
            [(58, 1802), (55, 1808), (49, 1813)] if lod else [(55, 1808), (49, 1813)]
        ):
            points.append([sign * x, y, -55])
            corner = len(points) - 1
            faces.append([edge, corner, outside][::sign])
            edge = corner
        faces.append([edge, index[shoulder, sign * (n + 1)], outside][::sign])
    # Fan over the plate and spine of the crown.
    top = len(points)
    points.append([0, 1862, 50])
    last = len(rows) - 1
    for j in range(-extent, extent):
        faces.append([index[last, j], index[last, j + 1], top])
    p = np.array(points, float)
    # Split the lower edge to bow the plate over the ears without
    # cutting a notch. These two extra vertices also get a bevel below.
    for sign in (-1, 1):
        a, b = index[3, sign * n], index[4, sign * n]
        c = len(p)
        p = np.vstack([p, [sign * 103, 1654, 30]])
        i = next(i for i, face in enumerate(faces) if a in face and b in face)
        tri = faces[i]
        faces[i] = [c if x == a else x for x in tri]
        faces.append([c if x == b else x for x in tri])
    if lod < 2:
        if lod == 0:
            for sign in [-1, 1]:
                # Shift the grid with the jaw so its inset has an even border.
                p[index[4, sign * 8], 2] = 84
                p[index[4, sign * 10], 2] = 40
                p[index[5, sign * 8], 2] = 79
                p[index[3, sign * 10], 2] = 79
        skin, triangles = apertures(mesh, p, faces, index, lod)
    else:
        skin, triangles = p, np.asarray(faces)
    if lod < 2:
        vents(mesh, skin[triangles], lod)
    mesh.add(
        "helmet",
        skin,
        triangles,
        shell_normals(skin, triangles),
        crown=np.min(skin[triangles, 1], axis=1) >= 1756,
    )
    f = np.array(faces)
    inside = p - unit(p - [0, 1710, 45]) * 4
    for sign in (-1, 1):
        for r in range(1, 5):
            k = index[r, sign * n]
            inside[k] = p[k] + [-1.5 * sign, 2, 3]
    inside[-2:] = p[-2:] + [[4, 2, 5], [-4, 2, 5]]
    if lod < 2:
        rim(mesh, p, faces, inside)
        if lod == 0:
            # Keep a full ring of foam above the brow to tuck in long hair.
            lower = f[np.min(p[f, 1], axis=1) < 1774]
            mesh.add("lining", inside, lower[:, ::-1])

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
    line = inside[[index[2, j] for j in range(-front, front + 1)]]
    line[:, 1] += 3
    line[:, 2] += 4
    mesh.sweep("pad", line, 8, 4 if lod < 2 else 3)


def back(mesh, lod):
    # Ease into rounded corners on a convex 115 x 129 mm floating plate.
    rows = [
        (1663, 36, -71),
        (1669, 48, -72),
        (1682, 54, -73),
        (1725, 57.5, -75),
        (1772, 55, -72),
        (1786, 49, -69),
        (1792, 41, -66),
    ]
    if lod == 1:
        rows = [rows[i] for i in [0, 2, 3, 4, 6]]
    if lod == 2:
        rows = [rows[i] for i in [0, 3, 6]]
    count = [9, 7, 5][lod]
    p = np.array(
        [
            [
                w * t,
                y + (4 if y == 1663 else -4 if y == 1792 else 0) * t**4,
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
    # Single straight spans recessed under both edges. The long edges
    # are parallel so a change in viewing angle never exposes a square tab.
    for sign in (-1, 1):
        for y in (1712, 1762):
            width = 77 if y == 1712 else 72
            anchor = -60.8 if y == 1712 else -58.5
            path = np.array(
                [
                    [sign * 42, y, anchor],
                    [sign * (width - 6), y, -54],
                    [sign * width, y, -40],
                ]
            )
            band(mesh, path - [0, 12.5, 0], path + [0, 12.5, 0], [0, 0, -1], lod == 0)
    path = np.array([[0, 1782, -59], [0, 1819, -49]])
    band(mesh, path - [12.5, 0, 0], path + [12.5, 0, 0], [0, 0, -1], lod == 0)


def round_bends(path, steps, radius=14):
    """Tangential circular fillets on the uprights. Dimensions in millimetres."""
    p = np.asarray(path, float)
    if not steps:
        return p
    curve = [p[0]]
    for a, b, c in zip(p, p[1:], p[2:]):
        u, v = unit(a - b), unit(c - b)
        turn = np.arccos(np.clip(-u @ v, -1, 1))
        if turn < 0.09:
            curve.append(b)
            continue
        run = radius * np.tan(turn / 2)
        start = b + run * u
        centre = b + unit(u + v) * radius / np.cos(turn / 2)
        angles = np.linspace(0, turn, steps + 1)
        curve.extend(
            centre
            + np.cos(angles[:, None]) * (start - centre)
            - radius * np.sin(angles[:, None]) * u
        )
    return np.array([*curve, p[-1]])


def cage(mesh, lod):
    # A shallow arc across the brow and a deeper bow around the nose.
    # Centre height, half-width, side depth, front depth, lift at each end.
    rails = [
        (1577, 38, 161, 202, 5),
        (1623, 82, 149, 209, 6),
        (1660, 89, 119, 209, 10),
        (1698, 95, 98, 209, 13),
    ]
    if lod == 2:
        rails.pop(1)
    sides = [5, 4, 3][lod]
    # The far mesh uses a single last ring before the pole.
    samples = [6, 4, 2][lod]
    ends = []
    t = np.linspace(-np.pi / 2, np.pi / 2, 2 * samples + 1)
    v = 1 - np.cos(t)
    for y, w, z, d, lift in rails:
        bars = np.stack([w * np.sin(t), y + lift * v, d - (d - z) * v**1.35], axis=1)
        mesh.sweep("metal", bars, 2.8, sides)
        ends.append(bars[-1])
    # Run the side rails and brow in one continuous tube. Keep the nose
    # step and lower turns, then roll the two upper corners through 12 mm.
    corner = np.array([96, 1761, 87])
    brow = np.stack([96 * np.sin(t), 1759 + 2 * v, 186 - 99 * v**1.35], axis=1)
    upright = round_bends([*ends, corner], [2, 0, 0][lod])[:-1]
    turn = round_bends([ends[-1], corner, brow[-2]], [4, 2, 1][lod], 12)[1:-1]
    side_rail = np.vstack([upright, turn])
    hoop = np.vstack([side_rail * [-1, 1, 1], brow[1:-1], side_rail[::-1]])
    mesh.sweep("metal", hoop, 2.7, sides, axis=[1, 0.4, 0])
    for sign in (-1, 1):
        mirror = [sign, 1, 1]
        # Swept side of the window bends out below eye level, then under the chin.
        side = [
            [16, 1577, 201],
            [42, 1624, 202],
            [53, 1699, 203],
            [56, 1717, 179],
            [58, 1759, 174],
        ]
        mesh.sweep(
            "metal",
            round_bends(side, [3, 1, 0][lod]) * mirror,
            2.7,
            sides,
            axis=[1, 0, 0],
        )
        if lod == 0:
            w, y, z = ends[1]
            mesh.sweep("metal", [[sign * (w - 6), y, z], [sign * (w + 3), y, z]], 5, 6)
    if lod < 2:
        guard = [[-24, 1660, 207], [-12, 1698, 209], [12, 1698, 209], [24, 1660, 207]]
        mesh.sweep(
            "metal",
            round_bends(guard, 3 if lod == 0 else 0),
            2.6,
            sides,
            axis=[0, 0, 1],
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
