"""Shared catcher mesh primitives and GLB export. Project original, GPL-3.0-only."""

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


def unwrap(p, faces, zones, crown):
    """Box unwrap the painted parts. Split at chart boundaries but retain smooth normals."""
    a, b, c = p[faces].transpose(1, 0, 2)
    axis = np.abs(np.cross(b - a, c - a)).argmax(axis=1)
    # Project each triangle along its dominant normal so even the plate returns
    # and the raised vent edges have a nonzero UV derivative.
    chart = np.where(zones[faces[:, 0]] == ZONES.index("helmet"), axis, -1)
    chart[crown] = 3
    pairs = np.column_stack([faces.ravel(), np.repeat(chart, 3)])
    keys, remap = np.unique(pairs, axis=0, return_inverse=True)
    source, planes = keys.T
    uv = np.zeros((len(keys), 2))
    # Reuse the unmarked interior of the existing catcher's helmet island.
    # All three charts tile the same lacquer, 80 px square plus a mip margin.
    local = (p[source] - [0, 1.710, 0.035]) / 0.34
    for axis, columns in enumerate(((2, 1), (0, 2), (0, 1))):
        mask = planes == axis
        uv[mask] = ([1034, 1725] + 80 * local[mask][:, columns]) / 2048
    # A continuous projection over the hockey crown keeps tangent-space
    # detail from changing direction at the edges of the box charts.
    # Use a quiet 18 px patch of the same glossy helmet swatch.
    dome = planes == 3
    cap = p[source[dome]] - [0, 1.756, 0.05]
    uv[dome] = ([1063, 1701] + 9 * cap[:, [0, 2]] / (0.14 + cap[:, 1:2])) / 2048
    return source, remap.reshape(-1, 3), uv


class Mesh:
    """Millimetres, +Z toward the pitcher. Keep material seams split."""

    def __init__(self):
        self.parts = []
        self.shading = []
        self.crown = []

    def add(self, zone, points, triangles, shading=None, *, crown=False):
        self.crown.extend(np.broadcast_to(crown, len(triangles)))
        self.shading.append(shading)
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
        source, triangles, uv = unwrap(p, f, zones, self.crown)
        start = len(source)
        n = normals(p, f)
        start_at = 0
        for (_, vertices, _), smooth in zip(self.parts, self.shading):
            if smooth is not None:
                n[start_at : start_at + len(vertices)] = smooth
            start_at += len(vertices)
        writer.mesh(
            name,
            triangles,
            p[source],
            n[source],
            uv,
            np.tile([HEAD, 0, 0, 0], (start, 1)),
            np.tile([1.0, 0, 0, 0], (start, 1)),
            zones[source],
            np.empty((start, 0, 3)),
            [],
        )
        return len(f)


def grid(rows, columns):
    faces = []
    for r in range(rows - 1):
        for j in range(columns - 1):
            a = r * columns + j
            faces.extend(
                [[a, a + 1, a + columns], [a + columns, a + 1, a + columns + 1]]
            )
    return np.array(faces)


def band(mesh, left, right, normal, detailed):
    """Elastic webbing between two edges. The second layer is 2 mm outside the contact face."""
    inside = np.stack([left, right], axis=1)
    out = inside + 2 * np.asarray(normal).reshape(-1, 1, 3)
    f = grid(len(left), 2)
    if detailed:
        v = np.concatenate([inside, out], axis=1)
        # Each station encircles the section in the same order.
        v = v[:, [0, 1, 3, 2, 0]].reshape(-1, 3)
        mesh.add("strap", v, grid(len(left), 5))
    else:
        mesh.add("strap", out.reshape(-1, 3), f)


def rim(mesh, points, faces, inner, zone="lining"):
    """Turn a sheet back on itself at all its free edges."""
    edges = {edge for a, b, c in faces for edge in [(a, b), (b, c), (c, a)]}
    for a, b in sorted(edges):
        if (b, a) not in edges:
            mesh.add(
                zone, [points[a], points[b], inner[a], inner[b]], [[0, 2, 1], [1, 2, 3]]
            )


def save(name, level, body, guard):
    writer = Writer("BlipIt Legends | GPL-3.0-only")
    shell = body.export(writer, "catcher_helmet")
    frame = guard.export(writer, "mask")
    size = writer.save(ASSETS / f"{name}-{level}.glb")
    print(name, level, shell, frame, shell + frame, size)
