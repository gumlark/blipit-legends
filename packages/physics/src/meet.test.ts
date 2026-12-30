import R from "@dimforge/rapier3d-compat";
import { beforeAll, expect, it } from "vitest";

import { meet, type Moving } from "./index";

beforeAll(() => R.init());

const ball = (x: number, speed: number): Moving => ({
  parts: [{ shape: { kind: "ball", radius: 0.5 } }],
  pose: { position: { x, y: 0, z: 0 } },
  velocity: { x: speed, y: 0, z: 0 },
});

it("tells when two things on their way touch", () => {
  const meeting = meet(R, ball(0, 10), ball(11, -10), 1)!;
  expect(meeting.seconds).toBeCloseTo(0.5, 3);
  expect(meeting.parts).toEqual([0, 0]);
});

it("says so when they don't, or not in time", () => {
  expect(meet(R, ball(0, 10), ball(11, 10), 1)).toBeNull();
  expect(meet(R, ball(0, 10), ball(11, -10), 0.4)).toBeNull();
});

it("finds things that already touch", () => {
  expect(meet(R, ball(0, 0), ball(0.9, 0), 1)!.seconds).toBe(0);
});

it("names the part that is met first", () => {
  const glove: Moving = {
    parts: [
      { shape: { kind: "ball", radius: 0.1 }, pose: { position: { x: 0, y: 0, z: 0 } } },
      {
        shape: {
          kind: "capsule",
          from: { x: 0, y: 0, z: 0 },
          to: { x: -2, y: 0, z: 0 },
          radius: 0.1,
        },
      },
    ],
    pose: { position: { x: 10, y: 0, z: 0 } },
    velocity: { x: 0, y: 0, z: 0 },
  };
  expect(meet(R, ball(0, 10), glove, 2)!.parts).toEqual([0, 1]);
});
