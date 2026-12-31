import { expect, it } from "vitest";

import type { FielderNow, GroundSpot } from "../contract";
import { hypot } from "../math";
import { fielderTime, moveToward, TICKS } from "./index";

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
