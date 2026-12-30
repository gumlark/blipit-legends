import { expect, it } from "vitest";

import { ballPoint, openBy, turnToOpen } from "./reach";
import { sampleMotion } from "./sample";
import { DEG, dot, normalize, reject } from "./vec";

const dive = (side: "L" | "R") => sampleMotion("field_dive", 0.46, { side, style: 0.3 });

it.each(["L", "R"] as const)(
  "turns the pocket to the ball, and leaves the ball where it is (%s)",
  (side) => {
    const pose = dive(side);
    const [dir, palm] = side === "R" ? [pose.handDirL, pose.palmL] : [pose.handDirR, pose.palmR];
    // Sixty degrees round from where the pocket looks now, toward either side.
    const aside = normalize([
      dir[1] * palm[2] - dir[2] * palm[1],
      dir[2] * palm[0] - dir[0] * palm[2],
      dir[0] * palm[1] - dir[1] * palm[0],
    ]);
    const [comes, other] = [60, -60].map((round) =>
      normalize(
        palm.map((v, i) => v * Math.cos(round * DEG) + aside[i] * Math.sin(round * DEG)) as never,
      ),
    );
    for (const from of [comes, other]) {
      const open = openBy(pose, turnToOpen(pose, from, side), 1, side);
      const now = side === "R" ? open.palmL : open.palmR;
      const wanted = normalize(reject(from, dir));
      expect(dot(now, wanted)).toBeGreaterThanOrEqual(dot(palm, wanted) - 1e-6);
      const [before, after] = [pose, open].map((one) => ballPoint(one, "glove", side));
      before.forEach((v, i) => expect(after[i]).toBeCloseTo(v, 5));
    }
    expect(openBy(pose, 1, 0, side)).toBe(pose);
  },
);

it("does nothing about a ball that comes straight at the fingertips", () => {
  const pose = dive("R");
  expect(turnToOpen(pose, pose.handDirL)).toBe(0);
});
