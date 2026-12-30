"""Sew the body, lining, wrist and web with shared boundary loops. No glued-on solids."""

from itertools import pairwise

import numpy as np
import trimesh

from patterns import BALL, N, curve, outline

RINGS = (0.11, 0.215, 0.325, 0.50, 0.60, 0.68, 0.75, 0.82, 0.89, 0.945, 0.985, 1.0)
# Apertures left between the crossbars. Narrow vertical strips join the bars.
SLOTS = {
    "ladder": [(1, 4, 4, 5), (5, 6, 4, 5), (1, 4, 6, 7), (5, 6, 6, 7), (1, 4, 8, 9), (5, 6, 8, 9)],
    "crossbar": [(1, 6, 4, 6), (1, 6, 7, 9)],
    "infield": [(1, 3, 4, 9), (5, 6, 4, 9)],
    "deep-field": [(1, 4, 4, 9), (5, 6, 4, 9)],
}


class Shell:
    def vertex(self, pos):
        self.points.append(np.array(pos))
        return len(self.points) - 1

    def patch(self, ids, label):
        a, b, c, d = ids
        self.faces.extend(((a, b, c), (a, c, d)))
        self.parts.extend([label, label])

    def bridge(self, a, b, label, loop=False):
        for i in range(0 if loop else 1, len(a)):
            self.patch((a[i - 1], a[i], b[i], b[i - 1]), label)

    def __init__(self, pattern):
        self.p = pattern
        self.uv = {}
        self.points, self.faces, self.parts = [], [], []
        self.edge = outline(pattern)
        self.panels = {}
        self.holes = list(SLOTS.get(pattern.style, []))
        if pattern.field:
            # Three channels leave four distinct stalls on the regular glove only.
            self.holes.extend((i, i + 1, 6, 11) for i in [11, 14, 17])
        self.laces = []
        for side in ("palm", "back", "lining", "strap"):
            self.disk(side)
        self.close()

    def point(self, side, i, j):
        lining = side in ("lining", "strap")
        r = RINGS[j]
        if lining and 25 <= i <= 35:
            r -= (0.04 if i in (25, 35) else 0.008) * max(0, (r - 0.75) / 0.25)
        pos = BALL[:2] + r * (self.edge[i] - BALL[:2])
        if 0 < i < 8:
            pos[0] -= 9 * np.sin(i * np.pi / 8) * np.sin(np.pi * r)
        if lining and i in (25, 35):
            pos[0] += (1 if i == 35 else -1) * 4 * np.clip((r - 0.70) * 4, 0, 1)
        front, rear = curve(self.p, i, r, pos)
        if lining:
            z = front - 2.8 if side == "lining" else rear + 5.0
        else:
            z = front if side == "palm" else rear
        k = self.vertex((*pos, z))
        t = 2 * np.pi * i / N
        self.uv[k] = (0.5 + 0.48 * r * np.sin(t), 0.5 + 0.48 * r * np.cos(t))
        return k

    def disk(self, side):
        outside = side in ("palm", "back")
        levels = {"palm": range(12), "back": range(3, 12), "lining": range(12), "strap": range(3, 12)}[side]
        grid = self.panels[side] = {}
        hub = self.vertex((*BALL[:2], {"palm": 19.7, "back": -31, "lining": 15.4, "strap": -26}[side]))
        for j in levels:
            stride = 4 if j == 0 else (2 if j < 3 else 1)
            grid[j] = [self.point(side, i, j) for i in range(0, N, stride)]
        # Low curvature near the palm center needs fewer samples.
        for j, h in zip([None, *levels], levels):
            if h > 0 and len(grid[h]) == N and j is not None and len(grid[j]) == N:
                break
            outer = grid[h]
            inner = grid[j] if j is not None else [hub]
            for b in range(len(outer)):
                a, c = b * len(inner) // len(outer), (b + 1) * len(inner) // len(outer)
                self.faces.append((inner[a], outer[b], outer[(b + 1) % len(outer)]))
                self.parts.append(side)
                if c != a and len(inner) > 1:
                    self.faces.append((inner[a], outer[(b + 1) % len(outer)], inner[c % len(inner)]))
                    self.parts.append(side)
        for i in range(N):
            k = (i + 1) % N
            for j, h in pairwise(levels):
                if len(grid[j]) < N:
                    continue
                if not outside and j >= self.limit(i):
                    continue
                if outside and any(a <= i < b and c <= j < d for a, b, c, d in self.holes):
                    continue
                if side in ("back", "strap") and 27 <= i < 33 and 3 <= j < 6:
                    continue
                face = [grid[j][i], grid[j][k], grid[h][k], grid[h][i]]
                if outside and j == 9 and self.eyelet(i):
                    self.laces.append((side, i, face))
                else:
                    label = "web" if outside and 0 <= i < 8 and j >= 4 else side
                    self.patch(face, label)

    def eyelet(self, i):
        # Leave the first-base and fielder break clear of the crossing rim lace.
        if not self.p.catcher and i == 20:
            return False
        return i in (0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 39, 41, 43) and not (
            any(a <= i < b and c <= 9 < d for a, b, c, d in self.holes)
        )

    def limit(self, i):
        if 25 <= i < 35:
            return 11
        if 35 <= i < 40:
            return 6
        if 0 <= i < (6 if self.p.catcher else 7):
            return 3
        return 5

    def close(self):
        palm, back, lining, strap = self.panels.values()
        for i in range(N):
            k = (i + 1) % N
            j = self.limit(i)
            if j == 11:
                for a, b in ((palm, lining), (back, strap)):
                    self.patch([a[j][i], a[j][k], b[j][k], b[j][i]], "binding")
            else:
                self.patch([lining[j][i], lining[j][k], strap[j][k], strap[j][i]], "lining")
                if not any(a <= i < b and d == 11 for a, b, c, d in self.holes):
                    self.patch([palm[11][i], palm[11][k], back[11][k], back[11][i]], "binding")
            low, high = sorted([self.limit((i - 1) % N), j])
            for j in range(low, high):
                self.patch([lining[j][i], lining[j + 1][i], strap[j + 1][i], strap[j][i]], "lining")
            if high == 11 and low < high:
                self.patch([palm[11][i], back[11][i], strap[11][i], lining[11][i]], "binding")

        def rim(first, last, low, high, skin, inner):
            for i in (first, last):
                a = [row[i] for j, row in skin.items() if low <= j <= high]
                b = [row[i] for j, row in inner.items() if low <= j <= high]
                if len(b) == 2 and len(a) > 2:
                    self.patch([a[0], a[1], b[1], b[0]], "binding")
                    for u, v in pairwise(a[1:]):
                        self.faces.append((u, v, b[1]))
                        self.parts.append("binding")
                else:
                    self.bridge(a, b, "binding")
            for j in (low, high):
                if j == 11:
                    continue
                self.bridge(skin[j][first : last + 1], inner[j][first : last + 1], "binding")

        rim(27, 33, 3, 6, back, strap)
        for gap in self.holes:
            rim(*gap, palm, back)

    def mesh(self):
        from lacing import thread

        thread(self)
        m = trimesh.Trimesh(np.array(self.points) * 0.001, self.faces, process=False)
        m.vertex_attributes["uv"] = np.array([self.uv.get(k, (0.5, 0.5)) for k in range(len(m.vertices))])
        m.remove_unreferenced_vertices()
        m.fix_normals()
        m.face_attributes["part"] = np.array(self.parts)
        return m
