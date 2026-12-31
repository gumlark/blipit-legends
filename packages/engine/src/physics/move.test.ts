import { expect, it } from "vitest";

import type { FielderNow, GroundSpot, RunnerNow } from "../contract";
import { hypot } from "../math";
import { TICKS } from "./ball";
import { fielderTime, moveToward, runnerPace, stopAtWall } from "./move";

const man = (vx: number, vz: number, speed = 8.5): FielderNow => ({
  ...{ id: "f", spot: "CF", x: 0, z: 0, vx, vz, speed, arm: 38, ran: 0, busyUntil: 0, lunge: null },
});
const goes = (f: FielderNow, to: GroundSpot, by?: number) => {
  for (let tick = 0; tick < 10 * TICKS; tick++) {
    if (hypot(to[0] - f.x, to[1] - f.z) < 0.5) return tick / TICKS;
    moveToward(f, to, undefined, 0, by === undefined ? undefined : by - tick / TICKS);
  }
  return Infinity;
};

it("keeps the part of a step along the padding after a glancing impact", () => {
  // The attempted step ends on the centre line, 4 cm beyond the limit.
  // Of 20 ms at 5 m/s, the last 10 ms can only travel along the wall at 3 m/s.
  const f = { ...man(3, -4), z: -121.56, ran: 2.1 };
  stopAtWall(f);
  expect(f.z).toBeCloseTo(-121.52, 6);
  expect(f.vz).toBeCloseTo(0, 6);
  expect(f.vx).toBeCloseTo(3, 6);
  expect(f.ran).toBeCloseTo(2.08, 6);
});

it("keeps a player moving away from the fence free to run", () => {
  const f = { ...man(0, 4), z: -121.53, ran: 3 };
  stopAtWall(f);
  expect(f.z).toBeCloseTo(-121.52, 6);
  expect(f.vz).toBe(4);
  expect(f.ran).toBe(3);
  const infield = man(2, -3);
  stopAtWall(infield);
  expect(infield).toEqual(man(2, -3));
});

it("needs a few steps to stop from a full run, like athletes who were measured", () => {
  const f = man(8.5, 0);
  while (f.vx > 0) moveToward(f, null);
  expect(f.x).toBeGreaterThan(2.4);
  expect(f.x).toBeLessThan(7.9);
});

it("picks a ball up on the run when there is no time to stop for it", () => {
  const [settles, runs] = [man(8, 0), man(8, 0)];
  const [slow, fast] = [goes(settles, [12, 0]), goes(runs, [12, 0], 1.45)];
  expect(fast).toBeLessThan(slow);
  expect(runs.vx).toBeGreaterThan(settles.vx + 2);
});

it("comes round to a spot beside his way instead of circling it, about when he said he would", () => {
  for (let turn = 0; turn < 360; turn += 30)
    for (const far of [2, 4, 7, 12, 20])
      for (const pace of [4, 8]) {
        const angle = (turn * Math.PI) / 180;
        const to: GroundSpot = [Math.cos(angle) * far, Math.sin(angle) * far];
        const late = goes(man(pace, 0), to) - fielderTime(man(pace, 0), to, 0.5);
        expect(Math.abs(late), `${pace} m/s, ${far} m away at ${turn} degrees`).toBeLessThan(0.4);
      }
});

it.each([1, -1] as const)(
  "enters a contested slide only with room and momentum, direction %i",
  (way) => {
    const runner: RunnerNow = {
      id: "runner",
      from: 1,
      touched: 1,
      along: 35,
      pace: way * 8,
      speed: 8,
      starts: 0,
      mustReturn: false,
      done: null,
    };
    for (const [gap, contested] of [
      [0.5, true],
      [3, true],
      [1.5, false],
    ] as const) {
      runnerPace(runner, way, gap, contested);
      expect(runner.sliding).toBeFalsy();
    }
    const slower = runnerPace(runner, way, 1.5, true);
    expect(runner.sliding).toBe(true);
    expect(slower).toBeCloseTo(way * (8 - (0.4 * 9.81) / TICKS), 10);
    runner.pace = way * 0.01;
    expect(runnerPace(runner, way, 0.05, true)).toBe(0);
    expect(runner.sliding).toBeUndefined();
  },
);
