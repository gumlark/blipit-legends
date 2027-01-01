import { expect, it } from "vitest";

import { CAGE, NET, SCREEN } from "../../field/practiceNets";
import { practiceBulge } from "./practiceBulge";

const { half, height, mouth, back } = CAGE;
const post = (mouth + back) / 2;

it.each([
  [half, 1, post],
  [-half, 1, back],
  [half, 1, mouth],
  [half, height, 1],
  [half, 0, 1],
])("holds the edge at %f, %f, %f while nearby mesh moves", (x, y, z) => {
  const at = [x, y === height ? height - 0.3 : y || 0.3, z === back ? z - 0.3 : z + 0.3] as const;
  const points = new Float32Array([x, y, z, ...at]);
  const push = practiceBulge(points, "R");
  push({ at, way: [1, 0, 0] }, NET.gives);
  expect(points[0]).toBe(x);
  expect(points[3]).toBeCloseTo(x + NET.depth);
});

it("holds the roof at its crossbar and clears the pocket on a frame rebound", () => {
  const points = new Float32Array([0, height, mouth, 0, height, mouth + 0.3]);
  const still = points.slice();
  const push = practiceBulge(points, "R");
  const hit = { at: [0, height, mouth + 0.3], way: [0, 1, 0] } as const;
  push(hit, NET.gives);
  expect(points[1]).toBe(still[1]);
  expect(points[4]).toBeCloseTo(height + NET.depth);
  push({ ...hit, isFrame: true }, NET.gives);
  expect(points).toEqual(still);
  expect(push(null, 1)).toBe(false);
});

it.each(["L", "R"] as const)(
  "keeps the %s opening tied while the join below the high panel flexes",
  (arm) => {
    const x = arm === "R" ? -0.575 : 0.575;
    const { low, z } = SCREEN;
    const points = new Float32Array([x, low, z, -x, low, z]);
    const push = practiceBulge(points, arm);
    push({ at: [x, low - 0.15, z], way: [0, 0, -1] }, NET.gives);
    expect(points[2]).toBe(Math.fround(z));
    push({ at: [-x, low - 0.15, z], way: [0, 0, -1] }, NET.gives);
    expect(points[5]).toBeLessThan(z - 0.3);
  },
);
