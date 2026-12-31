"""The muscle clock changes the pull without moving the impact marker or shifting the ball."""

import unittest
from unittest.mock import patch

import numpy as np
import setup_swing
import swing as S


class PullTest(unittest.TestCase):
    @patch("setup_swing.learn", autospec=True)
    def test_adjusting_the_load_leaves_the_target_and_source_plan_alone(self, learn):
        lesson = learn.lesson_for.return_value
        lesson.s.run.return_value = None, "seen"
        lesson.misses.return_value = np.array([3.0, 4.0])
        learn.report.return_value = {"missMm": [0, 1, 0]}
        source = {
            "plan": [1.0, 2.0],
            "shift": [0.0, -0.28, 0.26],
            "off": 100,
            "report": {},
        }
        result = setup_swing.adjusted(source, [0.1, 0, 0.12], 0.008, 550)
        self.assertNotIn("setup", source)
        self.assertNotIn("off", result)
        self.assertEqual(result["shift"], [0.0, -0.28, 0.26])
        self.assertEqual(result["plan"], [1.0, 2.0])
        self.assertEqual(result["cost"], 25.0)
        self.assertEqual(result["report"]["missMm"], [0, 1, 0])
        args = learn.lesson_for.call_args.args
        self.assertEqual(args[0]["setup"], {"hips": [0.1, 0, 0.12], "advance": 0.008})
        self.assertEqual(args[1], 550)
        np.testing.assert_array_equal(lesson.s.run.call_args.args[0], source["plan"])

    def setUp(self):
        self.t = np.arange(S.START, S.END - 1e-9, S.TICK)
        self.aim = np.stack([self.t, 1 + 2 * self.t], axis=1)
        self.v = np.ones_like(self.aim) * [1, 2]

    def test_no_advance_preserves_the_original_plan(self):
        aim, velocity = S.earlier_pull(self.t, self.aim, self.v, 0)
        self.assertIs(aim, self.aim)
        self.assertIs(velocity, self.v)

    def test_advance_eases_in_and_out_and_respects_the_derivative(self):
        aim, v = S.earlier_pull(self.t, self.aim, self.v, 0.008)
        at = np.argmin(abs(self.t))
        np.testing.assert_allclose(aim[at], [0.008, 1.016], atol=1e-12)
        np.testing.assert_allclose(aim[[0, -1]], self.aim[[0, -1]], atol=1e-12)
        np.testing.assert_allclose(v, np.gradient(aim, S.TICK, axis=0), atol=1e-10)
        self.assertGreater(v[:, 0].max(), 1)
        self.assertGreater(v[:, 0].min(), 0)
        self.assertLess(v[:, 0].min(), 1)

    def test_rejects_an_advance_that_would_play_the_finish_backwards(self):
        with self.assertRaisesRegex(ValueError, "forward"):
            S.earlier_pull(self.t, self.aim, self.v, 0.2)
