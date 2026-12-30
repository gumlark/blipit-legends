"""Regression probes on the shipped mesh after decoding and skinning.

Run python -m unittest test_mitts from here. Needs the character dependencies,
trimesh, networkx and scipy. The studio renderer is optional.
"""

import unittest

import numpy as np
import trimesh

from budget import EQUIPMENT, sizes
from contacts import clearance, intersections
from finish import paint
from patterns import BALL, RADIUS, STYLES, N
from poses import SLOTS, broken_in, mounts, pose, recorded, unpack
from readback import local, read
from shell import Shell


class PackedLeather(unittest.TestCase):
    def test_triangle_probe(self):
        surface = trimesh.Trimesh([[0, 0, 0], [1, 0, 0], [0, 1, 0]], [[0, 1, 2]], process=False)
        for dz, h, hit in [(-0.1, 0.1, True), (0, 0, True), (0.001, 0.001, False)]:
            other = trimesh.Trimesh([[0.2, 0.2, dz], [0.4, 0.2, h], [0.2, 0.4, h]], [[0, 1, 2]], process=False)
            self.assertEqual(bool(len(intersections(surface, other)[0])), hit)
        self.assertAlmostEqual(clearance(surface, np.array([0.25, 0.25, 0.018])), 0.018)

    def test_game_parts_match_patterns(self):
        path = EQUIPMENT / "equipment-near.glb"
        payload = {n: b for n, _, b in sizes(path)}
        for pattern in STYLES:
            with self.subTest(part=pattern.role):
                a, f, targets, _ = read(path, pattern.role)
                source = Shell(pattern).mesh()
                self.assertEqual(len(f), len(source.faces))
                self.assertLessEqual(len(f), 2000 if pattern.catcher else 3200)
                self.assertLess(payload[pattern.role], 42000)
                self.assertFalse(targets)
                w = a["WEIGHTS_0"]
                self.assertTrue((w.sum(1) == 255).all())
                self.assertEqual(set(a["JOINTS_0"][w > 0]), set(SLOTS))
                points = local(np.unique(a["POSITION"], axis=0))
                expected = broken_in(pattern, source.vertices, mounts(pattern, source.vertices))
                from scipy.spatial import cKDTree

                self.assertEqual(len(points), len(expected))
                self.assertLess(cKDTree(points).query(expected)[0].max(), 0.00006)
                # Wrist port, plus two rows of six openings in the first-base web.
                self.assertEqual(source.euler_number, 0 if pattern.catcher else -24)

    def test_wrist_and_heel(self):
        for pattern in STYLES:
            with self.subTest(part=pattern.role):
                shell = Shell(pattern)
                surface = shell.mesh()
                w = mounts(pattern, surface.vertices)
                v = broken_in(pattern, surface.vertices, w)
                used = np.unique(shell.faces)

                # The keeper should be wider than the slit through which the
                # back of the hand shows, including when the glove is closed.
                back = shell.panels["back"]
                center = np.searchsorted(used, [back[j][30] for j in (3, 6, 11)])
                for grip in (0, 0.45, 1):
                    points = pose(v, w, pattern.role, grip)
                    top, strap, cuff = points[center, 1]
                    self.assertGreater(top - strap, 0.008)
                    self.assertGreater(strap - cuff, 1.6 * (top - strap))
                # Limit the little-finger flare in the last 5 cm of the hand.
                # The old fixed corner reached past 8 cm from the wrist.
                heel = points[(points[:, 1] < 0.05) & (points[:, 1] >= 0)]
                self.assertLess(heel[:, 0].max(), 0.075)

    def test_rim_returns_and_wear(self):
        for pattern in STYLES:
            with self.subTest(part=pattern.role):
                trim = paint(pattern, back=True, size=512)[:, :, 1]
                # The central back can show fine stitches, but should not be
                # dyed with broad patches of the player's contrasting lace.
                self.assertLess((trim[208:304, 208:304] > 0.12).mean(), 0.1)
                # Walk the outside from the index to the little finger.
                t = np.linspace(9, 22, 1040, endpoint=False) * (2 * np.pi / N)
                x, y = np.rint((0.5 + 0.48 * 0.956 * np.array([np.sin(t), np.cos(t)])) * 511).astype(int)
                lace = trim[y, x] > 0.7
                self.assertEqual(np.count_nonzero(lace[1:] & ~lace[:-1]), 13)
                self.assertLess(lace.mean(), 0.25)

    def test_clearance(self):
        for level in ("near", "mid", "far"):
            # The game draws the wrist in place of a bare hand under a mitt.
            hand, tri, _, _ = read(EQUIPMENT / f"people-{level}.glb", "wrist")
            for pattern in STYLES:
                name = pattern.role
                a, f, _, _ = read(EQUIPMENT / f"equipment-{level}.glb", name)
                rest, idx, weld = np.unique(a["POSITION"], axis=0, return_index=True, return_inverse=True)
                w = unpack(a)
                np.testing.assert_array_equal(w, w[idx][weld])
                for grip in np.union1d(np.linspace(0, 1, 21), recorded()["grips"]):
                    with self.subTest(part=name, level=level, grip=grip):
                        v = pose(local(rest), w[idx], name, grip)
                        m = trimesh.Trimesh(v, weld[f], process=False)
                        self.assertTrue(m.is_volume)
                        self.assertEqual(m.body_count, 1)
                        self.assertTrue(np.all(m.area_faces > 1e-11))
                        self.assertEqual(len(intersections(m, m)[0]), 0)
                        wrist = pose(local(hand["POSITION"]), unpack(hand), name, grip)
                        self.assertEqual(len(intersections(m, trimesh.Trimesh(wrist, tri, process=False))[0]), 0)
                        gap = clearance(m, BALL / 1000) * 1000 - RADIUS
                        self.assertGreaterEqual(gap, 0)
                        if grip == 1:
                            self.assertLess(gap, 5)


if __name__ == "__main__":
    unittest.main()
