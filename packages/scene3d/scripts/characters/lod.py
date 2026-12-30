"""Levels of detail that keep a subset of the original vertices, so weights and shapes stay exact."""

import ctypes

import meshoptimizer as mo
import numpy as np
from leather import JOINTS as HAND
from meshoptimizer import simplifier
from meshops import edges

# The binding leaves this call's signature undeclared, so floats would not convert.
_f, _u, _z = ctypes.POINTER(ctypes.c_float), ctypes.POINTER(ctypes.c_uint), ctypes.c_size_t
simplifier.lib.meshopt_simplifyWithAttributes.argtypes = [
    _u, _u, _z, _f, _z, _z, _f, _z, _f, _z, ctypes.POINTER(ctypes.c_ubyte), _z, ctypes.c_float, ctypes.c_uint, _f,
]  # fmt: skip
simplifier.lib.meshopt_simplifyWithAttributes.restype = _z

# Near-level triangle budgets; paired parts are counted once.
NEAR = {
    "head": 2600, "eyes": 100, "arm": 420, "hand": 700, "wrist": 90, "hair_short": 420, "hair_full": 480,
    "jersey": 1950, "pants": 1700, "pants_high": 1550, "belt": 300, "sock": 260, "shoe": 900,
    "cap": 560, "helmet": 660, "catcher_helmet": 360, "mask": 1000, "glove": 2400, "mitt": 3200, "first": 3200,
    "chest_protector": 800, "shin_guard": 620, "bat": 320,
}  # fmt: skip
LEVELS = {"near": 1.0, "mid": 0.32, "far": 0.085}
# From afar, hard shells fall apart sooner than cloth and get more; the dense scans can spare some.
FIRMER = {"pants": 1.12, "shoe": 0.82, "glove": 1.1, "mitt": 1.1, "first": 1.1, "helmet": 1.6, "catcher_helmet": 2.4, "cap": 1.4, "eyes": 1.5, "mask": 4.0, "chest_protector": 3.0}
# Coarse cloth can bulge through what is worn over it, so that stands further off at a distance.
STANDOFF = {
    "near": {"chest_protector": 0.006, "shin_guard": 0.005},
    "mid": {"chest_protector": 0.010, "shin_guard": 0.007},
    "far": {"chest_protector": 0.018, "shin_guard": 0.010},
}


# Hats sit on top of a player's outline, where a coarse one looks crumpled, and the sleeves carry the league's mark.
# Legs and shin guards have to stay round, or they turn into lines and holes. More than 2.6 leaves a slit along the guards' edge.
FAR_MORE = {"jersey": 1.6, "pants": 1.7, "pants_high": 1.7, "shin_guard": 2.6, "cap": 3.4, "helmet": 3.8, "catcher_helmet": 4.5}


def budget(part, level):
    extra = 1 if level == "near" else FIRMER.get(part.name, 1)
    if level == "far":
        extra = FAR_MORE.get(part.name, extra)
    return max(int(NEAR[part.name] * LEVELS[level] * extra), 24)


JOINTS = ("elbow", "knee", "hip", "shoulder")

SLEEVE_ENDS = 8
# Heights on each leg, from the hem to the middle of the thigh, that stay round from afar.
LEG_RINGS, LEG_SIDES = (0.1, 0.24, 0.38, 0.5, 0.6, 0.72, 0.84), 6


def places(part):
    """The same number for all vertices at one spot, which are split where the texture has a seam."""
    return np.unique(part.v.round(5), axis=0, return_inverse=True)[1].reshape(-1)


def leg_rings(part, place):
    """Points around each leg of the pants.

    To the simplifier a leg folded flat is a small error, since its two halves only move by a few
    centimeters. From the side such a leg is a line.
    """
    v, points = part.v, []
    for side in (-1, 1):
        leg = v[:, 0] * side > 0.02
        for y in LEG_RINGS:
            y = max(y, v[leg, 1].min() + 0.02)
            ring = np.flatnonzero(leg & (np.abs(v[:, 1] - y) < 0.025))
            out = v[ring] - (v[ring].max(0) + v[ring].min(0)) / 2
            angle, far = np.arctan2(out[:, 2], out[:, 0]), np.hypot(out[:, 0], out[:, 2])
            for k in range(LEG_SIDES):
                off = np.abs(np.angle(np.exp(1j * (angle - 2 * np.pi * k / LEG_SIDES))))
                points.append(ring[(off * far.mean() + np.abs(out[:, 1]) + (far.mean() - far).clip(0)).argmin()])
    return np.isin(place, place[points])


def kept(part, afar):
    """Points that stay at every level, or at the simplest one.

    The widest point of the hips on each side, or they come out narrower than the cloth hangs, and a
    ring around the end of each sleeve, or the arm shows through.
    """
    keep = np.zeros(len(part.v), np.uint8)
    if part.name == "jersey":
        # Cloth that is split along a seam still ends only where no other triangle has the same two places.
        place = places(part)
        e, n = edges(place[part.f])
        rim = np.isin(place, e[n == 1]) & (part.v[:, 1] > 1.1)
        for side in (-1, 1):
            end = np.flatnonzero(rim & (part.v[:, 0] * side > 0.25))
            out = part.v[end] - part.v[end].mean(0)
            # Around the arm, which points down and out in the bind pose.
            angle = np.arctan2(out[:, 2], out[:, 0] * side + out[:, 1])
            for k in range(SLEEVE_ENDS):
                off = np.abs(np.angle(np.exp(1j * (angle - 2 * np.pi * k / SLEEVE_ENDS))))
                keep[place == place[end[off.argmin()]]] = 1
    if part.name.startswith("pants"):
        hips = np.flatnonzero((part.v[:, 1] >= 0.86) & (part.v[:, 1] < 1.0))
        keep[hips[[part.v[hips, 0].argmin(), part.v[hips, 0].argmax()]]] = 1
        if afar:
            keep[leg_rings(part, places(part))] = 1
    return keep


def simplify(part, target, weights, names):
    # Mitts have paired walls. Collapsing them independently tears the web
    # and lets triangles cross the ball, so the pattern provides each cut.
    if hasattr(part.scan, "middle") and target < NEAR[part.name]:
        return part.scan.far if target < NEAR[part.name] * 0.2 else part.scan.middle
    f = part.f
    if target < NEAR.get(part.name, 0):  # studs are lost at a distance and only waste triangles
        f = f[~np.logical_or.reduce([m for label, m in part.patches if "studs" in label] or [np.zeros(len(f), bool)])]
    f = np.ascontiguousarray(f, np.uint32).ravel()
    if target * 3 >= len(f):
        return f.reshape(-1, 3).astype(int)
    # Leather that folds has to keep the edges it folds along.
    leather = part.name in ("glove", "mitt", "first")
    bends = [names.index(f"{j}_l") for j in ["hand", *HAND]] if leather else [names.index(f"{j}_{s}") for j in JOINTS for s in "lr"]
    # Texture coordinates count too, or straight cuts across curved seams sample the empty gutter.
    attributes = np.concatenate([part.n, weights[:, bends], part.uv * 2], 1).astype(np.float32)
    # Pants bend most, and hips.ts spreads the bend along the edges left here: too few make a shelf of the hip.
    folds, bend = (0.5, 0.6) if part.name.startswith("pants") else (0.35, 0.6 if leather else 0.25)
    importance = np.array([folds] * 3 + [bend] * len(bends) + [1.0] * 2, np.float32)
    out = np.zeros(len(f), np.uint32)
    count = mo.simplify_with_attributes(
        out, f, part.v.astype(np.float32), np.ascontiguousarray(attributes), importance,
        vertex_lock=kept(part, target < NEAR.get(part.name, 0) * 0.2), target_index_count=target * 3, target_error=1.0, options=0,
    )  # fmt: skip
    if count == 0:  # nothing left at this budget; the caller's coarser look is a small remnant
        return simplify(part, target * 2, weights, names)
    return out[:count].reshape(-1, 3).astype(int)


def ordered(f, count):
    """Cache-friendly triangle order and the matching vertex order."""
    index = np.ascontiguousarray(f, np.uint32).ravel()
    best = np.zeros_like(index)
    mo.optimize_vertex_cache(best, index, len(index), count)
    seen, first = np.unique(best, return_index=True)
    keep = seen[np.argsort(first)].astype(int)
    remap = np.zeros(count, int)
    remap[keep] = np.arange(len(keep))
    return keep, remap[best.astype(int)].reshape(-1, 3)
