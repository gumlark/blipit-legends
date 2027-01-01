"""Check the posture objective independently of MuJoCo, a saved pitch or a fit."""

import unittest

import numpy as np
from posture import Posture

NAMES = ["waist_turn", "waist_bend", "waist_side", "neck_bend", "neck_side"]
# Deliberately simple thresholds for the synthetic rotations below.
TARGETS = {"waistDeg": 35, "neckDeg": 35, "twistDeg": 45, "chestDeg": 60, "weight": 2}


class PostureTest(unittest.TestCase):
    def setUp(self):
        self.limit = Posture(NAMES, **TARGETS)
        self.rows = np.zeros((3, 7 + len(NAMES)))
        self.rows[:, 3] = 1

    def test_combined_fold_between_samples_and_after_contact_counts(self):
        self.rows[1, 8:10] = np.radians([30, -30])
        self.rows[2, 10:] = np.radians([-30, 30])
        original = self.rows.copy()
        cost = self.limit.residuals(self.rows).reshape(3, 4)
        expected = np.zeros_like(cost)
        expected[1, 0] = expected[2, 1] = 2 * (np.arccos(0.75) - np.radians(35))
        np.testing.assert_allclose(cost, expected, atol=1e-12)
        np.testing.assert_array_equal(self.rows, original)

    def test_pelvis_hinge_and_spinal_fold_are_different(self):
        # The whole body leans 70 degrees. The waist and neck stay straight.
        c, s = np.cos(np.radians(35)), np.sin(np.radians(35))
        self.rows[1, 3:7] = [c, s, 0, 0]
        self.rows[2, 3:7] = [-c, -s, 0, 0]
        expected = [0, 0, 0, np.radians(20)]
        for row in self.limit.residuals(self.rows).reshape(3, 4)[1:]:
            np.testing.assert_allclose(row, expected, atol=1e-12)

    def test_signed_turn_alone_has_no_tilt(self):
        self.rows[1:, 7] = np.radians([55, -55])
        for row in self.limit.residuals(self.rows).reshape(3, 4)[1:]:
            np.testing.assert_allclose(row, [0, 0, np.radians(20), 0], atol=1e-12)

    def test_bad_trial_parameters_fail_before_fitting(self):
        for k, value in [("weight", 0), ("neckDeg", np.nan), ("chestDeg", 180)]:
            with self.subTest(k=k), self.assertRaises(ValueError):
                Posture(NAMES, **{**TARGETS, k: value})
