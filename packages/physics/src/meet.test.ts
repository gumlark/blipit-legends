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
  expect(meeting.at.x).toBeCloseTo(5.5, 3);
});

it("says so when they don't, or not in time", () => {
  expect(meet(R, ball(0, 10), ball(11, 10), 1)).toBeNull();
  expect(meet(R, ball(0, 10), ball(11, -10), 0.4)).toBeNull();
});

it("finds things that already touch", () => {
  const { seconds, at } = meet(R, ball(0, 0), ball(0.9, 0), 1)!;
  expect(seconds).toBe(0);
  expect(at.x).toBeGreaterThan(0.3);
  expect(at.x).toBeLessThan(0.6);
});

it("finds a block that rests on a post when neither moves", () => {
  const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => ({ x, y, z }))));
  const still = { x: 0, y: 0, z: 0 };
  const block: Moving = {
    parts: [{ shape: { kind: "hull", points: corners } }],
    pose: { position: { x: 0, y: 0, z: 0 } },
    velocity: still,
  };
  const post = (x: number): Moving => ({
    parts: [
      {
        shape: {
          kind: "capsule",
          from: { x, y: -2, z: 0 },
          to: { x, y: 2, z: 0 },
          radius: 0.2,
        },
      },
    ],
    pose: { position: { x: 0, y: 0, z: 0 } },
    velocity: still,
  });
  expect(meet(R, block, post(1.1), 1)).toMatchObject({ seconds: 0, parts: [0, 0] });
  expect(meet(R, block, post(0.5), 1)?.seconds).toBe(0);
  expect(meet(R, block, post(1.3), 1)).toBeNull();
});

it("tells where a turned one is touched", () => {
  // A long pole that stands on its end, seen from a ball that comes at its top.
  const half = Math.SQRT1_2;
  const pole: Moving = {
    parts: [{ shape: { kind: "box", half: { x: 2, y: 0.1, z: 0.1 } } }],
    pose: { position: { x: 0, y: 2, z: 0 }, turn: { x: 0, y: 0, z: half, w: half } },
    velocity: { x: 3, y: 0, z: 0 },
  };
  const high = ball(5, 0);
  high.pose = { position: { x: 5, y: 3.5, z: 0 } };
  const { seconds, at } = meet(R, pole, high, 3)!;
  expect(seconds).toBeCloseTo(4.4 / 3, 3);
  expect(at.x).toBeCloseTo(4.5, 3);
  expect(at.y).toBeCloseTo(3.5, 2);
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
