"""Compare the actual offline hitter, without a fit, to the game body's grouped masses."""

import json
import subprocess
import unittest
from pathlib import Path

import body

ROOT = Path(__file__).resolve().parents[3]
CASES = [
    {"heightCm": 173, "weightKg": 69, "bulk": -0.6, "softness": 0.1},
    {"heightCm": 186, "weightKg": 95, "bulk": 0, "softness": 0.2},
    {"heightCm": 198, "weightKg": 112, "bulk": 0.8, "softness": 0.1},
    {"heightCm": 198, "weightKg": 112, "bulk": 0.8, "softness": 0.8},
]
MODEL = """
import { ANATOMY, fallSegments, measureBody } from "./packages/league/src/teams/bodyModel.ts";
const players = JSON.parse(process.argv[1]).map(p => ({
  parts: fallSegments(p), waist: measureBody(p).waist * p.weightKg
}));
console.log(JSON.stringify({ players, joints: ANATOMY.joints, version: ANATOMY.version }));
"""


class GameBody(unittest.TestCase):
    def test_masses_and_torque_references(self):
        result = subprocess.run(
            ["node", "--input-type=module", "-e", MODEL, json.dumps(CASES)],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=True,
            timeout=10,
        )
        game = json.loads(result.stdout)
        self.assertEqual(game["version"], 1)
        for player, expected in zip(CASES, game["players"], strict=True):
            for fingers in (False, True):
                with self.subTest(player=player, fingers=fingers):
                    h = body.Hitter(
                        player["heightCm"],
                        player["weightKg"],
                        fingers=fingers,
                        bulk=player["bulk"],
                        softness=player["softness"],
                    )
                    if player["bulk"]:
                        actual = h.model.body_mass.sum() - h.model.body("bat").mass[0]
                        self.assertAlmostEqual(actual, player["weightKg"], places=10)
                    self.compare(h, expected)
                    self.check_moments(h, game["joints"])

    def test_joint_chain_uses_the_same_roster_build_without_fingers(self):
        full = body.Hitter(198, 112, 1.07, bulk=0.8, softness=0.1)
        bare = full.without_fingers()
        self.assertFalse(bare.fingers)
        self.assertIs(bare.without_fingers(), bare)
        self.assertEqual(bare.mass, full.mass)
        self.assertEqual(bare.torque("hip_flex"), full.torque("hip_flex"))
        self.assertEqual(
            bare.model.body("pelvis").mass[0], full.model.body("pelvis").mass[0]
        )
        self.assertNotEqual(bare.mass, body.Hitter(198, 112).mass)

    def check_moments(self, h, joints):
        for kind, key in (
            ("waist_bend", "bend"),
            ("waist_side", "side"),
            ("waist_turn", "turn"),
            ("neck_turn", "neckTurn"),
            ("neck_bend", "neckBend"),
            ("neck_side", "neckSide"),
            ("hip_flex", "hip"),
            ("hip_out", "hipOut"),
            ("hip_turn", "hipTurn"),
            ("knee", "knee"),
            ("ankle", "ankle"),
            ("lead_plane", "shoulder"),
            ("rear_plane", "shoulder"),
            ("lead_lift", "lift"),
            ("rear_lift", "lift"),
            ("elbow", "elbow"),
            ("wrist", "wrist"),
            ("lead_turn", "armTurn"),
            ("rear_turn", "armTurn"),
        ):
            ref = joints[key]
            plus, minus = ref["positiveNm"], ref["negativeNm"]
            if kind == "rear_turn":
                plus, minus = minus, plus
            # The powered trial scales torque with body mass and lever arm.
            # The shortening speed remains the joint's reference speed.
            moment = h.kg * h.cm / (95 * 186)
            forward, backward, speed = h.torque(kind)
            self.assertAlmostEqual(forward, plus * moment)
            self.assertAlmostEqual(backward, minus * moment)
            self.assertEqual(speed, ref["zeroRadSec"])

    def compare(self, h, expected):
        def kg(name):
            return h.model.body(name).mass[0]

        def same(actual, target):
            # The original neutral fits kept six significant figures in their XML.
            self.assertAlmostEqual(actual, target, delta=0.0001)

        parts = expected["parts"]
        same(h.model.body_mass.sum() - kg("bat"), h.kg)
        same(kg("bat"), body.BAT["mass"])
        same(kg("head"), parts["head"])
        same(kg("pelvis"), parts["pelvis"] - 0.1 * expected["waist"])
        same(
            kg("chest") + kg("blade_l") + kg("blade_r"),
            parts["chest"] + 0.1 * expected["waist"],
        )
        for side in ("_l", "_r"):
            same(kg("upper" + side), parts["upperarm"])
            same(kg("thigh" + side), parts["thigh"])
            same(sum(kg(p + side) for p in ("shank", "foot", "toes")), parts["shin"])
            hand = h.model.body_subtreemass[h.model.body("hand" + side).id]
            same(kg("fore" + side) + kg("roll" + side) + hand, parts["forearm"])


if __name__ == "__main__":
    unittest.main()
