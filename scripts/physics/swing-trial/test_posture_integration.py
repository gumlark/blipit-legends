"""Cross-check fitted posture residuals against independent MuJoCo body frames."""

import unittest

import mujoco
import numpy as np
import swing as S
from body import Hitter
from learn import Lesson
from torso_probe import angles


class PostureIntegration(unittest.TestCase):
    def test_posture_only_adds_residuals_on_the_original_clock(self):
        hitter = Hitter(fingers=False, step=0.001)
        times = np.array([S.START, S.END])
        roots = np.array([[0, 1, 0, 1, 0, 0, 0]] * 2, dtype=float)
        s = S.Swing(hitter, (times, roots, np.zeros((2, len(hitter.muscles)))))
        target = np.array([0.3, 0.8, 0.7])
        bat = np.array([0, 0, 1], dtype=float)
        original = Lesson(s, target, bat)
        limits = {
            "waistDeg": 30,
            "neckDeg": 25,
            "twistDeg": 35,
            "chestDeg": 45,
            "weight": 2,
        }
        trial = Lesson(s, target, bat, posture=limits)
        self.assertEqual(original.hit, trial.hit)
        plan = np.zeros(S.BUMPS * len(s.learn))
        d = mujoco.MjData(s.m)
        # Include an inclined pelvis, side bend, neck turn and rotation about the long axis.
        d.qpos[3:7] = [np.cos(0.2), np.sin(0.2), 0, 0]
        for name, angle in [
            ("waist_turn", -38),
            ("waist_bend", 40),
            ("waist_side", 24),
            ("neck_turn", 50),
            ("neck_bend", -23),
            ("neck_side", 18),
        ]:
            d.qpos[s.q[s.names.index(name)]] = np.radians(angle)
        s.place_bat(d)
        mujoco.mj_forward(s.m, d)
        measured = angles(
            *(d.body(k).xmat.reshape(3, 3) for k in ("pelvis", "chest", "head"))
        )
        rows = np.zeros((len(s.ticks), 7 + len(s.names) + 35))
        rows[:, 3] = 1
        i = trial.hit + 1
        rows[i, :7] = d.qpos[:7]
        rows[i, 7 : 7 + len(s.names)] = d.qpos[s.q]
        expected = [
            measured["waistTilt"],
            measured["neckTilt"],
            abs(measured["waistTwist"]),
            measured["chestWorldTilt"],
        ]
        np.testing.assert_allclose(
            np.degrees(trial.posture.angles(rows)[i]), expected, atol=1e-9
        )
        base = original.misses(rows, plan)
        scored = trial.misses(rows, plan)
        np.testing.assert_array_equal(scored[: len(base)], base)
        costs = scored[len(base) :].reshape(len(rows), 4)
        np.testing.assert_allclose(
            costs[i],
            2 * np.radians(np.maximum(np.array(expected) - [30, 25, 35, 45], 0)),
            atol=1e-9,
        )
        self.assertGreater(costs[i].sum(), 0)
        np.testing.assert_array_equal(np.delete(costs, i, axis=0), 0)
