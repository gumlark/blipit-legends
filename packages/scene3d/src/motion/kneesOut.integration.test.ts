import { expect, it } from "vitest";

import { getMotionInfo } from "./sample";
import { momentOf } from "./testProbe";

const PEOPLE = [0.1, 0.4, 0.75, 0.95];

// A planted foot is in front of hips that are tipped forward. That once turned his knees in.
it.each(["catcher_crouch", "catcher_receive", "catcher_signs"] as const)(
  "keeps the catcher's knees over his ankles or outside them: %s",
  (name) => {
    for (const style of PEOPLE)
      for (let t = 0; t < getMotionInfo(name).duration; t += 0.1) {
        const { joints } = momentOf(name, t, { side: "R", style });
        const apart = (a: "calf" | "foot"): number =>
          Math.hypot(...[0, 2].map((i) => joints[`${a}_l`][i] - joints[`${a}_r`][i]));
        expect(apart("calf")).toBeGreaterThan(apart("foot") - 0.03);
      }
  },
);
