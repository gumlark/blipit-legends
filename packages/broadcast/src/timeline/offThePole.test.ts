import { distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import { flight, flightVelocity } from "@blipit/scene3d/timeline/ballistics";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import { describe, expect, it } from "vitest";

import { backOnField } from "./offThePole";

type Flight = Extract<BallSegment, { kind: "flight" }>;
type Roll = Extract<BallSegment, { kind: "roll" }>;

describe("a ball off a foul pole", () => {
  it("falls first when it was still high up as the engine let go of it", () => {
    const last = flight(3, 4, [60, 9, -60], [52, 5, -52]);
    const [falls, rolls] = backOnField(last)!;
    const [before, after] = [flightVelocity(last, 4), flightVelocity(falls as Flight, 4)];
    after.forEach((v, n) => expect(v).toBeCloseTo(before[n]!, 5));
    expect(falls!.t1 - 4).toBeGreaterThan(0.3);
    expect(rolls).toMatchObject({ kind: "roll", t0: falls!.t1, from: (falls as Flight).to });
    expect(distanceToWall((rolls as Roll).to[0], (rolls as Roll).to[2])).toBeGreaterThan(0);
  });
});
