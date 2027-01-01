"""World rotation of the hitter's pelvis. Up is +y, forward is +z."""

import numpy as np
from scipy.spatial.transform import Rotation


def turn_from(reference, asked):
    """World turn applied on the left of the existing orientation in Swing.lean."""
    middle, target = Rotation.from_rotvec([reference, asked])
    return (target * middle.inv()).as_rotvec()


def hip_turn_rate(pelvis, seconds):
    """Speed in radians per second of the heading measured by measure.turned."""
    # MuJoCo stores w, x, y, z. Project the pelvis's forward axis onto the dirt.
    w, x, y, z = pelvis.T
    heading = np.arctan2(2 * (x * z + w * y), w * w - x * x - y * y + z * z)
    return np.abs(np.diff(np.unwrap(heading))) / seconds
