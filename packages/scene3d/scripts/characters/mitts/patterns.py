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


STYLES = (
    Pattern("mitt", "bullpen", False, "9b4926", "e4ab6a"),
    Pattern("first", "crossbar", True, "663628", "e8ac67"),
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
            (99, 93),
            (86, 53),
            (68, 15),
            (46, -10),
            (25, -18),
            (3, -20),
            (-26, -20),
            (-51, -15),
            (-78, 4),
            (-113, 39),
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
            (81, 85),
            (69, 35),
            (50, -11),
            (26, -18),
            (3, -21),
            (-26, -20),
            (-50, -15),
            (-76, 16),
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
    curve = CubicSpline(np.arange(0, N + 1, 2), np.vstack([xy, xy[0]]), bc_type="periodic")
    edge = curve(np.arange(N))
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
    hinge = (8 if p.long else 11) * math.exp(-(((i - 29) / 1.6) ** 2))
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
    # The edge leaves the thumb and returns under the little finger in
    # a continuous roll. Taper gradually into the two cuff seams.
    wrist = leather.step(abs(i - 30), 9, 5)
    turn *= 1 - wrist
    back += turn * turn * (3 - 2 * turn) * (min(front - thickness, 27 + flare) - back)
    roll = leather.step(r, 0.91, 1) * (0.08 if web else 0.23)
    mid = 0.5 * (front + back)
    front += roll * (mid + 4.8 - front)
    back += roll * (mid - 4.8 - back)
    if 24 <= i <= 36:
        taper = leather.step(abs(i - 30), 3, 6) * leather.step(r, 0.68, 1)
        front -= taper * (9 if p.catcher else 3)
        back += taper * (6 if p.catcher else 8)
        # Raise the keeper clear of the lining with rolled stitched lips.
        strap = leather.step(r, 0.69, 0.805) * leather.step(r, 1, 0.92)
        back -= 11 * strap * leather.step(abs(i - 30), 5, 3)
    return float(front), float(back)
