"""Boundary checks for the hitter's copy of the locked roster dimensions."""

import unittest

from hitter_anatomy import segment_shares


class BuildTest(unittest.TestCase):
    def test_rejects_values_outside_the_roster_bounds(self):
        for bulk, softness in (
            (-1.01, 0),
            (1.01, 0),
            (0, -0.1),
            (0, 0.81),
            (0, float("nan")),
        ):
            with (
                self.subTest(bulk=bulk, softness=softness),
                self.assertRaises(ValueError),
            ):
                segment_shares(bulk, softness)

    def test_endpoints_preserve_total_mass(self):
        for bulk, softness in ((-1, 0), (1, 0.8), (1, 0), (0, 0.8)):
            m = segment_shares(bulk, softness)
            central = m["head"] + m["chest"] + m["pelvis"] + m["waist"]
            one_side = sum(
                m[name] for name in ("thigh", "shank", "foot", "upper", "fore", "hand")
            )
            self.assertAlmostEqual(central + 2 * one_side, 1)
