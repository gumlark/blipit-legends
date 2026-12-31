import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import type { Quat } from "@blipit/scene3d/motion/types";
import { conjugate, multiply, rotate } from "@blipit/scene3d/motion/vec";
import { sampleBallTurn } from "@blipit/scene3d/timeline/ballTurn";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import { expect, it } from "vitest";

import { madeUpEvent, madeUpScript } from "../director/madeUp.testHelper";
import type { PlayScript } from "../timeline/playScript";

/** Radians between two ways of being turned. */
const between = (a: Quat, b: Quat): number =>
  2 * Math.acos(Math.min(1, Math.abs(multiply(conjugate(a), b)[3])));
const turnAt = (script: PlayScript, t: number) => sampleBallTurn(script, script.ball, t);

it("rolls along the ground as far as it goes", () => {
  const ball: BallSegment[] = [
    { t0: 0, t1: 2, kind: "roll", from: [0, BALL_RADIUS, 0], to: [0, BALL_RADIUS, 4] },
    { t0: 2, t1: 9, kind: "dead", at: [0, BALL_RADIUS, 4] },
  ];
  const script = madeUpScript(madeUpEvent(1), { duration: 9, ball });
  const [a, b] = [0.5, 0.501].map((t) => turnAt(script, t));
  // Over the top it moves the way the ball goes, here toward +z.
  expect(rotate(multiply(b.turn, conjugate(a.turn)), [0, 1, 0])[2]).toBeGreaterThan(0);
  expect(a.spin * BALL_RADIUS).toBeCloseTo(3, 1);
  expect(turnAt(script, 5).spin).toBe(0);
  expect(between(turnAt(script, 2).turn, turnAt(script, 8).turn)).toBeCloseTo(0, 5);
});
