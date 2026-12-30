"""Regression probes on the shipped mesh after decoding and skinning.

Run python -m unittest test_mitts from here. Needs the character dependencies,
trimesh, networkx and scipy. The studio renderer is optional.
"""

import unittest

import numpy as np
import trimesh

from budget import EQUIPMENT, sizes
from contacts import clearance, intersections
from patterns import BALL, RADIUS, STYLES
from poses import LOOSE, SLOTS, broken_in, mounts, pose, unpack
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
                self.assertLessEqual(len(f), 3200)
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
                for grip in [0, 0.225, LOOSE, 0.725, 0.95, 1]:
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
