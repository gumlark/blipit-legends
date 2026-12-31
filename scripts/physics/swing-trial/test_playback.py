"""Checks for the offline swing tools. Run with python -m unittest discover -s scripts/physics/swing-trial."""

import unittest
from unittest.mock import call, patch

import numpy as np
import swing as S
from export import play


class PlaybackTest(unittest.TestCase):
    def setUp(self):
        self.options = {
            "pitch": "middle",
            "cm": 186,
            "kg": 95,
            "strong": 1,
            "plan": [0.2],
        }
        self.hitter = self.enterContext(patch.object(S, "Hitter", autospec=True))
        self.load = self.enterContext(patch.object(S, "load", autospec=True))
        self.load.return_value = {}, "path"
        self.make = self.enterContext(patch.object(S, "Swing", autospec=True))
        self.swing = self.make.return_value
        self.swing.run.return_value = None, None

    def test_replays_the_posed_path_before_applying_the_plan(self):
        posed = {"move": [0.0, -0.02, 0.12]}
        play({**self.options, "posed": posed}, 550, 0.02)
        self.hitter.assert_called_once_with(186, 95, 1, fingers=True, step=0.0005)
        self.load.assert_called_once_with("middle", self.hitter.return_value)
        history = self.swing.method_calls
        self.assertEqual([c[0] for c in history], ["let_go", "grasp", "lean", "run"])
        self.assertEqual(history[0], call.let_go(0.02))
        self.assertEqual(history[2], call.lean(posed))
        np.testing.assert_array_equal(history[3].args[0], self.options["plan"])

    def test_original_plans_without_a_pose_still_work(self):
        play(self.options)
        self.hitter.assert_called_once_with(186, 95, 1, fingers=False, step=0.001)
        self.swing.lean.assert_not_called()
        self.swing.grasp.assert_not_called()
        self.swing.let_go.assert_not_called()
        self.swing.run.assert_called_once()


if __name__ == "__main__":
    unittest.main()
