"""Unit checks for the offline probe. No MuJoCo model, lesson or saved fit."""

import math
import unittest

import numpy as np
from torso_probe import angles, miss

IDENTITY = np.eye(3)
C = math.sqrt(3) / 2
# Right-handed positive 30 degree turns of the hitter's local axes.
X = np.array([[1, 0, 0], [0, C, -0.5], [0, 0.5, C]])
Y = np.array([[C, 0, 0.5], [0, 1, 0], [-0.5, 0, C]])
Z = np.array([[C, -0.5, 0], [0.5, C, 0], [0, 0, 1]])


class TorsoTest(unittest.TestCase):
    def test_twist_alone_does_not_bend_the_body(self):
        row = angles(IDENTITY, Y, Y)
        self.assertAlmostEqual(row["waistTurn"], 30)
        self.assertAlmostEqual(row["waistTwist"], 30)
        self.assertAlmostEqual(row["waistTilt"], 0)
        self.assertAlmostEqual(row["neckTwist"], 0)

    def test_bend_and_side_keep_the_signs_of_the_two_distinct_hinges(self):
        row = angles(IDENTITY, X.T, X.T @ Z)
        self.assertAlmostEqual(row["waistBend"], -30)
        self.assertAlmostEqual(row["neckSide"], 30)
        self.assertAlmostEqual(row["neckBend"], 0)
        self.assertAlmostEqual(row["neckTilt"], 30)
        self.assertAlmostEqual(row["headWorldTilt"], math.degrees(math.acos(0.75)))

    def test_combined_tilt_and_axial_twist_remove_the_moving_parent(self):
        pelvis = Z.T @ X
        chest = pelvis @ Y @ X @ Z
        row = angles(pelvis, chest, chest @ Y.T)
        for axis in ("Turn", "Bend", "Side"):
            self.assertAlmostEqual(row["waist" + axis], 30)
        self.assertAlmostEqual(row["waistTilt"], math.degrees(math.acos(0.75)))
        self.assertAlmostEqual(
            row["waistTwist"], 30 - math.degrees(math.atan(0.25 / (2 * C)))
        )
        self.assertAlmostEqual(row["neckTwist"], -30)
        self.assertAlmostEqual(row["neckTilt"], 0)

    def test_world_tilt_can_go_past_horizontal(self):
        pelvis = X @ X
        chest = pelvis @ X @ X
        row = angles(pelvis, chest, chest)
        self.assertAlmostEqual(row["pelvisWorldTilt"], 60)
        self.assertAlmostEqual(row["chestWorldTilt"], 120)
        self.assertAlmostEqual(row["waistTilt"], 60)

    def test_the_three_signed_errors_do_not_cancel(self):
        result = miss(np.array([0.3, 0.7, 0.98]), np.array([0.33, 0.7, 0.94]))
        np.testing.assert_allclose(result["missMm"], [-30, 0, 40])
        self.assertAlmostEqual(result["distanceMm"], 50)


if __name__ == "__main__":
    unittest.main()
