"""Cross-check the offline body reference against the TypeScript game model.

Run with Python 3.11+ and the project's Node 24. No training or third-party modules.
"""

import json
import math
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REFERENCE = json.loads((ROOT / "packages/league/src/teams/anatomy.json").read_text())
CASES = [
    {"heightCm": h, "weightKg": w, "bulk": b, "softness": s}
    for h, w, b, s in [
        (186, 75, -0.6, 0.1),
        (186, 95, 0, 0.2),
        (186, 115, 0.8, 0.6),
        (165, 95, 0.5, 0.2),
        (202, 95, 0.5, 0.2),
    ]
]

READ_MODEL = """
import { ANATOMY, braceStrength, braceTorque, fallSegments, measureBody }
  from "./packages/league/src/teams/bodyModel.ts";
const samples = JSON.parse(process.argv[1]).map(body => {
  const force = braceStrength(body);
  return { kg: fallSegments(body), length: measureBody(body).hipOffset,
    extension: braceTorque("bend", -1000, -Math.PI * 2, force),
    resisting: braceTorque("bend", 1000, -Math.PI * 2, force) };
});
console.log(JSON.stringify({ version: ANATOMY.version, samples }));
"""


class AnatomyParity(unittest.TestCase):
    def test_mass_moment_and_length(self):
        run = subprocess.run(
            ["node", "--input-type=module", "-e", READ_MODEL, json.dumps(CASES)],
            check=True,
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=10,
        )
        actual = json.loads(run.stdout)
        self.assertEqual(actual["version"], 1)
        self.assertEqual(REFERENCE["version"], actual["version"])
        for body, sample in zip(CASES, actual["samples"], strict=True):
            with self.subTest(body=body):
                self.compare_body(body, sample)

    def compare_body(self, body, sample):
        mass = REFERENCE["mass"]
        bulk, soft = body["bulk"], body["softness"]
        scale = (body["heightCm"] / 100) / 1.83
        kg = body["weightKg"]
        # Independent grouping, transferring kilograms rather than fractions.
        extra = kg * 0.02 * (bulk if bulk < 0 else bulk * (1 - 2 * soft))
        upper = extra / 2 * mass["upper"] / (mass["upper"] + mass["thigh"])
        half = (kg * mass["waist"] - extra) / 2
        expected = {
            "pelvis": kg * mass["pelvis"] + half,
            "chest": kg * mass["chest"] + half,
            "head": kg * mass["head"],
            "upperarm": kg * mass["upper"] + upper,
            "forearm": kg * (mass["fore"] + mass["hand"]),
            "thigh": kg * mass["thigh"] + extra / 2 - upper,
            "shin": kg * (mass["foot"] + mass["shank"]),
        }
        self.assertEqual(sample["kg"].keys(), expected.keys())
        for part, value in expected.items():
            self.assertAlmostEqual(sample["kg"][part], value, places=10)
        self.assertAlmostEqual(sample["length"], 0.114 * scale * (1 + 0.07 * bulk))
        moment = scale * (kg * (0.92 - 0.2 * soft) / (95 * 0.88)) ** (2 / 3)
        rate = math.radians(360)
        self.assertAlmostEqual(sample["extension"], -420 * moment * (1 - rate / 18))
        self.assertAlmostEqual(sample["resisting"], 230 * moment)


if __name__ == "__main__":
    unittest.main()
