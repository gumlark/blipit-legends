import { expect, it } from "vitest";

import { blendArms } from "./blendArms";
import { makePose } from "./bodyPose.testHelper";
import type { BodyPose } from "./types";

it("carries both wrists with a turning chest with constant reach", () => {
  const a = makePose(1);
  const b: BodyPose = {
    ...a,
    pelvisRot: [0, Math.PI, 0],
    handL: [0.4, 1.2, 0],
    handR: [-0.4, 1.2, 0],
  };
  const body: BodyPose = { ...a, pelvisRot: [0, Math.PI / 2, 0] };
  const turn = blendArms({ a, b, body }, 0.5);
  expect(turn.handL).toEqual([
    expect.closeTo(0.4, 7),
    expect.closeTo(1, 7),
    expect.closeTo(-0.2, 7),
  ]);
  expect(turn.handR).toEqual([
    expect.closeTo(-0.4, 7),
    expect.closeTo(1, 7),
    expect.closeTo(-0.2, 7),
  ]);
  expect(turn.pelvisRot).toEqual(body.pelvisRot);
  for (const v of [turn.elbowL, turn.elbowR, turn.palmL, turn.palmR])
    expect(Math.hypot(...v)).toBeCloseTo(1, 7);
});
