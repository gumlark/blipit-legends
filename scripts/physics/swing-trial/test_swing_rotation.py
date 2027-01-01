"""Known turns and inclinations for the swing fitter."""

import unittest

import numpy as np
from swing_rotation import hip_turn_rate, turn_from


class SwingRotation(unittest.TestCase):
    def test_world_delta_unwinds_middle_before_applying_requested_turn(self):
        # A quarter turn about x followed by a delta that lands at a quarter
        # turn about y. The shortest delta is a third turn around (-1,1,1).
        turn = turn_from([np.pi / 2, 0, 0], [0, np.pi / 2, 0])
        expected = 2 * np.pi / 3 * np.array([-1, 1, 1]) / np.sqrt(3)
        np.testing.assert_allclose(turn, expected, atol=1e-12)

    def test_no_change_at_middle(self):
        middle = [0.15, 0.22, -0.32]
        np.testing.assert_allclose(turn_from(middle, middle), np.zeros(3), atol=1e-12)

    def test_bending_forward_does_not_earn_hip_turn(self):
        # Fourteen degrees in 20 ms used to count for all 700 degrees/s.
        a = np.radians(7)
        q = np.array(
            [[1, 0, 0, 0], [np.cos(a), np.sin(a), 0, 0], [np.cos(a), 0, 0, np.sin(a)]]
        )
        np.testing.assert_array_equal(hip_turn_rate(q, 0.02), [0, 0])

    def test_heading_crosses_wrap_and_accepts_both_quaternion_signs(self):
        a = np.radians([178, -179, 178]) / 2
        q = np.zeros((3, 4))
        q[:, 0], q[:, 2] = np.cos(a), np.sin(a)
        q[1] *= -1
        np.testing.assert_allclose(
            np.degrees(hip_turn_rate(q, 0.02)), [150, 150], atol=1e-9
        )
