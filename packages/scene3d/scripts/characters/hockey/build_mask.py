"""Hockey-style catcher kit. Run python -m hockey.build_mask from scripts/characters.

Original geometry, GPL-3.0-only. Measurements and wearer references in PR 850,
reviews 6562927166 and 6563549361. Product photos for observation only, no redistribution:
https://all-starsports.com/products/mvp-pro-helmet-large
https://smashitsports.com/products/all-star-mvp-pro-catchers-helmet
https://spcsports.com/products/all-star-mvp-pro-series-baseball-catchers-helmet-mvp5-m
See docs/broadcast/assets.md for rig, wearer and review picture credits.
"""

import numpy as np

from .gear import LEVELS, Mesh, band, grid, rim, save, unit


def shoulders(skin, triangles, index, n):
    """Round the flanks of the two raised rails without moving the centre line."""
    surface = skin.tolist()
    replaced = set()
    strips = []
    for row, t in [(9, 0.65), (10, 0.79), (11, 0.35)]:
        for sign in (-1, 1):
            middle = {}
            for k in range(1, n):
                a, b = index[row, sign * k], index[row + 1, sign * k]
                v = skin[a] * (1 - t) + skin[b] * t
                relief = (
                    3.6
                    * min(1, (k - 1) / 2, (n - k - 1) / 2)
                    * (0.42 if k in [6, 7, 8] else 1)
                )
                middle[sign * k] = len(surface)
                surface.append(v - unit(v - [0, 1730, 45]) * relief)
            for j in range(1, n - 1) if sign > 0 else range(1 - n, -1):
                a, b = index[row, j], index[row, j + 1]
                c, d = index[row + 1, j], index[row + 1, j + 1]
                e, f = middle[j], middle[j + 1]
                replaced.update([(a, b, c), (b, d, c)])
                strips.extend([[a, b, e], [e, b, f], [e, f, c], [c, f, d]])
    return np.asarray(surface), np.asarray(
        [f for f in triangles if tuple(f) not in replaced] + strips
    )


def apertures(mesh, points, faces, index, lod):
    """Replace four panels around each opening with a painted lip and a recessed dark well."""
    # Row, column, length and height. Columns run over the side from front to back.
    slots = [(8, 0, 24, 11)]
    temple, rear, cheek = (6, 11, 9) if lod == 0 else (3, 6, 5)
    for sign in [-1, 1]:
        slots.extend(
            [
                (8, sign * temple, 60, 14),
                (8, sign * rear, 40, 12),
                (4, sign * cheek, 14, 18),
            ]
        )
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
        # The slots taper to sharp tips. A slightly raked square sits below the ear.
        if row == 4:
            centre[2] = 62
            centre[1] = 1676
            shape = [
                (-1, -1),
                (0, -1),
                (1, -1),
                (1, 0),
                (1, 1),
                (0, 1),
                (-1, 1),
                (-1, 0),
            ]
        else:
            shape = [
                (-0.57, -0.67),
                (0, -1),
                (0.57, -0.67),
                (1, 0),
                (0.57, 0.65),
                (0, 1),
                (-0.57, 0.65),
                (-1, 0),
            ]
        if col == 0:
            centre[1] += 5.5
            centre[2] -= 2.65
        elif row == 8:
            centre[1] += 4 if length == 60 else -2
        tangent = unit(points[around[3]] - points[around[7]])
        vertical = unit(points[around[5]] - points[around[1]])
        normal = unit(np.cross(tangent, vertical))
        vertical = np.cross(normal, tangent)
        if row == 4:
            vertical = unit(np.array([0, 1, -0.14]))
        if col == 0:
            vertical = unit(np.array([0, 1, -0.55]))
        ring = []
        for u, v in shape:
            skew = u * np.sign(col) * (3.5 if length == 60 else 1.5)
            ring.append(
                centre
                + tangent * u * length / 2
                + vertical * (v * height / 2 + skew)
                - normal * (u * u * length**2 / 900)
            )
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
        (1790, 104, 0, 182, 46, 66, -55),
        (1815, 96, 0, 168, 51, 56, -55),
        (1832, 88, 0, 154, 52, 36, -50),
        (1845, 75, 0, 135, 52, 0, -31),
        (1855, 50, 0, 110, 52, 0, -4),
    ]
    if lod == 0:
        rows.append((1860, 27, 0, 83, 50, 0, 21))
    flank = [8, 5, 2][lod]
    front = [6, 3, 2][lod]
    n = flank + front
    points, faces, index = [], [], {}
    for r, (y, width, x0, z0, mid, x1, z1) in enumerate(rows):
        open_face = 2 < r < 7
        lip = {0: (12, 175), 1: (39, 169), 2: (69, 151), 7: (86, 102)}.get(r, (x0, z0))
        for j in range(-n, n + 1):
            k = abs(j)
            h = y
            if open_face and k < front:
                continue
            if r >= 11 and j == -n:
                continue
            if r >= 8:
                # Elliptical sections around the long arc of the crown.
                split = n // 2
                if k <= split:
                    a = k / split * np.pi / 2
                    x = width * np.sin(a)
                    z = mid + (z0 - mid) * np.cos(a)
                else:
                    a = (k - split) / (n - split) * np.pi / 2
                    x = width * np.cos(a)
                    z = mid + (z1 - mid) * np.sin(a)
                    if r == 11:
                        z -= 4 * np.sin(a * 2) ** 2
                    if r <= 10:
                        x = width - (width - x1) * ((k - split) / (n - split)) ** (
                            2.4 if r == 10 else 2
                        )
                        z = mid + (z1 - mid) * (k - split) / (n - split)
            elif k <= front:
                u = k / front
                x = lip[0] * np.sin(u * 1.06) / np.sin(1.06)
                z = z0 + (lip[1] - z0) * (1 - np.cos(u * 1.06)) / (1 - np.cos(1.06))
                if r == 2:
                    h -= 5 * (1 - u * u)
                if r == 7:
                    h += 3 * (1 - u * u)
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
            index[r, j] = len(points)
            points.append([np.sign(j) * x, h, z])
        if r >= 11:
            index[r, -n] = index[r, n]
        if r:
            for j in range(-n, n):
                if 3 <= r <= 7 and -front <= j < front:
                    continue
                a, b, c, d = [
                    index[key]
                    for key in [(r - 1, j), (r - 1, j + 1), (r, j), (r, j + 1)]
                ]
                faces.extend([[a, b, c], [b, d, c]])
    spine = len(points)
    points.extend([[0, 1815, -55], [0, 1832, -50]])
    for s in [-1, 1]:
        a, b = index[9, s * n], index[10, s * n]
        faces.extend(
            [
                face[::s]
                for face in [
                    [a, spine, b],
                    [b, spine, spine + 1],
                    [b, spine + 1, index[11, n]],
                ]
            ]
        )
    # Fan over the plate and spine of the crown.
    top = len(points)
    points.append([0, 1862, 50])
    last = len(rows) - 1
    for j in range(-n, n):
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
        # Form a soft valley between each pair of raised mouldings.
        # Interpolate along the length so the crests flow into the brow.
        for sign in (-1, 1):
            for col in range(1, n):
                k = index[10, col * sign]
                p[k] -= unit(p[k] - [0, 1710, 45]) * min(
                    1.0, col * 0.5, (n - col) * 0.5
                )
                p[index[9, col * sign], 1] -= max(0, 8 - abs(col - 3) * 2)
        if lod == 0:
            for sign in [-1, 1]:
                for col, depth in [(5, 115), (7, 39), (10, 13), (12, -36)]:
                    v = p[index[8, sign * col]]
                    v[2] = depth
                    if col == 5:
                        v[0] = sign * 89
                    if col == 12:
                        v[0] = sign * 79
                # Shift the grid with the jaw so its inset has an even border.
                p[index[4, sign * 8], 2] = 84
                p[index[4, sign * 10], 2] = 40
                p[index[5, sign * 8], 2] = 79
                p[index[3, sign * 10], 2] = 79
        skin, triangles = apertures(mesh, p, faces, index, lod)
        if lod == 0:
            skin, triangles = shoulders(skin, triangles, index, n)
        mesh.add("helmet", skin, triangles)
    else:
        mesh.add("helmet", p, faces)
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
            # The dark liner ends above the vents, under the opaque crown.
            lower = f[np.min(p[f, 1], axis=1) < 1815]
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
    # Start each band behind the plate liner, then turn into the shell.
    for sign in (-1, 1):
        for y, z in [(1712, -60), (1762, -58)]:
            path = np.array(
                [
                    [sign * x, y, d]
                    for x, d in [
                        (42, z),
                        (55, z),
                        (70, -54),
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
    path = np.array([[0, 1781, -59], [0, 1791, -60], [0, 1811, -52], [0, 1815, -33]])
    band(
        mesh,
        path - [12.5, 0, 0],
        path + [12.5, 0, 0],
        unit(path - [0, 1730, 44]),
        lod == 0,
    )


def round_bends(path, steps):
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
        radius = 14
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
        (1759, 96, 87, 186, 2),
    ]
    if lod == 2:
        rails.pop(1)
    sides = [5, 4, 3][lod]
    samples = [6, 4, 2][lod]
    ends = []
    for y, w, z, d, lift in rails:
        t = np.linspace(-np.pi / 2, np.pi / 2, 2 * samples + 1)
        v = 1 - np.cos(t)
        bars = np.stack([w * np.sin(t), y + lift * v, d - (d - z) * v**1.35], axis=1)
        mesh.sweep("metal", bars, 2.8, sides)
        ends.append(bars[-1])
    for sign in (-1, 1):
        mirror = [sign, 1, 1]
        mesh.sweep(
            "metal",
            round_bends(ends, [2, 0, 0][lod]) * mirror,
            2.7,
            sides,
            axis=[1, 0, 0],
        )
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
            for w, y, z in (ends[-1], ends[1]):
                mesh.sweep(
                    "metal", [[sign * (w - 6), y, z], [sign * (w + 3), y, z]], 5, 6
                )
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
