"""Regression checks for worker setup and the swing control clock."""

import pickle
import unittest
from unittest.mock import patch

import learn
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
