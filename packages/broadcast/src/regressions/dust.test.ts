import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { puffsBetween } from "@blipit/scene3d/renderer/scene/dust";
import { expect, it } from "vitest";

import { madeUpEvent, madeUpScript } from "../director/madeUp.testHelper";
import type { PlayScript } from "../timeline/playScript";

const play = (extra: Partial<PlayScript>): PlayScript => madeUpScript(madeUpEvent(1), extra);

it("comes up where a ball lands that the net let fall", () => {
  const [x, z] = [-0.7, 17.2];
  const falls = (since: number): Vec3 => [x, Math.max(0.037, 4 - 4.9 * since ** 2), z];
  const net = { t: 5, at: [x, 4, 18] as Vec3, way: [0, 0, 1] as Vec3, speed: 20, falls };
  const puffs = puffsBetween(play({ inNet: net }), 0, 10);
  expect(puffs).toHaveLength(1);
  expect(puffs[0].t).toBeCloseTo(5 + Math.sqrt(3.963 / 4.9), 1);
  expect(puffs[0].at[2]).toBe(z);
});

it("comes up too when the net was only worked out until just before that", () => {
  let until = 0.85;
  const falls = (since: number): Vec3 => [
    -0.7,
    Math.max(0.037, 4 - 4.9 * Math.min(since, until) ** 2),
    17.2,
  ];
  const net = { t: 5, at: [-0.7, 4, 18] as Vec3, way: [0, 0, 1] as Vec3, speed: 20, falls };
  const script = play({ inNet: { ...net, known: () => until } });
  expect(puffsBetween(script, 0, 5.84)).toEqual([]);
  until = Infinity;
  expect(puffsBetween(script, 0, 10)).toHaveLength(1);
});
