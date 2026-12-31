"""Integration checks using the actual trial body and MuJoCo, with no external fit files."""

import unittest

import mujoco
import numpy as np
import swing as S
from body import Hitter


class ClockTest(unittest.TestCase):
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
        restored = mujoco.MjData(model)
        mujoco.mj_setState(model, restored, checkpoint, state)
        mujoco.mj_forward(model, restored)
        _, tail = s.run(plan, d=restored, first=5, last=10, pull=muscle[0])
        np.testing.assert_allclose(tail, rows[5:], atol=1e-9, rtol=0)
