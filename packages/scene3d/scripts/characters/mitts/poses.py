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
    act = ease((y + 91) / 143) * amount
    # Shear along the thickness of the hide before rolling the outer pads.
    rise = np.logaddexp(0.0, (abs(across) - 46) / 8) * 8
    x = x - act * (0.0047 * across * (z + 11) + 0.65 * np.sign(across) * rise)
    z = z + act * (0.41 * rise + 0.0025 * rise**2 + 0.043 * across)
    # Draw the tops of the pads across the web while clearing the fingertips.
    tip = np.maximum(0.0, y - 30) / 165 * amount
    x = x - tip * (0.57 * x + 16)
    z = z + tip * (41 + 0.075 * x)
    y = y - 0.21 * act * np.maximum(y - 60, 0)
    return (np.column_stack([x, y, z]) + BALL) / 1000
