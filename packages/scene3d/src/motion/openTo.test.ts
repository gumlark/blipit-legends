import { expect, it } from "vitest";

import { ballPoint, openTo } from "./reach";
import { sampleMotion } from "./sample";
import { DEG, dot, normalize, reject } from "./vec";

const dive = (side: "L" | "R") => sampleMotion("field_dive", 0.46, { side, style: 0.3 });

it.each(["L", "R"] as const)(
  "turns the pocket to the ball, and leaves the ball where it is (%s)",
  (side) => {
    const pose = dive(side);
    const [dir, palm] = side === "R" ? [pose.handDirL, pose.palmL] : [pose.handDirR, pose.palmR];
    // Sixty degrees round from where the pocket looks now, and a little toward the fingers.
    const aside = normalize([
      dir[1] * palm[2] - dir[2] * palm[1],
      dir[2] * palm[0] - dir[0] * palm[2],
      dir[0] * palm[1] - dir[1] * palm[0],
    ]);
    const comes = normalize(
      palm.map((v, i) => v * Math.cos(60 * DEG) + aside[i] * Math.sin(60 * DEG)) as never,
    );
    const both = [
      comes,
      normalize(palm.map((v, i) => v - 2 * dot(aside, palm) * aside[i]) as never),
    ];
    for (const from of both) {
      const open = openTo(pose, from, 1, side);
      const now = side === "R" ? open.palmL : open.palmR;
      const wanted = normalize(reject(from, dir));
      expect(dot(now, wanted)).toBeGreaterThanOrEqual(dot(palm, wanted) - 1e-6);
      const [before, after] = [pose, open].map((one) => ballPoint(one, "glove", side));
      before.forEach((v, i) => expect(after[i]).toBeCloseTo(v, 5));
    }
    expect(openTo(pose, comes, 0, side)).toBe(pose);
  },
);

it("does nothing about a ball that comes straight at the fingertips", () => {
  const pose = dive("R");
  expect(openTo(pose, pose.handDirL, 1)).toBe(pose);
});
