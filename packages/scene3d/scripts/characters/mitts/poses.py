"""Study poses only, for checking the new patterns before fitting the parent fold."""

import numpy as np

from patterns import BALL


def ease(x):
    t = np.clip(x, 0.0, 1.0)
    return t * t * (3 - 2 * t)


def fold(vertices, amount):
    # The hand stays in its sleeve while the rolls lift and come together.
    # The finger pad curls farther than the thumb. A channel takes up slack in the web.
    x, y, z = (vertices * 1000 - BALL).T
    across = x + 0.18 * y
    act = ease((y + 112) / 106) * amount
    # A linear shear over the roll avoids crushing the thickness of the pad.
    ext = np.maximum(0, abs(across) - 45)
    x = x - act * (0.013 * across * (z + 12) + 0.24 * np.sign(across) * ext)
    z = z + act * (0.008 * ext**2 + 0.05 * across)
    x -= act * (0.17 * x + 8) * ease((z - 13) / 44)
    y = y - 0.16 * act * np.maximum(y - 71, 0)
    return (np.column_stack([x, y, z]) + BALL) / 1000
