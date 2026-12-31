import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { sampleMotion } from "@blipit/scene3d/motion";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { flight } from "@blipit/scene3d/timeline/ballistics";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import { describe, expect, it } from "vitest";

import { mixUpOf } from "./mixUp";
import { samplePitch } from "./samples.testHelper";
import type { ScriptDraft } from "./scriptDraft";

const CONTACT = 1;
const DOWN = 3.5;
const SPOT: GroundPoint = [0, -60];

interface Situation {
  result?: "single" | "reached_on_error" | "fly_out";
  /** Metres up that the ball is when its flight ends: caught above the grass. */
  height?: number;
  /** What the one who left it did to get there. */
  tried?: MotionName;
  hang?: number;
}

/** A fly that comes down between the centre and right fielders, who both ran for it. */
const fly = ({ result = "single", height = 0.1, tried, hang = DOWN }: Situation = {}) => {
  const ball: BallSegment[] = [
    flight(CONTACT, hang, [0, 1, 0], [SPOT[0], height, SPOT[1]]),
    { kind: "held", t0: hang + 1, t1: hang + 4, by: "CF", hand: "glove" },
  ];
  const starts: Partial<Record<string, [GroundPoint, GroundPoint]>> = {
    CF: [
      [-15, -75],
      [-2, -62],
    ],
    RF: [
      [15, -75],
      [3, -61],
    ],
  };
  const get = (role: string) => {
    const [from, to] = starts[role] ?? [
      [40, -20],
      [40, -20],
    ];
    const segments = role === "RF" && tried ? [{ motion: tried, t0: 2, t1: 4 }] : [];
    return {
      where: (t: number) => ({ at: t <= CONTACT ? from : to }),
      track: { role, segments },
    };
  };
  const draft = { ball, get } as unknown as ScriptDraft;
  const event = samplePitch("single", { result, outcome: "in_play" });
  const found = mixUpOf(draft, event, CONTACT);
  return found && [found.left.track.role, found.picked.track.role];
};

describe("a ball that drops between two fielders", () => {
  it("is left by the one and picked up by the other", () => {
    expect(fly()).toEqual(["RF", "CF"]);
  });

  it("is none that somebody caught, or dropped, or left their feet for", () => {
    expect(fly({ height: 1.5, result: "fly_out" })).toBeNull();
    expect(fly({ result: "reached_on_error" })).toBeNull();
    expect(fly({ tried: "field_dive" })).toBeNull();
  });

  it("has to hang long enough for two to go for it", () => {
    expect(fly({ hang: CONTACT + 1.5 })).toBeNull();
  });

  it("lays the palm on the chest", () => {
    const { palmR } = sampleMotion("field_my_bad", 0.75, { side: "R" });
    expect(palmR[2]).toBeLessThan(-0.6);
  });
});
