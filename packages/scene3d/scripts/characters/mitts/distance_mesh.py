"""Keep curved panels at distance. A generic edge collapse can cut across the ball."""

import numpy as np
import trimesh


def distance_faces(shell, far):
    # The pocket needs finer bands than the back. The outermost strips on
    # the thumb and little finger carry the fold even on a small screen.
    steps = (
        [0, 1, 2, 4, 6, 8, 9, 12, 15, 17, 19, 21, 23, 25, 27, 29, 31, 33, 35, 38, 41]
        if far
        else [
            0,
            1,
            2,
            3,
            4,
            5,
            6,
            7,
            8,
            10,
            12,
            14,
            16,
            17,
            18,
            19,
            20,
            21,
            23,
            25,
            27,
            29,
            31,
            33,
            35,
            37,
            39,
            41,
            42,
            43,
        ]
    )
    if far and shell.p.catcher:
        steps = [0, 5, 10, 14, 16, 18, 21, 23, 26, 31, 36, 40]
    faces, tiles = [], []

    def tri(a, b, c, t):
        if a != b and a != c and b != c:
            faces.append([a, b, c])
            tiles.append(t)

    for side, label in enumerate(("palm", "back")):
        grid = shell.panels[label]
        hub = grid[min(grid)][0] - 1
        rings = [3, 4, 6, 7, 9, 11] if far else [3, 4, 5, 6, 7, 8, 9, 11]
        if label == "palm":
            rings = [0, 1, 2] + rings
        elif shell.p.catcher:
            rings = [j for j in rings if j not in (4, 5)]
        prev = [hub] * len(steps)
        for j in rings:
            # Retain every edge where the flat web laces attach at mid range.
            row = []
            for k, i in enumerate(steps):
                # Retain the short arc over the ball on the closed catcher's
                # mitt. A single chord between these rings cuts the pocket.
                pocket = side == 0 and shell.p.catcher and j == 4 and 10 <= i <= 18
                if (
                    (far and j in (4, 7) and (not shell.holes or i > 6) and not pocket)
                    or (j in (5, 8) and (shell.p.catcher or i not in (1, 6)))
                    or (j == 4 and side == 1 and 27 < i < 33)
                ):
                    row.append(prev[k])
                else:
                    row.append(grid[j][i // (4 if j == 0 else 2 if j in (1, 2) else 1)])
            for i, a in enumerate(prev):
                if shell.holes and 1 < steps[i] <= 6 and j in (5, 6, 8, 9):
                    continue
                b, c, d = prev[i - 1], row[i - 1], row[i]
                tile = 4 if side and 27 < steps[i] <= 33 and j in (4, 5, 6) else side
                tri(b, a, d, tile)
                tri(b, d, c, tile)
            prev = row
        if not side:
            palm = row
        else:
            back = row
    for i in range(len(steps)):
        tri(palm[i - 1], palm[i], back[i], 3)
        tri(palm[i - 1], back[i], back[i - 1], 3)
    if far:
        # At stadium distance keep the two windows and omit individual laces.
        for lo, hi, b, t in shell.holes:
            col = [i for i in steps if lo <= i <= hi]
            rim = [(k, b) for k in col] + [(k, t) for k in reversed(col)]
            for idx, (k, j) in enumerate(rim):
                l, h = rim[idx - 1]
                a, c = shell.panels["palm"], shell.panels["back"]
                tri(a[j][k], a[h][l], c[h][l], 3)
                tri(a[j][k], c[h][l], c[j][k], 3)
    else:
        for f, label in zip(shell.faces[shell.web_start :], shell.parts[shell.web_start :]):
            tri(*f, 2 if label == "lace" else 3)
    q = trimesh.Trimesh(shell.points, faces, process=False)
    q.fix_normals()
    assert q.is_volume
    return q.faces, np.asarray(tiles)
