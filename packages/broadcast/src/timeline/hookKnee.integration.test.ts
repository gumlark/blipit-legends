import { ANATOMY } from "@blipit/league";
import { jointsOf } from "@blipit/scene3d/motion";
import { dot, normalize, sub } from "@blipit/scene3d/motion/vec";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { recordedOnCurrentBases } from "@test/helpers/recordedGame";

import { buildPlayScript } from "./buildScript";

it("keeps both knees within the body limit through Hayes's hook slide and recovery", async () => {
  const [event] = await recordedOnCurrentBases("riverside-70");
  if (event.kind !== "pitch") throw Error("Missing recorded hook slide");
  const slide = event.recorded!.track!.slides![0];
  const script = buildPlayScript(event, {
    stage: null,
    pacing: "realistic",
    movement: currentMovement,
  });
  const a = script.actors.find((x) => x.playerId === slide.runner)!;
  const segment = a.segments.find((x) => x.motion === "slide_hook")!;
  expect(slide).toMatchObject({ kind: "hook", bag: 3 });
  expect(segment.t1).toBeGreaterThan(segment.t0);
  const peaks = { l: 0, r: 0 };
  for (let i = 0; i / 240 < segment.t1 - segment.t0 + 0.35; i++) {
    const t = segment.t0 + i / 240;
    const b = jointsOf(sampleActor(a, t).pose);
    for (const side of ["l", "r"] as const) {
      const hip = b[`thigh_${side}`],
        knee = b[`calf_${side}`],
        ankle = b[`foot_${side}`];
      const bend =
        (Math.acos(
          Math.min(1, Math.max(-1, dot(normalize(sub(knee, hip)), normalize(sub(ankle, knee))))),
        ) *
          180) /
        Math.PI;
      peaks[side] = Math.max(peaks[side], bend);
    }
  }
  for (const side of ["l", "r"] as const)
    expect(peaks[side], side).toBeLessThanOrEqual(ANATOMY.joints.knee.maxDeg + 1e-6);
});
