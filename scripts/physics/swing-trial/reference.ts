/** Rebuild the recorded middle swing used as the trial's starting point, before the learned table loads. */
import { getMotionInfo, jointsOf, sampleMotion } from "@blipit/scene3d/motion";
import { writeFileSync } from "node:fs";

const params = { side: "R", style: 0.5, target: [0.24, 0.72, 0.93] } as const;
const { contact } = getMotionInfo("bat_swing", params).markers;
if (contact === undefined) throw new Error("The swing needs a contact marker");
const height = 186 / 183;
// Include the whole interval sampled by branches.py and the 8 ms path in swing.py.
const rows = Array.from({ length: 86 }, (_, i) => {
  const t = (-400 + i * 8) / 1000;
  const pose = sampleMotion("bat_swing", contact + t, params);
  const J = Object.fromEntries(
    Object.entries(jointsOf(pose)).map(([name, v]) => [name, v.map((x) => x * height)]),
  );
  return { t, pose, J };
});
writeFileSync(process.argv[2], JSON.stringify({ physique: { height }, rows }));
