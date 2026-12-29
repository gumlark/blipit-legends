import type { CameraView } from "@blipit/broadcast/renderer/scene/BroadcastScene";
import { fenceDistance, type Vec3 } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import { handsNear } from "@blipit/scene3d/renderer/ballpark/stands";
import { flight, flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { expect, it } from "vitest";

import { battingView, comeBack, lookAfter, RETURNS } from "./battingView";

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

it("stays over the ground, the grass behind center and the seats, wherever the ball goes", () => {
  for (let angle = -0.75; angle <= 0.76; angle += 0.05)
    for (const past of [-20, 2, 7, 13, 25, 40]) {
      const metres = fenceDistance(angle) + past;
      const to: Vec3 = [Math.sin(angle) * metres, 0.04, -Math.cos(angle) * metres];
      const leg = flight(0, 5, [0, 1, 0], to);
      let view = battingView(0.5, 1);
      let was = view.at;
      let caught: Vec3 | null = null;
      for (let since = FRAME; since < 6.5; since += FRAME) {
        const next = flightPosition(leg, since);
        // Somebody in the seats catches it.
        const seat = distanceToWall(next[0], next[2]) < 0 ? handsNear(next[0], next[2]) : null;
        if (!caught && seat && next[1] <= seat[1]) caught = [...seat];
        view = lookAfter(view, { ball: caught ?? next, seconds: FRAME, since });
        const [x, y, z] = view.at;
        const words = `${angle.toFixed(2)} ${past} ${since.toFixed(2)}`;
        const hands = distanceToWall(x, z) < 0 ? handsNear(x, z) : null;
        expect(y, words).toBeGreaterThan((hands?.[1] ?? groundHeight(x, z)) + 0.9);
        expect(apart(view.at, was), words).toBeLessThan(1.6);
        was = view.at;
      }
    }
});
