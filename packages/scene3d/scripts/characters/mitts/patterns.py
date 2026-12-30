"""Original left-hand patterns. Drafting dimensions are millimeters, exported in meters.

Looking into the pocket, +x points to the little finger, +y along the hand.
Station zero is the end of the thumb. Stations 0..8 span the web, 26..34 the wrist.
"""

import math
from dataclasses import dataclass

import numpy as np
from scipy.interpolate import CubicSpline

from poses import leather

BALL = leather.POCKET * 1000
RADIUS = 36.8
N = 44


@dataclass(frozen=True)
class Pattern:
    role: str
    style: str
    long: bool
    hide: str
    cord: str

    @property
    def catcher(self):
        return self.role == "mitt"

    @property
    def field(self):
        return self.role == "glove"


STYLES = (
    Pattern("mitt", "bullpen", False, "9b4926", "e4ab6a"),
    Pattern("mitt", "receiver", True, "4f2d22", "c88c4d"),
    Pattern("first", "ladder", False, "b36531", "52301f"),
    Pattern("first", "crossbar", True, "663628", "e8ac67"),
    Pattern("glove", "infield", False, "ab5831", "472617"),
    Pattern("glove", "deep-field", True, "412823", "d28b50"),
)


def outline(p):
    """The thumb rolls inward. The heel narrows to an off-center wrist."""
    if p.catcher:
        pts = [
            (-130, 172),
            (-110, 180),
            (-87, 196),
            (-66, 211),
            (-47, 230),
            (-13, 235),
            (26, 230),
            (61, 209),
            (88, 177),
            (101, 135),
            (102, 89),
            (96, 46),
            (77, 11),
            (55, -14),
            (30, -24),
            (3, -20),
            (-29, -21),
            (-66, -17),
            (-98, 4),
            (-124, 39),
            (-140, 81),
            (-143, 136),
        ]
    else:
        pts = [
            (-143, 189),
            (-120, 192),
            (-92, 208),
            (-65, 228),
            (-46, 255),
            (-18, 264),
            (17, 262),
            (48, 247),
            (71, 222),
            (86, 187),
            (91, 139),
            (88, 85),
            (77, 31),
            (59, -5),
            (31, -16),
            (3, -15),
            (-29, -14),
            (-60, -9),
            (-85, 16),
            (-108, 58),
            (-131, 106),
            (-149, 150),
        ]
    xy = np.array(pts, float)
    if p.role == "first":
        xy[:, 1] += np.maximum(0, xy[:, 1] - 120) * 0.14
    if p.long:
        xy[:, 1] += np.maximum(0, xy[:, 1] - 110) * 0.084
        xy[:, 0] *= 0.957
    if p.field:
        xy[4:11, 0] += [0, 3, 6, 8, 12, 8, 2]
        xy[4:11, 1] += [-14, -7, -1, 5, 10, 18, 13]
    curve = CubicSpline(np.arange(0, N + 1, 2), np.vstack([xy, xy[0]]), bc_type="periodic")
    edge = curve(np.arange(N))
    if p.field:
        for j in (11, 14, 17):
            edge[j] = 0.73 * edge[j] + 0.27 * edge[j + 1]
            edge[j + 1] = 0.73 * edge[j + 1] + 0.27 * edge[j]
            edge[j : j + 2] += 0.062 * (BALL[:2] - edge[j : j + 2])
    return edge


def curve(p, i, r, xy):
    """Front skin, back skin. A dished palm blends into a rolled, flared pad."""
    x, y = xy
    d = math.dist(xy, BALL[:2])
    # The ball sits on a thin palm. The heel and thumb have their own break lines.
    bowl = 4.2 + 0.003 * min(d, 60) ** 2 + 0.022 * np.clip(d - 60, 0, 92)
    heel = max(0.0, min(1.0, (62 - y) / 68))
    web = 0 < i < 8
    scallop = max(0.0, min(1.0, (r - 0.44) / 0.45))
    flare = (y - 90) * (0.18 if p.catcher else 0.21) + (12 if x > 0 else 10)
    if web:
        flare -= (10 if p.catcher else 14) * math.sin(math.pi * i / 8)
    hinge = (12 if p.long else 17) * math.exp(-(((i - 28) / 0.8) ** 2))
    hinge += (16 if p.long else 9) * math.exp(-(((i - 32) / 0.8) ** 2))
    pad = 1 if not web else 0
    rise = 24 if p.catcher else 10
    crown = math.exp(-(((r - (0.788 if p.catcher else 0.87)) / (0.145 if p.catcher else 0.105)) ** 2))
    front = bowl + scallop * (flare - hinge) + rise * crown * pad + 12 * heel
    if 25 <= i <= 35 and d > 50:
        front = max(32.0, front)
    if r > 0.94:
        front -= 1.5 * pad * ((r - 0.94) / 0.06) ** 2
    # Clearance over the knuckles and a rolled, scooped tip.
    back = -32 + 9 * r + min(1.0, max(0.0, (y - 90) / 125)) * 17
    back -= 7 * heel
    back += 2.0 * math.cos(0.143 * x + 0.025 * y) * min(1.0, r * 3)
    thickness = 9 if web else (20 if p.catcher else 12)
    seam = 0.5 if 0 < i < 7 else (0.77 if i in (36, 37, 38, 39) else 0.69)
    turn = np.clip((r - seam) / (0.24 if web else 0.31), 0, 1)
    if 24 <= i <= 36:
        turn = 0
    elif i in (23, 37):
        turn *= 0.5
    back += turn * turn * (3 - 2 * turn) * (min(front - thickness, 27 + flare) - back)
    if not web and not 24 <= i <= 36:
        # Bevel the seam so the front and back panels turn under the piping.
        roll = np.clip((r - 0.927) / 0.073, 0, 1) ** 1.7
        mid = 0.50 * (front + back)
        front += 0.14 * roll * (mid + 4.8 - front)
        back += 0.14 * roll * (mid - 4.8 - back)
    if 24 <= i <= 36:
        # The sides of the hand opening turn down sharply at the wrist.
        edge = max(0, abs(i - 30) - 3)
        taper = min(1.0, edge / 2) * np.clip((r - 0.68) / 0.32, 0, 1) ** 2
        front -= taper * 18
        back += taper * 18
    return float(front), float(back)
