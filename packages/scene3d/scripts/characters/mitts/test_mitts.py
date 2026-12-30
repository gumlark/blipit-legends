"""Offline regressions for the independent studies, not the in-game fold operator."""

import io
import unittest

import numpy as np
import trimesh
from PIL import Image

from budget import EQUIPMENT, sizes
from build_mitts import AXES, BONES, MODELS, WRIST
from contacts import clearance, intersections
from patterns import BALL, RADIUS, STYLES
from poses import fold
from readback import local, read
from shell import Shell


class PackedLeather(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        hand, faces, _, _ = read(EQUIPMENT / "people-near.glb", "hand")
        cls.hand = trimesh.Trimesh(local(hand["POSITION"]), faces, process=False)
        cls.parts = {}
        for p in STYLES:
            cls.parts[p] = read(MODELS / (p.style + ".glb"), p.role)

    def test_scale_skin_and_budget(self):
        for p, (a, f, poses, texture) in self.parts.items():
            with self.subTest(style=p.style):
                path = MODELS / (p.style + ".glb")
                ((name, triangles, payload),) = sizes(path)
                self.assertEqual(name, p.role)
                self.assertEqual(triangles, len(f))
                self.assertLessEqual(triangles, 3520)
                self.assertLess(payload, 42000)
                self.assertLess(path.stat().st_size, 66000)
                Image.open(io.BytesIO(texture)).verify()
                original, _, _, _ = read(EQUIPMENT / "equipment-near.glb", "mitt" if p.catcher else "glove")
                width = np.ptp(local(original["POSITION"])[:, 0])
                self.assertAlmostEqual(np.ptp(local(a["POSITION"])[:, 0]), width, delta=width * 0.09)
                w = a["WEIGHTS_0"]
                np.testing.assert_array_equal(w.sum(1), 255)
                bones = {BONES[i] for i in a["JOINTS_0"][w > 0]}
                self.assertEqual(bones, {"hand_l", "thumb_l", "fingers_l"})
                self.assertEqual(list(poses), ["studyHalf", "studyShut"])

    def test_collision_probe(self):
        # A real cut through a face and a coplanar overlap must both fail,
        # while a triangle one millimeter above it must pass.
        surface = trimesh.Trimesh([[0, 0, 0], [1, 0, 0], [0, 1, 0]], [[0, 1, 2]], process=False)
        for dz, h, hit in [(-0.1, 0.1, True), (0, 0, True), (0.001, 0.001, False)]:
            other = trimesh.Trimesh([[0.2, 0.2, dz], [0.4, 0.2, h], [0.2, 0.4, h]], [[0, 1, 2]], process=False)
            self.assertEqual(bool(len(intersections(surface, other)[0])), hit)
        self.assertAlmostEqual(clearance(surface, np.array([0.25, 0.25, 0.018])), 0.018)

    def test_matches_draft(self):
        for p, (a, f, poses, _) in self.parts.items():
            with self.subTest(style=p.style):
                mesh = Shell(p).mesh()
                self.assertEqual(len(f), len(mesh.faces))
                for points, amount in [
                    (a["POSITION"], 0),
                    (a["POSITION"] + poses["studyHalf"], 0.5),
                    (a["POSITION"] + poses["studyShut"], 1),
                ]:
                    expected = np.rint((WRIST + fold(mesh.vertices, amount) @ AXES) * 32767 / 2).astype(np.int16)
                    np.testing.assert_array_equal(np.unique(points, axis=0), np.unique(expected, axis=0))

    def test_in_hand(self):
        for p, (a, f, poses, _) in self.parts.items():
            # UV seams duplicate drawing attributes, never physical points.
            rest, first, weld = np.unique(a["POSITION"], axis=0, return_index=True, return_inverse=True)
            for target in poses.values():
                np.testing.assert_array_equal(target, target[first][weld])
            upper = local(rest)[:, 1] > 0.125
            previous = None
            half = poses["studyHalf"][first].astype(float)
            shut = poses["studyShut"][first].astype(float)
            # Include the linear blends the exported targets produce during closing.
            for label, delta in [
                ("open", 0),
                ("quarter", half / 2),
                ("half", half),
                ("three quarters", (half + shut) / 2),
                ("shut", shut),
            ]:
                with self.subTest(style=p.style, pose=label):
                    points = local(rest + delta)
                    m = trimesh.Trimesh(points, weld[f], process=False)
                    self.assertTrue(m.is_volume)
                    self.assertEqual(m.body_count, 1)
                    self.assertTrue(np.all(m.area_faces > 1e-11))
                    self.assertEqual(len(intersections(m, m)[0]), 0)
                    self.assertEqual(len(intersections(m, self.hand)[0]), 0)
                    # Distance to the closest point of any triangle, not just to vertices.
                    distance = clearance(m, BALL / 1000) * 1000
                    self.assertGreaterEqual(distance, RADIUS)
                    self.assertLess(distance, RADIUS + 2)
                    width = np.ptp(points[upper, 0])
                    if previous is not None:
                        self.assertLess(width, previous - 0.002)
                    previous = width


if __name__ == "__main__":
    unittest.main()
