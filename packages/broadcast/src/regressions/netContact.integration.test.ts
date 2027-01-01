import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { bigNetBetween } from "@blipit/scene3d/renderer/ballpark/bigNet";
import { flight } from "@blipit/scene3d/timeline/ballistics";
import { expect, it } from "vitest";

import { touchesNet } from "./netContact.testHelper";

it.each([
  { short: 0.3, hit: false },
  { short: BALL_RADIUS + 0.001, hit: false },
  { short: BALL_RADIUS - 0.001, hit: true },
  { short: 0, hit: true },
])("checks a 30 m/s foul ending $short m short of the actual backstop", ({ short, hit }) => {
  const backstop = bigNetBetween([1, 4, 0], [1, 4, 50])!;
  const z = backstop.at[2] - short;
  const leg = flight(1, 1.02, [1, 4, z - 0.6], [1, 4, z]);
  expect(touchesNet([leg], leg.t1)).toBe(hit);
  expect(touchesNet([leg], leg.t0)).toBe(false);
});
