import { expect, it } from "vitest";

import type { Vec3 } from "../field/geometry";
import { BRUSHES, HOLDS_BRUSH } from "../motion/clips/betweenField";
import { add, rotate } from "../motion/vec";
import { BRUSH, brushOf } from "./plateBrush";
import type { ActorTrack } from "./types";

const umpire: ActorTrack = {
  role: "ump_plate",
  team: null,
  playerId: null,
  physique: { height: 1, power: 0, heavy: 0, lean: 0 },
  throws: "R",
  reaches: [],
  equipment: { head: "mask", glove: "none", tool: "brush" },
  visible: [0, 9],
  path: [{ t: 0, at: [0, 0], yaw: 0 }],
  segments: [{ t0: 1, t1: 6, motion: "umpire_dust", offset: 0, params: { side: "R" } }],
};
const tipAt = (into: number): Vec3 => {
  const { at, turn } = brushOf(umpire, 1 + into)!;
  return add(at, rotate(turn, [0, -BRUSH.block / 2 - BRUSH.bristles, 0]));
};

it("is in his hand only between his ball bag and his ball bag", () => {
  expect(brushOf(umpire, 0.5)).toBeNull();
  expect(brushOf(umpire, 1 + HOLDS_BRUSH.from - 0.05)).toBeNull();
  expect(brushOf(umpire, 1 + HOLDS_BRUSH.from + 0.05)).not.toBeNull();
  expect(brushOf(umpire, 1 + HOLDS_BRUSH.until + 0.05)).toBeNull();
});

it("sweeps all of the plate, on it and never under it", () => {
  const { from, until } = BRUSHES;
  const tips = Array.from({ length: 61 }, (_, i) => tipAt(from + ((until - from) * i) / 60));
  const spread = (axis: 0 | 2) => tips.map((tip) => tip[axis]);
  expect(Math.max(...spread(0)) - Math.min(...spread(0))).toBeGreaterThan(0.38);
  expect(Math.max(...spread(2)) - Math.min(...spread(2))).toBeGreaterThan(0.22);
  const heights = tips.map(([, y]) => y);
  expect(Math.min(...heights)).toBeGreaterThan(-0.005);
  expect(heights.filter((y) => y < 0.015).length).toBeGreaterThan(20);
});
