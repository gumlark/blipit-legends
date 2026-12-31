"""Sew the body, lining, wrist and web with shared boundary loops. No glued-on solids."""

from itertools import pairwise

import numpy as np
import trimesh

from patterns import BALL, N, curve, outline

RINGS = (0.11, 0.215, 0.325, 0.50, 0.60, 0.68, 0.75, 0.82, 0.89, 0.945, 0.985, 1.0)
# Apertures left between the crossbars. Narrow vertical strips join the bars.
SLOTS = [(1, 6, 4, 6), (1, 6, 7, 9)]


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
        self.roll = {}
        self.points, self.faces, self.parts = [], [], []
        self.edge = outline(pattern)
        self.panels = {}
        self.holes = [] if pattern.catcher else SLOTS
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
            pos[0] += (1 if i == 35 else -1) * np.clip((r - 0.70) * 4, 0, 1)
        # A narrow arched slit above the wrist strap. Keep the upper lip
        # clear of the lower one, including the edges turned under the lining.
        if side in ("back", "strap") and 26 <= i <= 34:
            arch = max(0, 1 - ((i - 30) / 4) ** 2)
            pos[1] += arch * np.interp(r, [0.50, 0.75, 1.0], [-5, 9, 0])
            pos[0] += arch * np.interp(r, [0.50, 0.75, 1.0], [7, 1, 0])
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
        # A short lined sleeve joins the wrist port to the opening under
        # the strap. The rest of the padding can be solid.
        if not outside:
            levels = range(3, 12)
        if self.p.catcher:
            levels = [j for j in levels if j != 10 and (j not in (4, 5) or side != "back")]
        grid = self.panels[side] = {}
        hub = self.vertex((*BALL[:2], {"palm": 4.5, "back": -31, "lining": 1.7, "strap": -26}[side]))
        for j in levels:
            stride = 4 if j == 0 else (2 if j < 3 else 1)
            grid[j] = [self.point(side, i, j) for i in range(0, N, stride)]
        # Low curvature near the palm center needs fewer samples.
        for j, h in zip([None, *levels], levels):
            if not outside:
                break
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
                if not outside and not 25 <= i < 35:
                    continue
                if outside and any(a <= i < b and c <= j < d for a, b, c, d in self.holes):
                    continue
                if side in ("back", "strap") and 27 <= i < 33 and 3 <= j < 6:
                    continue
                face = [grid[j][i], grid[j][k], grid[h][k], grid[h][i]]
                self.patch(face, side)

    def piping(self, palm, back):
        # Turn the hide through a half round at the outside. The two ends
        # come down to a single edge on either side of the hand opening.
        prev = None
        for j in range(35, N + 26):
            i = j % N
            a, b = self.points[palm[i]], self.points[back[i]]
            normal = self.edge[(i + 1) % N] - self.edge[i - 1]
            out = np.array([normal[1] * -1, normal[0], 0]) / np.linalg.norm(normal)
            radius = min((a[2] - b[2]) * 0.48, 11)
            radius *= np.interp(min(j - 35, N + 25 - j), [0, 1, 2, 4], [0, 0.48, 0.69, 1])
            row = [palm[i]]
            if i not in (35, 25):
                for angle in np.linspace(0, np.pi, 6)[1:-1]:
                    z = (1 - np.cos(angle)) * 0.5
                    row.append(self.vertex((1 - z) * a + z * b + radius * np.sin(angle) * out))
            row.append(back[i])
            for k, key in enumerate(row):
                self.roll[key] = ((j - 35) / 34, k / (len(row) - 1))
            if prev is not None:
                if len(prev) == len(row):
                    self.bridge(prev, row, "roll")
                else:
                    short, long = sorted([row, prev], key=len)
                    for l, r in pairwise(long):
                        self.faces.append((short[0], l, r))
                        self.parts.append("binding")
                    self.faces.append((short[0], short[1], long[-1]))
                    self.parts.append("binding")
            prev = row

    def weave(self, first, last, lo, hi, palm, back):
        """Bridge the lips of each window with flat rawhide. Lace ends
        share the hole loop with the crossbar so they follow its fold."""

        def hole(j, i, bias):
            a, b, c, d = corners = [palm[j][i], palm[j][i + 1], back[j][i + 1], back[j][i]]

            def at(t, z):
                u, v = ((1 - t) * self.points[l] + t * self.points[r] for l, r in ((a, b), (d, c)))
                return self.vertex((1 - z) * u + z * v)

            center = 0.5 + bias
            eye = [
                at(center - 0.14, 0.18),
                at(center + 0.14, 0.18),
                at(center + 0.14, 0.8),
                at(center - 0.14, 0.8),
            ]
            self.bridge(corners, eye, "binding", True)
            return eye

        for i in range(first, last):
            skew = 0.065 * (-1 if (i + lo) % 2 else 1)
            low, high = hole(lo, i, skew), hole(hi, i, -skew)
            mid = []
            for t, z in ((0.36, 0.18), (0.64, 0.18), (0.64, 0.8), (0.36, 0.8)):
                a, b = (
                    (1 - t) * self.points[g[lo + 1][i]] + t * self.points[g[lo + 1][i + 1]] for g in (palm, back)
                )
                mid.append(self.vertex((1 - z) * a + z * b))
            self.bridge(low, mid, "lace", True)
            self.bridge(mid, high, "lace", True)

    def close(self):
        palm, back, lining, strap = self.panels.values()
        self.piping(palm[11], back[11])
        for i in range(N):
            k = (i + 1) % N
            if 25 <= i < 35:
                for a, b in ((palm, lining), (back, strap)):
                    self.patch([a[11][i], a[11][k], b[11][k], b[11][i]], "binding")
                self.patch([lining[3][i], lining[3][k], strap[3][k], strap[3][i]], "lining")
        for i in (25, 35):
            self.bridge([row[i] for row in lining.values()], [row[i] for row in strap.values()], "lining")
            self.patch([palm[11][i], back[11][i], strap[11][i], lining[11][i]], "binding")

        def rim(first, last, low, high, skin, inner):
            for i in (first, last):
                a = [row[i] for j, row in skin.items() if low <= j <= high]
                b = [row[i] for j, row in inner.items() if low <= j <= high]
                if len(a) < len(b):
                    a, b = b, a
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
                if skin is back:
                    self.bridge(skin[j][first : last + 1], inner[j][first : last + 1], "binding")

        rim(27, 33, 3, 6, back, strap)
        self.web_start = len(self.faces)
        for gap in self.holes:
            rim(*gap, palm, back)
            self.weave(*gap, palm, back)

    def mesh(self):
        m = trimesh.Trimesh(np.array(self.points) * 0.001, self.faces, process=False)
        m.vertex_attributes["uv"] = np.array([self.uv.get(k, (0.5, 0.5)) for k in range(len(m.vertices))])
        m.vertex_attributes["roll"] = np.array([self.roll.get(k, (0.0, 0.0)) for k in range(len(m.vertices))])
        m.remove_unreferenced_vertices()
        m.fix_normals()
        m.face_attributes["part"] = np.array(self.parts)
        return m
