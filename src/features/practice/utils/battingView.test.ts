import type { CameraView } from "@blipit/broadcast/renderer/scene/BroadcastScene";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { expect, it } from "vitest";

import { battingView, comeBack, RETURNS } from "./battingView";

const FRAME = 1 / 60;
const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const wayOf = ({ at, to }: CameraView) => {
  const metres = apart(at, to);
  return at.map((v, i) => (to[i]! - v) / metres) as unknown as Vec3;
};

it.each([
  ["a grounder", { at: [4, 2.2, -20], to: [6, 0.1, -26], fov: 42 }],
  ["a home run", { at: [-40, 14, -95], to: [-43, 12, -101], fov: 42 }],
] as const)("goes back to the hitter without a jump after %s", (_, from) => {
  const still = battingView(0.5, 1);
  let was = comeBack(from, still, 0);
  expect(apart(was.at, from.at)).toBeLessThan(0.001);
  const metres = apart(from.at, still.at);
  for (let since = FRAME; since < RETURNS + FRAME; since += FRAME) {
    const is = comeBack(from, still, since);
    expect(apart(is.at, was.at)).toBeLessThan(metres * 0.025 + 0.05);
    expect(apart(wayOf(is), wayOf(was))).toBeLessThan(0.03);
    expect(is.at[1]).toBeGreaterThan(1.5);
    was = is;
  }
  expect(was).toEqual(still);
});

it("flies over the pitcher and his screen on the way back", () => {
  const from: CameraView = { at: [0, 2.2, -70], to: [0, 0, -76], fov: 42 };
  const still = battingView(0.5, 1);
  for (let since = 0; since < RETURNS; since += FRAME) {
    const [, y, z] = comeBack(from, still, since).at;
    if (z > -20 && z < -15) expect(y).toBeGreaterThan(3);
  }
});
