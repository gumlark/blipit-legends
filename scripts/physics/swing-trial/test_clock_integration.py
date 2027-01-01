"""Integration checks using the actual trial body and MuJoCo, with no external fit files."""

import unittest

import mujoco
import numpy as np
import swing as S
from body import Hitter
from torso_probe import foot_samples


class ClockTest(unittest.TestCase):
    def test_starting_shift_keeps_both_feet_and_the_bat_in_the_hands(self):
        hitter = Hitter(fingers=False, step=0.001)
        times = np.array([S.START, S.END])
        roots = np.array([[0, 1, 0, 1, 0, 0, 0]] * 2, dtype=float)
        q = np.array(
            [np.radians([35 if n.startswith("knee") else 0 for n, _ in hitter.muscles])]
            * 2
        )
        swing = S.Swing(hitter, (times, roots, q))
        before = swing.start()
        move = np.array([0.01, -0.005, 0.01])
        swing.set_up(move, 0.008)
        after = swing.start()
        for site in [swing.front, swing.back]:
            np.testing.assert_allclose(
                before.site_xpos[site], after.site_xpos[site], atol=0.0001
            )
        for body in [*swing.hands, swing.batb]:
            np.testing.assert_allclose(
                after.xpos[body] - before.xpos[body], move, atol=1e-9
            )
        with self.assertRaisesRegex(ValueError, "foot"):
            swing.set_up([0, 0, 1.5], 0.008)

    def test_reported_barrel_and_a_restart_use_the_integrated_pose(self):
        hitter = Hitter(fingers=False, step=0.001)
        model = hitter.model
        times = np.array([S.START, S.END])
        root = np.array([[0, 1, 0, 1, 0, 0, 0]] * 2, dtype=float)
        s = S.Swing(hitter, (times, root, np.zeros((2, len(hitter.muscles)))))
        plan = np.zeros(S.BUMPS * len(s.learn))
        state = mujoco.mjtState.mjSTATE_INTEGRATION
        checkpoint = np.zeros(mujoco.mj_stateSize(model, state))
        muscle = []

        def save(i, data, pull):
            if i == 5:
                mujoco.mj_getState(model, data, checkpoint, state)
                muscle.append(pull.copy())

        end, rows = s.run(plan, last=10, watch=save)
        mujoco.mj_kinematics(model, end)
        first = 7 + len(s.names)
        np.testing.assert_allclose(
            rows[-1, first : first + 3], end.site_xpos[s.sweet], atol=1e-10
        )
        front, rear, loads = foot_samples(rows, len(s.names))
        np.testing.assert_allclose(front[-1], end.site_xpos[s.front], atol=1e-10)
        np.testing.assert_allclose(rear[-1], end.site_xpos[s.back], atol=1e-10)
        np.testing.assert_allclose(loads[-1], s.stands(end), atol=1e-10)
        restored = mujoco.MjData(model)
        mujoco.mj_setState(model, restored, checkpoint, state)
        mujoco.mj_forward(model, restored)
        _, tail = s.run(plan, d=restored, first=5, last=10, pull=muscle[0])
        np.testing.assert_allclose(tail, rows[5:], atol=1e-9, rtol=0)
