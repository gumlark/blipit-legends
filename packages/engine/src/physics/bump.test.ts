import { describe, expect, it } from "vitest";

import type { FielderNow, RunnerNow } from "../contract";
import type { BatPhysics } from "./batPhysics";
import { bump, runnerSpot, sidestep, trunkOf } from "./bump";
import { distance, onPath } from "./field";

/**
 * Two who touch go on together, as fast as their weight says. The app gives the engine Rapier for
 * this, and `playersMeet.integration.test.ts` there tests the two together.
 */
const physics = {
  jostle: (people, seconds) => {
    const mass = people.reduce((sum, p) => sum + p.mass, 0);
    const [x, z] = [0, 1].map(
      (k) => people.reduce((v, p) => v + p.velocity[k]! * p.mass, 0) / mass,
    );
    return people.map(({ at }) => ({
      at: [at[0] + x! * seconds, at[1] + z! * seconds],
      velocity: [x!, z!],
    }));
  },
} as Pick<BatPhysics, "jostle"> as BatPhysics;

const fielder = (x: number, z: number): FielderNow => ({
  ...{ id: "SS", spot: "SS", speed: 8, arm: 34, x, z, vx: 0, vz: 0 },
  ...{ ran: 0, busyUntil: 0, lunge: null },
});
/** On his way from first to second at full speed. */
const runner = (along = 35): RunnerNow => ({
  ...{ id: "R", from: 1, touched: 1, along, pace: 8, speed: 8, starts: 0 },
  ...{ mustReturn: false, done: null },
});
const beside = (along: number, off: number) => {
  const [[x, z], [nx, nz]] = [onPath(along), onPath(along + 1)];
  return fielder(x - (nz - z) * off, z + (nx - x) * off);
};

describe("somebody's trunk", () => {
  it("is wider for a heavy player, and softer for a soft one", () => {
    const [light, heavy] = [trunkOf({ weightKg: 72 }), trunkOf({ weightKg: 115 })];
    expect(heavy.core).toBeGreaterThan(light.core);
    expect(trunkOf({ weightKg: 115, softness: 1 }).soft).toBeGreaterThan(heavy.soft);
  });
});

describe("a runner and a fielder who meet", () => {
  const meet = (weightKg: number) => {
    const [r, f] = [runner(), beside(35.35, 0)];
    const people = [
      { who: f, trunk: trunkOf() },
      { who: r, trunk: trunkOf({ weightKg }), before: 34.84 },
    ];
    const pushed = bump(physics, people, () => false);
    return { r, f, pushed };
  };

  it("push each other, and both slow down or speed up", () => {
    const { r, f, pushed } = meet(84);
    expect(pushed.map(({ who, by }) => [who.id, by])).toEqual([
      ["SS", "R"],
      ["R", "SS"],
    ]);
    const [onHim, onRunner] = pushed.map(({ push }) => push);
    expect(onHim![0] * onRunner![0] + onHim![1] * onRunner![1]).toBeLessThan(0);
    pushed.forEach(({ push, change }) => expect(Math.hypot(...push)).toBeCloseTo(change, 5));
    expect(r.pace).toBeLessThan(8);
    expect(Math.hypot(f.vx, f.vz)).toBeGreaterThan(0.5);
    expect(distance(runnerSpot(r), [f.x, f.z])).toBeGreaterThan(0.4);
  });

  it("the heavy runner loses less speed", () => {
    expect(meet(115).r.pace).toBeGreaterThan(meet(70).r.pace);
  });

  it("nothing happens to those who don't touch", () => {
    const [r, f] = [runner(), beside(35.35, 0.6)];
    const people = [
      { who: f, trunk: trunkOf() },
      { who: r, trunk: trunkOf(), before: 34.84 },
    ];
    expect(bump(physics, people, () => false)).toEqual([]);
    expect(r).toEqual(runner());
  });
});

describe("a runner with somebody playing the ball in front of him", () => {
  it("steps around him, stays within three feet, and gets back to his line", () => {
    const [r, f] = [runner(33), beside(40, 0.1)];
    let [nearest, widest] = [9, 0];
    for (let i = 0; i < 110; i++) {
      r.along += r.pace / 50;
      sidestep(r, [f]);
      nearest = Math.min(nearest, distance(runnerSpot(r), [f.x, f.z]));
      widest = Math.max(widest, distance(runnerSpot(r), onPath(r.along)));
    }
    expect(nearest).toBeGreaterThan(0.42);
    expect(widest).toBeLessThan(0.915);
    expect(distance(runnerSpot(r), onPath(r.along))).toBeLessThan(0.1);
  });

  it("keeps his line when nobody is there", () => {
    const r = runner(33);
    sidestep(r, [beside(40, 2)]);
    expect(r.aside).toBeUndefined();
  });
});
