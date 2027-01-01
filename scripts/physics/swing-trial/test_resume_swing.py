"""A same-pitch continuation keeps all the fitted inputs and refreshes the scores."""

import copy
import unittest
from unittest.mock import patch

import numpy as np
from resume_swing import resume


class ResumeTest(unittest.TestCase):
    @patch("resume_swing.learn", autospec=True)
    def test_retains_the_full_setup_and_replaces_only_the_objective(self, learn):
        inputs = {
            "pitch": "low",
            "cm": 186,
            "kg": 95,
            "strong": 1.12,
            "bulk": -0.2,
            "softness": 0.1,
            "shift": [0.1, -0.2, 0.04],
            "posed": {"bat": [0, 0, 1]},
            "setup": {"hips": [0.12, -0.017, 0.14], "advance": 0.00784},
            "squeeze": 550,
            "release": 0.02,
            "mph": 72,
            "weights": {"hips": 2},
        }
        source = {
            **inputs,
            "plan": [1.5],
            "posture": {"weight": 1},
            "off": 10,
            "out": "prior.json",
            "cost": 90,
            "report": {},
            "rounds": 14,
            "cores": 4,
        }
        prior = copy.deepcopy(source)
        lesson = learn.lesson_for.return_value
        learn.teach.return_value = (np.array([1.4]), 5.0, "new motion")
        learn.report.return_value = {"mph": 60}
        targets = {"weight": 2}
        result = resume(source, targets, rounds=2, cores=1)
        expected = {**inputs, "posture": targets, "rounds": 2, "cores": 1}
        learn.lesson_for.assert_called_once_with(expected, 550)
        plan = learn.teach.call_args.args[1]
        np.testing.assert_array_equal(plan, [1.5])
        learn.teach.assert_called_once_with(lesson, plan, rounds=2, cores=1)
        learn.report.assert_called_once_with(lesson, "new motion")
        self.assertEqual(
            result, {**expected, "plan": [1.4], "cost": 5.0, "report": {"mph": 60}}
        )
        self.assertEqual(source, prior)

    @patch("resume_swing.learn", autospec=True)
    def test_zero_rounds_by_default_even_when_the_original_ran_longer(self, learn):
        learn.teach.return_value = (np.array([1.0]), 1.0, None)
        result = resume({"plan": [1.0], "rounds": 25, "cores": 4}, {"weight": 1})
        self.assertEqual(learn.lesson_for.call_args.args[1], 0)
        self.assertEqual(learn.teach.call_args.kwargs, {"rounds": 0, "cores": 1})
        self.assertEqual(result["plan"], [1.0])

    @patch("resume_swing.learn", autospec=True)
    def test_guard_records_when_no_plan_changed(self, learn):
        learn.teach.return_value = (np.array([1.0]), 1.0, None)
        result = resume({"plan": [1.0]}, {"weight": 2}, rounds=2, preserve_hit=True)
        self.assertTrue(result["preserveHit"])
        self.assertFalse(result["planChanged"])
        self.assertIs(
            learn.teach.call_args.kwargs["accept"].args[0],
            learn.lesson_for.return_value,
        )

    def test_rejects_invalid_job_sizes_before_building_the_hitter(self):
        for args in ({"rounds": -1}, {"cores": 0}):
            with self.assertRaises(ValueError):
                resume({}, {}, **args)
