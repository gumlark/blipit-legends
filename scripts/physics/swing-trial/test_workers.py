"""Regression checks for worker setup and the swing control clock."""

import pickle
import unittest
from unittest.mock import create_autospec, patch

import learn
import numpy as np
import swing


class WorkerTest(unittest.TestCase):
    def test_grip_schedule_can_be_sent_to_a_fresh_worker(self):
        schedule = pickle.loads(pickle.dumps(swing.holding(550, 0.02)))
        self.assertEqual(schedule(0), {"_l": 550, "_r": 550})
        self.assertAlmostEqual(schedule(0.035)["_r"], 275)
        self.assertEqual(schedule(0.06), {"_l": 550, "_r": -15})

    def test_new_process_receives_the_parent_lesson(self):
        with patch.object(learn, "L", None):
            marker = object()
            learn.start_worker(marker)
            self.assertIs(learn.L, marker)

    def test_a_cheaper_rejected_step_cannot_mask_a_valid_step(self):
        def accept(start: int, candidate: int) -> bool:
            return candidate <= start

        choices = [(1.0, 9, None), (3.0, 1, None), (2.0, 2, None)]
        self.assertEqual(learn.best_step(choices, 4.0, 2), 0)
        self.assertEqual(learn.best_step(choices, 4.0, 2, accept), 2)
        self.assertIsNone(learn.best_step(choices, 2.0, 2, accept))
        self.assertIsNone(learn.best_step(choices, 4.0, 0, accept))

    @patch("learn.Pool", autospec=True)
    @patch("learn.report", autospec=True)
    @patch("learn.attempt", autospec=True)
    def test_zero_rounds_returns_original_measurement_without_spawning(
        self, attempt, report, pool
    ):
        trial = create_autospec(learn.Lesson, instance=True)
        trial.s = create_autospec(swing.Swing, instance=True)
        trial.s.learn = ["hip"]
        plan = np.zeros(swing.BUMPS)
        attempt.return_value = (7.0, "motion", None)
        with patch.object(learn, "L", None):
            measured, cost, seen = learn.teach(
                trial, plan, rounds=0, say=lambda *_: None
            )
        np.testing.assert_array_equal(measured, plan)
        self.assertEqual((cost, seen), (7.0, "motion"))
        attempt.assert_called_once()
        report.assert_called_once_with(trial, "motion")
        pool.assert_not_called()
