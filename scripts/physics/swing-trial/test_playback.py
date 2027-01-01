"""Checks for the offline swing tools. Run with python -m unittest discover -s scripts/physics/swing-trial."""

import unittest
from unittest.mock import call, patch

import numpy as np
import swing as S
from checked import held_up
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

    def test_saved_body_build_is_used_when_replaying_a_grip(self):
        play({**self.options, "bulk": -0.65, "softness": 0.3}, 550)
        self.hitter.assert_called_once_with(
            186, 95, 1, fingers=True, step=0.0005, bulk=-0.65, softness=0.3
        )
        self.load.assert_called_once_with("middle", self.hitter.return_value)

    def test_setup_is_applied_after_the_grip_and_lean(self):
        posed = {"move": [0, -0.02, 0.12]}
        setup = {"hips": [0.12, -0.02, 0.14], "advance": 0.008}
        play({**self.options, "setup": setup, "posed": posed}, 550)
        self.assertEqual(
            [c[0] for c in self.swing.method_calls], ["grasp", "lean", "set_up", "run"]
        )
        self.swing.set_up.assert_called_once_with(**setup)

    @patch("checked.S.prepare", autospec=True)
    def test_checked_swing_starts_with_the_trained_body_and_grip(self, prepare):
        prepare.return_value = {}, self.swing
        self.swing.ticks = np.array([-0.02, 0.0, 0.02])
        self.swing.names = []
        self.swing.shape.return_value = np.zeros((3, 0)), np.zeros((3, 0))
        self.swing.run.return_value = None, np.zeros((3, 16))
        options = {
            **self.options,
            "posed": {"joints": [0.1]},
            "squeeze": 550,
            "release": 0.04,
        }
        held_up(options, -0.01)
        prepare.assert_called_once_with(options, squeeze=550, release=0.04)
        prepare.reset_mock()
        held_up(options, -0.01, squeeze=0)
        prepare.assert_called_once_with(options, squeeze=0, release=0.04)

    def test_original_plans_without_a_pose_still_work(self):
        play(self.options)
        self.hitter.assert_called_once_with(186, 95, 1, fingers=False, step=0.001)
        self.swing.lean.assert_not_called()
        self.swing.grasp.assert_not_called()
        self.swing.let_go.assert_not_called()
        self.swing.run.assert_called_once()


if __name__ == "__main__":
    unittest.main()
