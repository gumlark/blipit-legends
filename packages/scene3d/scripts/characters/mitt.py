"""The two mitts: sculpted finely as distance fields, then read like the scans of the other gear.

The catcher's is nearly round, with one thick, spongy cushion all the way around a deep pocket and a
web in one piece. The first baseman's is a long, wide scoop: one broad side for all four fingers, a
thumb of its own, and a large web laced between them. Neither has separate fingers. Both are sculpted
lying flat, and then folded the way years of catches leave them.

Everything is in the frame of the left hand (see `equipment.Hand`), in metres: x toward the little
finger, y toward the fingertips, z out of the palm. `turn` goes round the pocket from the top, toward
the little finger; `inside` is the way in from the rim. No real maker's mitt was copied: the shapes
follow the league's limits and what all makers' mitts share.
"""

from dataclasses import dataclass

import numpy as np
from equipment import WRIST
from garments import ramp
from leather import fold, hang, joints, on_bones, turns
from meshops import normals
from part import Part, join
from scans import Scan, reduced
from scipy.interpolate import PchipInterpolator
from scipy.spatial import KDTree
from sdf import capsule, ellipsoid, subtract, union
from skimage.measure import marching_cubes

STEP = 0.0013
LOW, HIGH = np.array([-0.180, -0.050, -0.050]), np.array([0.130, 0.320, 0.100])


@dataclass
class Make:
    middle: tuple  # of the pocket
    rim: tuple  # corners of the outline, from the end of the web toward the little finger and around
    web: tuple  # its two ends, as turns
    hinge: float  # where the thumb's cushion parts from the other at the heel, as a turn
    thick: tuple  # the cushion over the fingers, at the heel and over the thumb
    wide: tuple  # how far the cushion reaches in from the rim, for the same three
    proud: float  # how much of the cushion stands out toward the ball, 0 to 1
    palm: float  # thickness of the leather in the pocket
    bowl: float  # how far the rim stands out of the palm while the mitt lies flat
    sag: float  # how far the web hangs back
    straps: tuple  # gaps between the straps of an open web, from its middle toward the fingers
    deep: float  # how far the web reaches down toward the pocket
    laces: float  # between two turns of the lace around the rim
    dashes: tuple  # lace along the cushion's inner edge: between two, and how far in on the back
    bones: float  # how clearly the hand shows on the back
    set: np.ndarray  # how it is folded when nobody pulls at it


CATCHER = Make(
    middle=(-0.024, 0.104), web=(-0.84, -0.10), hinge=-2.72,
    rim=((-0.044, 0.236), (-0.018, 0.245), (0.026, 0.240), (0.070, 0.216), (0.102, 0.170), (0.112, 0.112), (0.101, 0.054), (0.076, 0.004), (0.046, -0.026), (0.000, -0.031), (-0.050, -0.031), (-0.094, -0.020), (-0.128, 0.024), (-0.148, 0.084), (-0.151, 0.142), (-0.140, 0.186), (-0.124, 0.206), (-0.096, 0.200), (-0.068, 0.212)),
    thick=(0.056, 0.062, 0.054), wide=(0.064, 0.058, 0.050), proud=0.95, palm=0.011, bowl=0.030, sag=0.012, straps=(), deep=0.066, laces=0.0185, dashes=(0.042, 0.038), bones=0.9,
    set=turns((30, 10, 5), [(5, 8, 8), (6, 9, 9), (6, 9, 9), (4, 8, 8)], [(2, 2, 2), (8, 4, 3), (16, 6, 4), (26, 9, 5)]),
)  # fmt: skip
FIRST = Make(
    middle=(-0.024, 0.118), web=(-0.98, -0.04), hinge=-2.66,
    rim=((-0.052, 0.268), (-0.030, 0.294), (0.008, 0.304), (0.050, 0.290), (0.084, 0.252), (0.101, 0.200), (0.104, 0.148), (0.095, 0.090), (0.076, 0.036), (0.050, -0.012), (0.018, -0.025), (-0.036, -0.026), (-0.078, -0.012), (-0.112, 0.030), (-0.138, 0.080), (-0.150, 0.132), (-0.150, 0.176), (-0.134, 0.200), (-0.112, 0.202), (-0.082, 0.232)),
    thick=(0.036, 0.044, 0.050), wide=(0.040, 0.046, 0.048), proud=0.90, palm=0.009, bowl=0.036, sag=0.022, straps=(-0.0405, -0.0135, 0.0135, 0.0405), deep=0.080, laces=0.0175, dashes=(0.030, 0.034), bones=0.85,
    set=turns((32, 10, 5), [(5, 8, 8), (6, 9, 9), (6, 9, 9), (4, 8, 8)], [(2, 2, 2), (8, 4, 3), (16, 6, 4), (26, 9, 5)]),
)  # fmt: skip


def bump(x, width):
    return np.exp(-((x / width) ** 2))


def lumps(p, scale, seed):
    """Smooth unevenness, -1 to 1, with about `scale` radians to the metre."""
    random, out = np.random.default_rng(seed), 0
    for _ in range(5):
        way = random.normal(size=3)
        way *= scale * random.uniform(0.6, 1.4) / np.linalg.norm(way)
        out = out + np.sin(p @ way + random.uniform(0, 2 * np.pi))
    return out / 5


def outline(m):
    """How far the rim is from the middle of the pocket, and how far along the rim, for each turn."""
    x, y = (np.array(m.rim) - m.middle).T
    turn, far = np.arctan2(x, y), np.hypot(x, y)
    order = np.argsort(turn)
    turn, far = turn[order], far[order]
    around = np.concatenate([turn[-4:] - 2 * np.pi, turn, turn[:4] + 2 * np.pi])
    curve = PchipInterpolator(around, np.concatenate([far[-4:], far, far[:4]]))
    at = np.linspace(-np.pi, np.pi, 721)
    r = curve(at)
    r = np.real(np.fft.ifft(np.fft.fft(r[:-1]) * np.exp(-((np.fft.fftfreq(720) * 720 / 20) ** 2))))
    r = np.append(r, r[0])
    steps = np.hypot(np.diff(r * np.sin(at)), np.diff(r * np.cos(at)))
    return at, r, np.concatenate([[0], np.cumsum(steps)])


@dataclass
class Place:
    """Where points are, seen from the pocket."""

    turn: np.ndarray
    inside: np.ndarray
    run: np.ndarray  # along the rim
    up: np.ndarray  # above the middle of the leather
    half: np.ndarray  # thickness of the leather, to either side of its middle
    pad: np.ndarray  # 1 where there is a cushion, 0 in the web
    wide: np.ndarray  # how far that cushion reaches in


def place(m, p):
    at, rim, run = outline(m)
    x, y = p[..., 0] - m.middle[0], p[..., 1] - m.middle[1]
    turn, away = np.arctan2(x, y), np.hypot(x, y)
    far = np.interp(turn, at, rim)
    inside = far - away
    pad = np.maximum(ramp(turn, m.web[1] - 0.10, m.web[1] + 0.07), ramp(-turn, -m.web[0] - 0.10, -m.web[0] + 0.07))
    heel = ramp(np.abs(turn), 1.7, 2.5)
    thick, wide = (np.where(turn > 0, fingers, thumb) * (1 - heel) + low * heel for fingers, low, thumb in (m.thick, m.wide))
    thick = thick * (1 + 0.08 * lumps(p, 60, 3))
    # A puffy cushion: full to its inner edge, where it drops to the leather of the pocket.
    cushion = 1 - ramp(inside, wide * 0.78, wide * 1.16)
    cushion = cushion * (1 - 0.80 * bump(np.angle(np.exp(1j * (turn - m.hinge))) * away, 0.0095))
    half = 0.5 * (m.palm + (thick - m.palm) * cushion * pad) * (1 - 0.35 * (1 - pad) * ramp(-inside, -0.10, -0.06))
    middle = 0.002 + m.bowl * np.clip(away / far, 0, 1.1) ** 2.2 + m.proud * (half - 0.5 * m.palm)
    # The web hangs back between its ends, without a step beside them.
    between = np.clip((turn - m.web[0]) / (m.web[1] - m.web[0]), 0, 1)
    web = np.sin(np.pi * between) ** 2 * np.sin(np.pi * np.clip(inside / 0.090, 0, 1)) ** 2
    return Place(turn, inside, np.interp(turn, at, run), p[..., 2] - middle + m.sag * web, half, pad, wide)


def body(m, p, at):
    """Cushion, palm, back and cuff, before anything is sewn."""
    d = np.hypot(np.maximum(at.half - at.inside, 0), at.up) - at.half
    # One smooth piece of leather covers the fingers on the back.
    d = union(d, ellipsoid(p, (0.006, 0.098, -0.009), (0.062, 0.082, 0.017 * m.bones)), 0.022)
    d = union(d, capsule(p, (-0.052, 0.045, -0.004), (-0.098, 0.128, 0.004), 0.015 * m.bones), 0.014)
    # The strap closes the back of the hand above the wrist, which bends freely below it.
    d = union(d, capsule(p, (-0.030, 0.004, 0.010), (0.030, 0.004, 0.010), 0.025), 0.022)
    d = union(d, ellipsoid(p, (0.002, 0.026, 0.004), (0.056, 0.036, 0.034)), 0.022)
    d = subtract(d, ellipsoid(p, *WRIST), 0.004)
    # The back is open above the wrist strap.
    slot = ellipsoid(p, (0.004, 0.054, -0.016), (0.034, 0.0115, 0.016))
    return subtract(d, slot, 0.003), slot


def seams(m, p, at):
    """(depth, tone) where pieces of leather are sewn together. `tone` is a second color, 0 to 1."""
    front = ramp(at.up, -0.004, 0.006)
    back, long = 1 - front, max(y for _, y in m.rim) / 0.225
    # A cord runs along the inner edge of the cushion, sewn in on both sides.
    off = at.inside - at.wide * 1.10
    cord = front * at.pad * bump(off, 0.0020)
    depth = front * at.pad * 0.0014 * (bump(off - 0.0044, 0.0011) + bump(off + 0.0044, 0.0011)) - 0.0020 * cord
    # Another runs around the back, where the cushion's cover meets the piece over the fingers.
    off = at.inside - 0.058
    welt = back * at.pad * bump(off, 0.0021) * ramp(-np.abs(at.turn), -2.5, -2.2)
    depth += back * at.pad * ramp(-np.abs(at.turn), -2.5, -2.2) * 0.0014 * (bump(off - 0.0045, 0.0012) + bump(off + 0.0045, 0.0012)) - 0.0020 * welt
    # Two rows of stitches run up between each two fingers.
    on = back * ramp(at.inside, 0.064, 0.070) * ramp(p[..., 1], 0.070, 0.076)
    thread = 0.55 + 0.45 * np.sin(p[..., 1] * 2 * np.pi / 0.0050)
    for low, high in ((-0.022, -0.034), (0.004, 0.008), (0.029, 0.046)):
        off = p[..., 0] - (low + (high - low) * np.clip((p[..., 1] - 0.06) / (0.12 * long), 0, 1.4))
        depth += on * (0.0016 * bump(off, 0.0030) + 0.0010 * thread * bump(np.abs(off) - 0.0036, 0.0008))
    # The strap over the wrist lies on top, bound along its edges.
    on = back * ramp(-np.abs(p[..., 0]), -0.054, -0.050)
    off = np.abs(p[..., 1] - 0.024)
    strap = on * ramp(-off, -0.0130, -0.0115)
    depth += on * (0.0016 * bump(off - 0.0145, 0.0014) + 0.0010 * bump(off - 0.0090, 0.0008)) - 0.0026 * strap
    # Stitches follow the rim, a finger's breadth in.
    depth += front * at.pad * 0.0009 * bump(at.inside - 0.011, 0.0009)
    return depth, np.max([0.9 * cord, 0.9 * welt, 0.6 * strap], 0)


def worn_in(m, p, at):
    """How deep the leather is creased at each point."""
    front = ramp(at.up, -0.004, 0.006)
    # Wrinkles run out of the pocket over the heel, where the mitt folds, some long, some broken off.
    heel = np.arctan2(p[..., 0] - m.middle[0] + 0.01, 0.10 - p[..., 1])
    wave = np.sin(heel * 15 + 1.3 * np.sin(p[..., 1] * 47) + 1.8 * lumps(p, 60, 7))
    wrinkle = np.clip(1 - np.abs(wave) / 0.17, 0, 1) * front * ramp(np.abs(at.turn), 1.7, 2.3) * ramp(at.inside, 0.008, 0.030) * ramp(-at.inside, -0.092, -0.066)
    wrinkle *= np.clip(0.60 + 0.8 * lumps(p, 45, 11), 0, 1)
    # The cushion and the back buckle across the way they bend.
    ripple = np.sin(at.run * 260 + 6.0 * lumps(p, 34, 5) + 70 * at.inside) * np.clip(lumps(p, 52, 9) * 2.0 - 0.45, 0, 1)
    return 0.0021 * wrinkle + 0.0010 * np.clip(ripple, 0, 1) * at.pad * ramp(-at.inside, -0.075, -0.050)


def near(run, apart):
    """How far a place along the rim is from the nearest of things that are so far apart."""
    return (run / apart - np.round(run / apart)) * apart


def webbing(m, p, at):
    """The web between thumb and fingers: its rim, its gaps, its laces and its seams."""
    across = (at.turn - m.web[0]) / (m.web[1] - m.web[0])
    wide = (m.web[1] - m.web[0]) * np.interp(0.5 * sum(m.web), *outline(m)[:2])
    apart = wide * np.clip(1 - at.inside / 0.24, 0.3, 1)
    open_ = at.pad < 0.6
    # A roll of leather binds the upper edge, with lace wound around it.
    roll = np.hypot(at.inside - 0.004, at.up)
    bound = np.where(at.pad < 0.97, roll - 0.0072, 1)
    around = np.arctan2(at.up, at.inside - 0.004)
    wound = np.where(at.pad < 0.8, np.hypot(np.maximum(roll - 0.0074, 0), near(at.run + 0.0016 * around, 0.0120)) - 0.0030, 1)
    face = np.maximum(np.abs(at.up) - at.half, 0)
    laces, gaps, sewn = wound, np.full(at.up.shape, -1.0), np.zeros(at.up.shape)
    # Straight lines from one end of the web to the other, and from its rim down to the pocket.
    ends = np.array([[np.sin(t), np.cos(t)] for t in m.web]) * np.interp(m.web, *outline(m)[:2])[:, None]
    chord = (ends[1] - ends[0]) / np.linalg.norm(ends[1] - ends[0])
    beside = (p[..., :2] - m.middle - ends.mean(0)) @ chord
    below = (p[..., :2] - m.middle - ends.mean(0)) @ np.array([chord[1], -chord[0]])
    edge = (np.abs(across - 0.5) - 0.5) * apart
    for strap in m.straps:
        slot = np.maximum.reduce([np.abs(beside - strap) - 0.0086, 0.013 - at.inside, below - m.deep, edge + 0.004])
        gaps = np.maximum(gaps, -slot)
        # Each strap is sewn along both of its edges.
        sewn = np.maximum(sewn, bump(np.abs(beside - strap) - 0.0112, 0.0009) * ramp(-edge, 0.004, 0.008))
    if not m.straps:
        # One stiff piece, sewn across, that hangs in its laces between the thumb and the fingers.
        gaps = -np.maximum.reduce([np.abs(edge + 0.0085) - 0.0030, 0.013 - at.inside, below - m.deep])
        sewn = np.max([bump(below - row, 0.0013) for row in (0.026, 0.040, 0.054)], 0) * (edge < -0.012)
    # Both ends go through the thumb and the finger side.
    for row in np.arange(0.016, 0.080, 0.0155):
        for end in m.web:
            beside = (at.turn - end) * apart / (m.web[1] - m.web[0])
            tie = np.hypot(at.inside - row - 0.25 * beside, face) - 0.0028
            laces = np.minimum(laces, np.maximum(tie, np.abs(beside + 0.004 * np.sign(end - sum(m.web) / 2)) - 0.0110))
    return bound, gaps, laces, 0.0018 * sewn * open_, open_


def details(m, p, plain=False):
    """Distance to the leather, and what lies at each point. `plain` leaves the rawhide off."""
    at = place(m, p)
    d, slot = body(m, p, at)
    sewing, tone = seams(m, p, at)
    grooves = worn_in(m, p, at) + sewing
    bound, gaps, laces, sewn, web = webbing(m, p, at)
    grooves = grooves + sewn
    leather = d
    d = np.minimum(np.maximum(d + grooves, gaps), bound)
    if plain:
        return d
    padded = at.pad > 0.9
    # Rawhide is wound around the whole rim, leaning the way it was pulled.
    face = np.hypot(np.maximum(at.half - at.inside, 0), at.up) - at.half
    turns_ = np.hypot(np.maximum(face, -0.0004), near(at.run + 0.50 * at.up, m.laces)) - 0.0025
    reach = 0.40 * at.half + 0.007
    whip = np.where(padded & (np.abs(at.turn) < 3.0), np.maximum(turns_, at.inside - reach), 1)
    # And it runs in and out along the cushion: at its inner edge in front, farther out on the back.
    row = np.where(at.up > 0, at.wide * 0.80, m.dashes[1])
    dash = np.maximum(np.hypot(at.inside - row, np.maximum(leather, -0.0004)) - 0.0022, np.abs(near(at.run, m.dashes[0])) - 0.0070)
    sewn = padded & (np.abs(at.turn) < 2.45) & (at.up < 0 if m.straps else True)
    dash = np.where(sewn, dash, 1)
    lace = np.where(ellipsoid(p, *WRIST) < 0.005, 1, np.minimum.reduce([whip, dash, laces]))
    ends = np.abs(near(at.run + 0.50 * at.up, m.laces))
    holes = padded * bump(at.inside - reach, 0.0026) * bump(ends, 0.0026)
    # Balls have darkened the middle of the pocket and the way up into the web.
    off = np.hypot(p[..., 0] - m.middle[0] + 0.008, p[..., 1] - m.middle[1] - 0.022)
    hollow = ramp(at.up, -0.002, 0.004) * ramp(at.inside, at.wide * 0.9, at.wide * 1.5)
    trim = (lace < d) | (web & (at.inside > 0.010) & (at.inside < 0.092) & bool(m.straps)) | (web & (bound < face))
    tone = np.maximum(tone * (at.pad > 0.6), trim)
    return np.minimum(d, lace), tone, grooves + 0.003 * holes - 0.0018 * bump(slot - 0.0030, 0.0016), slot, bump(off, 0.055) * hollow, hollow


def skin(function):
    axes = [np.arange(a, b, STEP) for a, b in zip(LOW, HIGH)]
    sheet = np.stack(np.meshgrid([0.0], *axes[1:], indexing="ij"), -1)[0]
    field = np.stack([function(sheet + [x, 0, 0]).astype(np.float32) for x in axes[0]])
    v, f, _, _ = marching_cubes(field, 0, spacing=(STEP,) * 3)
    v = v + LOW
    out = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    return v, f[:, ::-1] if ((v[f[:, 0]] - v.mean(0)) * out).sum() < 0 else f


def surface(m, points, facing):
    """(shade, trim, roughness) at each point, by how the light falls and how the leather was used."""
    _, tone, grooves, slot, worn, inside = details(m, points)
    laced = tone > 0.95
    # Leather nearby keeps the light out.
    sky = np.mean([np.clip(details(m, points + facing * r)[0] / r, 0, 1) for r in (0.004, 0.010, 0.022, 0.040)], 0)
    shade = (0.34 + 0.60 * sky**0.8) * (1 - 0.50 * np.clip(grooves / 0.004, 0, 1))
    shade *= 1 + 0.12 * lumps(points, 55, 21) + 0.07 * lumps(points, 210, 22) + 0.06 * lumps(points, 1100, 23)
    # Scuffs: where the leather is worn dry, it is lighter.
    shade *= 1 + 0.35 * np.clip(lumps(points, 90, 24) * lumps(points, 330, 25) * 4 - 0.35, 0, 1) * (1 - worn)
    shade *= 1 - ~laced * (0.42 * worn + 0.14 * inside)
    hollow = np.minimum(ellipsoid(points, *WRIST), slot)
    shade *= 1 - 0.65 * ramp(-hollow, -0.0020, 0.0010)
    # Handled leather shines a little.
    rough = 0.64 - 0.14 * worn - 0.05 * inside + 0.10 * laced
    return np.stack([np.clip(shade, 0.12, 1), tone, rough], 1)


def stalls(m):
    """Middles of the leather over each finger, while the mitt lies flat."""
    k = max(y for _, y in m.rim) / 0.225
    return {
        "thumb": [(-0.045, 0.0, 0.010), (-0.080, 0.050, 0.012), (-0.102, 0.100, 0.020), (-0.105, 0.155 * k, 0.020)],
        "index": [(-0.035, 0.060, 0.0), (-0.040, 0.130 * k, 0.010), (-0.052, 0.200 * k, 0.020)],
        "middle": [(-0.010, 0.060, 0.0), (-0.008, 0.130 * k, 0.010), (-0.008, 0.210 * k, 0.020)],
        "ring": [(0.016, 0.060, 0.0), (0.024, 0.130 * k, 0.010), (0.034, 0.200 * k, 0.020)],
        "pinky": [(0.050, 0.010, 0.010), (0.066, 0.080, 0.015), (0.072, 0.130 * k, 0.020), (0.058, 0.170 * k, 0.020)],
    }


def folded(m, hand, v, f):
    """The surface as it lies on the hand, and how it hangs there."""
    w = hang(v, stalls(m), 3, 0.028)
    return fold(v, w, joints(hand), m.set), f, w


def sculpt(m, hand):
    """The mitt with every lace, as a scan would show it."""
    flat, f = skin(lambda p: details(m, p)[0])
    look = surface(m, flat, normals(flat, f))
    v, f, _ = folded(m, hand, flat, f)
    points, n = np.concatenate([v, v[f].mean(1)]), normals(v, f)
    return Scan(v, f, points, np.concatenate([n, n[f].mean(1)]), np.concatenate([look, look[f].mean(1)]))


def tails(m, hand):
    """Loose ends of rawhide, knotted at both ends of the web and at the heel: points, faces and shares."""
    at, rim, _ = outline(m)
    pieces, w, faces = [], [], []
    for turn, way, long, inside, up in (
        (m.web[0] - 0.10, (-0.75, 0.55, -0.35), 0.034, 0.010, -0.004), (m.web[0] - 0.16, (-0.60, 0.10, -0.80), 0.026, 0.012, -0.004),
        (m.web[1] + 0.08, (0.05, 0.75, -0.65), 0.036, 0.010, -0.004), (m.web[1] + 0.15, (0.55, 0.60, -0.55), 0.028, 0.012, -0.004),
        (m.hinge + 0.04, (-0.45, -0.80, -0.30), 0.030, 0.008, 0.002), (2.35, (0.80, -0.40, -0.45), 0.028, 0.008, 0.0),
    ):  # fmt: skip
        away = np.interp(turn, at, rim) - inside
        flat = np.array([m.middle[0] + np.sin(turn) * away, m.middle[1] + np.cos(turn) * away, 0.0])
        flat[2] = up + 0.002 + m.bowl * (away / (away + inside)) ** 2.2
        way = np.array(way) / np.linalg.norm(way)
        side = np.cross(way, [0.3, 0.2, 1.0])
        side /= np.linalg.norm(side)
        over = np.cross(side, way)
        middle = [flat + way * long * t + over * 0.008 * np.sin(2.6 * t) + np.array([0, -0.006 * t * t, 0]) for t in (0, 0.35, 0.7, 1)]
        ring = [(0.0030, 0), (0, 0.0016), (-0.0030, 0), (0, -0.0016)]
        start = sum(map(len, pieces))
        pieces.append(np.array([c + side * a + over * b for c in middle for a, b in ring]))
        for k in range(3):
            for i in range(4):
                a, b = start + 4 * k + i, start + 4 * k + (i + 1) % 4
                faces += [(a, b, b + 4), (a, b + 4, a + 4)]
        end = start + 12
        faces += [(end, end + 1, end + 2), (end, end + 2, end + 3)]
        w.append(np.repeat(hang(flat[None], stalls(m), 3, 0.028), 16, 0))
    v, w = np.concatenate(pieces), np.concatenate(w)
    return fold(v, w, joints(hand), m.set), np.array(faces), w


def mitt(name, m, hand, names, shapes):
    scan = sculpt(m, hand)
    # Laces are too thin for a light model and would tear it; they stay in the texture.
    v, f, w = folded(m, hand, *skin(lambda p: details(m, p, plain=True)))
    n = normals(v, f)
    bare = Scan(v, f, np.concatenate([v, v[f].mean(1)]), np.concatenate([n, n[f].mean(1)]), np.zeros((len(v) + len(f), 3)))
    for each in (scan, bare):
        each.move(hand.axes.T, hand.origin)
    v, f, n, patches = reduced(bare, 3200)
    part = Part(name, v, f, on_bones(w[KDTree(bare.v).query(v, 4)[1]].mean(1), names), np.zeros((len(v), shapes, 3)), "glove", n=n, density=1.3)
    part.patches, part.scan = patches, scan
    v, f, w = tails(m, hand)
    ends = Part("ends", v @ hand.axes + hand.origin, f, on_bones(w, names), np.zeros((len(v), shapes, 3)), "lace")
    ends.patches = [("flat", np.ones(len(f), bool))]
    part, part.scan = join(name, part, ends), scan
    return part


def mitts(hand, names, shapes):
    return [mitt(name, m, hand, names, shapes) for name, m in (("mitt", CATCHER), ("first", FIRST))]
