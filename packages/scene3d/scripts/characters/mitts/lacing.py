"""Sew one continuous folded hide through recessed, punched eyelets at the rim."""

from itertools import pairwise

import numpy as np


def thread(body):
    # The ends of each lace share their vertices with the inset of a punched hole.
    # Stitching into the wall leaves one solid, with no overlapping shells.
    rows = {}
    for side, i, face in body.laces:
        x = np.array([body.points[j] for j in face])
        sign = 1 if side == "palm" else -1
        a, b = x.mean(axis=0), x[[2, 3]].mean(0) - x[[0, 1]].mean(0)
        mid = x[[1, 2]].mean(0) - x[[0, 3]].mean(0)
        u = mid / np.linalg.norm(mid)
        v = b / np.linalg.norm(b)
        w = np.cross(u, v)
        w *= sign * np.sign(w[2]) / np.linalg.norm(w)
        size = min(2.8 if body.p.catcher else 2.25, np.linalg.norm(mid) * 0.28)
        eye = [
            body.vertex(a + size * du * u + dv * v * 1.15 - 0.9 * w)
            for du, dv in [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        ]
        center = np.mean([body.uv[j] for j in face], axis=0)
        for k, j in zip(eye, face):
            body.uv[k] = 0.32 * np.array(body.uv[j]) + 0.68 * center
        body.bridge(face, eye, "eye", loop=True)
        edge = body.panels[side][11]
        tip = np.mean([body.points[edge[j]] for j in (i, (i + 1) % len(edge))], axis=0)
        rows[side, i] = eye, a, tip, u, size

    for (side, i), row in rows.items():
        if side != "palm":
            continue
        start, a, tip, u, size = row
        end, b, base, _, _ = rows["back", i]
        out = tip - a
        out[2] = 0
        out /= np.linalg.norm(out)
        # Round the binding, with the rawhide proud of the rolled edge.
        up = np.array([0.0, 0.0, 1.0])
        left = a + 3.5 * up
        right = b - 3.5 * up
        outer = tip + 5 * out + 3.2 * up + 1.5 * u
        lower = base + 5 * out - 3.2 * up + 1.5 * u
        chain = [start]
        for pos, normal in [(left, out - up), (outer, -up - out), (lower, up - out), (right, out + up)]:
            chain.append(
                [
                    body.vertex(pos + size * s * u + t * normal * 0.78)
                    for s, t in [(-1, -1), (1, -1), (1, 1), (-1, 1)]
                ]
            )
        # Subdivide the long return over the heel so it follows the fold.
        if np.linalg.norm(outer - lower) > 25:
            ring = [body.vertex(0.5 * (body.points[a] + body.points[b])) for a, b in zip(chain[2], chain[3])]
            chain.insert(3, ring)
        chain.append(end)
        for prev, nxt in pairwise(chain):
            body.bridge(prev, nxt, "lace", loop=True)
