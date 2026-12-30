"""Collision probes on actual triangles, including the linings and edge stitches."""

import numpy as np
import trimesh
from scipy.spatial import cKDTree


def pairs(a, b):
    # AABB broad phase. Exclude neighbors along the same face, edge or vertex.
    def bounds(t):
        lo, hi = t.min(1), t.max(1)
        return (lo + hi) / 2, (hi - lo) / 2

    x, r = bounds(a.triangles)
    y, s = bounds(b.triangles)
    hits = cKDTree(y).query_ball_point(x, r.max(axis=1) + s.max() + 1e-9, p=np.inf)
    i = np.repeat(np.arange(len(x)), [len(row) for row in hits])
    j = np.fromiter((v for row in hits for v in row), int)
    if a is b:
        keep = i < j
        i, j = i[keep], j[keep]
    keep = np.all(abs(x[i] - y[j]) <= r[i] + s[j] + 1e-9, axis=1)
    i, j = i[keep], j[keep]
    if a is b:
        keep = ~(a.faces[i, :, None] == a.faces[j, None, :]).any(axis=(1, 2))
        i, j = i[keep], j[keep]
    return i, j


def intersections(a, b):
    i, j = pairs(a, b)
    # Triangle separating axes, including the in-plane axes for coplanar faces.
    t, u = a.triangles[i], b.triangles[j]
    e, f = np.roll(t, -1, axis=1) - t, np.roll(u, -1, axis=1) - u
    n, m = a.face_normals[i], b.face_normals[j]
    tests = [n, m]
    for k in range(3):
        tests.extend([np.cross(e[:, k], n), np.cross(f[:, k], m)])
        tests.extend(np.cross(e[:, k], f[:, h]) for h in range(3))
    keep = np.ones(len(i), dtype=bool)
    for axis in tests:
        x, y = np.einsum("ijk,ik->ij", t, axis), np.einsum("ijk,ik->ij", u, axis)
        eps = np.linalg.norm(axis, axis=1) * 1e-9
        keep &= (x.min(1) <= y.max(1) + eps) & (y.min(1) <= x.max(1) + eps)
    return i[keep], j[keep]


def clearance(mesh, center):
    pts = np.broadcast_to(center, (len(mesh.faces), 3))
    on_face = trimesh.triangles.closest_point(mesh.triangles, pts)
    return np.linalg.norm(pts - on_face, axis=1).min()
