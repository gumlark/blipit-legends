"""Cap, batting helmet, catcher's helmet and face mask, fitted to the reference head."""

import numpy as np
from athlete import MORPHS
from garments import ramp
from meshops import Nearest, normals, smooth
from part import Part, join, slab
from skin import landmarks, surface

SEGMENTS = 72


class Skull:
    def __init__(self, athlete):
        self.athlete, self.mark = athlete, landmarks(athlete)
        v, _, _, _, m, _ = surface(athlete, "body")
        near = v[:, 1] > self.mark["neck"][1] + 0.02
        self.v, self.m = v[near], m[near]
        top = self.v[self.v[:, 1] > self.mark["eye"][1] + 0.03]
        self.centre = np.array([0, self.mark["eye"][1] + 0.045, (top[:, 2].max() + top[:, 2].min()) / 2])
        self.lookup = Nearest(self.v[::3])

    def support(self, directions, ears=False):
        """Convex reach of the head along each direction, so shells never touch the skin."""
        points = self.v if ears else self.v[np.abs(self.v[:, 0]) < 0.081]
        points = points[(points[:, 1] > self.mark["eye"][1] + 0.02) | ears]
        q = points - self.centre
        reach = np.linalg.norm(q, axis=1)
        unit = q / reach[:, None]
        near = directions @ unit.T
        weight = np.exp((near - 1) * 90)
        return (weight * reach).sum(1) / weight.sum(1), np.max(np.where(near > 0.985, reach, 0), axis=1)

    def carry(self, v):
        """Headgear is rigid on the head and follows changes in head size."""
        names = list(self.athlete.joints)
        w = np.zeros((len(v), len(names)))
        w[:, names.index("head")] = 1
        return w, self.lookup.blend(v, self.m[::3], 40)


def grid_faces(rows, columns, wrap):
    f = []
    for r in range(rows - 1):
        for c in range(columns if wrap else columns - 1):
            a, b = r * columns + c, r * columns + (c + 1) % columns
            f += [[a, a + columns, b], [b, a + columns, b + columns]]
    return f


def fullness(phi):
    """Crowns stand away from the head at the shoulders of the dome, not at its tip."""
    return np.sin(np.clip(phi, 0, np.pi / 2)) ** 0.8 * (1 - 0.6 * ramp(phi, 0.8, 1.5))


def dome(skull, gap, rim, rise, ears=False, rows=16):
    """Crown from the rim height function up to the button; theta 0 faces forward."""
    theta = np.linspace(0, 2 * np.pi, SEGMENTS, endpoint=False)
    low = rim(theta)
    v = []
    for r in range(rows):
        t = r / rows
        # Elevation of this row: starts at the rim and closes at the pole.
        flat = np.full(SEGMENTS, 0.095)
        start = np.arctan2(low - skull.centre[1], flat)
        phi = start + (np.pi / 2 - start) * (t**0.9)
        d = np.stack([np.sin(theta) * np.cos(phi), np.sin(phi), np.cos(theta) * np.cos(phi)], 1)
        mean, most = skull.support(d, ears)
        reach = np.maximum(mean, most) + gap + rise(theta) * fullness(phi)
        v.append(skull.centre + d * reach[:, None])
    _, top = skull.support(np.array([[0, 1.0, 0]]), ears)
    v.append(skull.centre + [[0, top[0] + gap + rise(np.zeros(1))[0] * fullness(np.array(np.pi / 2)), -0.002]])
    f = grid_faces(rows, SEGMENTS, True)
    last = (rows - 1) * SEGMENTS
    f += [[last + i, rows * SEGMENTS, last + (i + 1) % SEGMENTS] for i in range(SEGMENTS)]
    f = np.array(f)[:, [0, 2, 1]]
    v = np.concatenate(v)
    return smooth(v, f, 6, 0.4), f


def bill(edge, length, droop, curve, spread, thickness=0.0032):
    """Curved visor grown out of the crown's front edge (ordered left to right)."""
    rows, n = 9, len(edge)
    s = np.linspace(-1, 1, n)
    out = length * np.sqrt(np.clip(1 - (np.abs(s) * 0.992) ** 2.6, 0, 1))
    v = []
    for r in range(rows):
        t = r / (rows - 1)
        q = edge.copy()
        q[:, 2] += out * t
        q[:, 0] *= 1 + spread * np.sin(t * np.pi * 0.5)
        q[:, 1] += -droop * t * length - curve * (np.abs(s) ** 2) * t * np.clip(1.6 - 1.2 * np.abs(s), 0, 1) + 0.002 * (1 - t)
        v.append(q)
    f = np.array(grid_faces(rows, n, False))
    v = np.concatenate(v)
    return v, f, v - [0, thickness, 0], f[:, [0, 2, 1]]


def shell_part(skull, name, zone, v, f, depth, density=0.8):
    w, m = skull.carry(v)
    part = slab(name, v, f, w, m, depth, zone, density=density)
    return part.split("front", lambda p: p[:, 2] - skull.centre[2])


def visor(skull, name, zone, crown, arc, **shape):
    front = crown[:SEGMENTS]
    ids = [i % SEGMENTS for i in range(-arc, arc + 1)]
    v, f, under, g = bill(front[ids] + [0, 0.004, -0.003], **shape)
    if normals(v, f)[:, 1].mean() < 0:
        f, g = g, f
    top = slab(name, v, f, *skull.carry(v), 0.0032, zone, density=0.8)
    low = Part(f"{name}_under", under, g, *skull.carry(under), zone, density=0.4)
    return [top, low]


def cap(skull):
    rim = lambda t: skull.mark["eye"][1] + 0.047 - 0.034 * (1 - np.cos(t)) / 2  # noqa: E731
    rise = lambda t: 0.020 + 0.010 * np.cos(t)  # noqa: E731
    v, f = dome(skull, 0.0055, rim, rise)
    parts = [shell_part(skull, "crown", "cap", v, f, 0.004)]
    parts += visor(skull, "bill", "bill", v, 13, length=0.070, droop=0.18, curve=0.020, spread=0.02)
    parts.append(knob(skull, v[-1], 0.0065, "button"))
    return join("cap", *parts)


def knob(skull, at, radius, zone):
    k = 8
    a = np.linspace(0, 2 * np.pi, k, endpoint=False)
    ring = np.stack([np.cos(a), 0 * a, np.sin(a)], 1) * radius
    v = np.concatenate([at + ring - [0, 0.001, 0], [at + [0, radius * 0.55, 0]]])
    f = np.array([[(i + 1) % k, i, k] for i in range(k)])
    part = Part("button", v, f, *skull.carry(v), zone)
    part.patches = [("flat", np.ones(len(f), bool))]
    return part


def helmet(skull):
    eye = skull.mark["eye"][1]

    def rim(t):
        side = np.abs(np.arctan2(np.sin(t), np.cos(t)))
        flap = ramp(side, 0.95, 1.20) * (1 - ramp(side, 1.95, 2.35))
        return eye + 0.034 - 0.082 * flap - 0.040 * ramp(side, 1.95, 2.6)

    v, f = dome(skull, 0.012, rim, lambda t: 0.007 + 0 * t, ears=True, rows=20)
    parts = [shell_part(skull, "shell", "helmet", v, f, 0.009)]
    parts += visor(skull, "peak", "helmet", v, 12, length=0.062, droop=0.16, curve=0.016, spread=0.0)
    return join("helmet", *parts)
