"""Optional trial targets for the solved torso. The body and the ball are never repositioned."""

import numpy as np
from scipy.spatial.transform import Rotation


class Posture:
    """Score the combined rotations at each integrated step, including after contact."""

    def __init__(self, names, *, waistDeg, neckDeg, twistDeg, chestDeg, weight):
        limits = np.asarray([waistDeg, neckDeg, twistDeg, chestDeg], dtype=float)
        if not np.all((limits > 0) & (limits < 180)):
            raise ValueError("Each posture target must lie between 0 and 180 degrees")
        if not np.isfinite(weight) or weight <= 0:
            raise ValueError("Posture weight must be positive and finite")
        self.limits = np.radians(limits)
        self.weight = weight
        # The observation starts with the free pelvis translation and wxyz quaternion.
        self.waist = [7 + names.index("waist_" + k) for k in ("turn", "bend", "side")]
        self.neck = [7 + names.index("neck_" + k) for k in ("bend", "side")]

    def angles(self, seen):
        waist = Rotation.from_euler("YXZ", seen[:, self.waist])
        up = waist.apply([0, 1, 0])
        # Tilt between parent and child up axes excludes rotation around the up axis.
        bend, side = seen[:, self.neck].T
        neck_up = np.cos(bend) * np.cos(side)
        # Remove the shortest swing of the up axis. q and -q have identical twist.
        _, y, _, w = waist.as_quat().T
        twist = 2 * np.arctan2(np.abs(y), np.abs(w))
        pelvis = Rotation.from_quat(seen[:, [4, 5, 6, 3]])
        chest_up = pelvis.apply(up)[:, 1]
        return np.column_stack(
            (
                np.arccos(up[:, 1].clip(-1, 1)),
                np.arccos(neck_up.clip(-1, 1)),
                twist,
                np.arccos(chest_up.clip(-1, 1)),
            )
        )

    def residuals(self, seen):
        return (self.weight * np.maximum(self.angles(seen) - self.limits, 0)).ravel()
