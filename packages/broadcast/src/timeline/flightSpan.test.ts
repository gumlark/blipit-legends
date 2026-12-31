import { comingDown } from "@blipit/scene3d/renderer/scene/comingDown";
import { flightSpanAt } from "@blipit/scene3d/timeline/flightSpan";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import { expect, it } from "vitest";

import { highFly, hit, sampled } from "./flightSpan.testHelper";
import { legsThrough } from "./recordedBall";

const spin = [160, 0, 0] as const;

it("keeps the tag-up shots and field and bench calls on a five-second sampled fly", () => {
  const whole = highFly([hit]);
  const replay = highFly(sampled);
  expect(replay.shots).toEqual(whole.shots);
  expect(replay.shots).toContainEqual({ kind: "runner", subject: "runner_2", t: 2.8 });
  expect(replay.shots).toContainEqual({ kind: "runner", subject: "runner_2", t: 6.3 });
  expect(replay.cues).toEqual(whole.cues);
  expect(replay.cues).toContainEqual(expect.objectContaining({ kind: "player", call: "mine" }));
  expect(replay.cues).toContainEqual(expect.objectContaining({ kind: "bench", line: "hands" }));
});

it("looks through sample boundaries to the seats only after the ball clears the wall", () => {
  const dead: BallSegment = { kind: "dead", t0: 6, t1: 7, at: hit.to };
  const play = { ball: [...sampled, dead], revealAt: 4 };
  expect(comingDown(play, 3.99)).toBeNull();
  expect(comingDown(play, 4)).toEqual({ at: hit.to, seconds: 2 });
  expect(comingDown(play, 6)).toBeNull();
  expect(flightSpanAt(play.ball, 4)).toMatchObject({ t0: 1, t1: 6, to: hit.to });
});

it.each([0.0368, 2.5])("ends the first arc at an impact %.4f m up", (height) => {
  const [first, back] = legsThrough([
    { t: 0, at: [0, 1, 0], spin },
    { t: 1, at: [0, height, -20], spin: [100, 2, 0] },
    { t: 2, at: [0, 1, -14], spin: [100, 2, 0] },
  ]);
  const ball: BallSegment[] = [first, back, { kind: "dead", t0: 2, t1: 3, at: back.to }];
  expect(flightSpanAt(ball, 0.5)).toMatchObject({ t1: 1, to: first.to });
  expect(flightSpanAt(ball, 1)).toMatchObject({ t0: 1, t1: 2, to: back.to });
  expect(comingDown({ ball, revealAt: 0 }, 0.5)).toBeNull();
});
