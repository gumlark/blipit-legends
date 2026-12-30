import { describe, expect, it } from "vitest";

import { getMotionInfo } from "../motion";
import { palmPoint } from "../motion/reach";
import { bodyAt } from "./sampling";
import type { ActorSegment, ActorTrack } from "./types";

const slide = (
  side: "L" | "R",
  returnDive?: ActorSegment["returnDive"],
  offset = 0,
): ActorTrack => ({
  role: "runner_1",
  team: 0,
  playerId: null,
  physique: { height: 1, power: 0, heavy: 0, lean: 0 },
  throws: side,
  reaches: [],
  equipment: { head: "helmet", glove: "none" },
  visible: [0, 4],
  path: [{ t: 0, at: [19, 19], yaw: 0 }],
  segments: [{ t0: 1, t1: 4, motion: "slide_head", offset, params: { side }, returnDive }],
});

describe.each(["L", "R"] as const)("head-first return, throwing %s", (side) => {
  it("hits the original hand plant and recovers once in script time", () => {
    const original = slide(side);
    const { markers, duration } = getMotionInfo("slide_head");
    const touch = markers.touch!;
    const timing = { fall: touch / 1.5, rise: 0.85 };
    const back = slide(side, timing);
    const resumed = slide(side, timing, 0.1);
    for (const fraction of [0.25, 0.5, 0.75, 1]) {
      for (const [at, source] of [
        [timing.fall * fraction, touch * fraction],
        [timing.fall + timing.rise * fraction, touch + (duration - touch) * fraction],
      ]) {
        const expected = bodyAt(original, 1 + source);
        for (const frame of [bodyAt(back, 1 + at), bodyAt(resumed, 1 + at - 0.1)]) {
          for (const part of ["pelvis", "handL", "handR"] as const) {
            const lead = side === "R" ? "handL" : "handR";
            frame[part].forEach((v, i) => {
              if (part !== lead || i !== 1) expect(v).toBeCloseTo(expected[part][i], 6);
              else if (source >= touch && source <= touch + 0.75)
                expect(palmPoint(frame, side === "R" ? "l" : "r")[1]).toBeCloseTo(0.082, 6);
              else expect(Math.abs(v - expected[part][i])).toBeLessThan(0.05);
            });
          }
        }
      }
    }
  });
});
