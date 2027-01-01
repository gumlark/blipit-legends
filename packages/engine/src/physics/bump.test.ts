import { describe, expect, it, vi } from "vitest";

import type { FielderNow, RunnerNow } from "../contract";
import type { BatPhysics } from "./batPhysics";
import { anyNear, bump, headingOf, runnerSpot, sidestep, trunkOf } from "./bump";
import { distance, LEG, onPath } from "./field";

// Supply a fixed reply so this test measures how the engine handles it.
// The actual difference in pace is measured with Rapier in the integration suite.
type Solve = NonNullable<BatPhysics["jostle"]>;
const jostle = vi.fn<Solve>(
  (people): ReturnType<Solve> =>
    people.map(({ at }, i) => ({ by: 1 - i, at: [at[0], at[1]], velocity: [-2, -2] })),
);
const physics: Pick<BatPhysics, "jostle"> = { jostle };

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
  it("keeps a damaged body estimate out of the collision solver", () => {
    for (const invalid of [-179.31818181818184, 0, NaN, Infinity])
      expect(trunkOf({ weightKg: invalid, heightCm: invalid })).toEqual(trunkOf());
    expect(trunkOf({ weightKg: 87, softness: NaN })).toEqual(trunkOf({ weightKg: 87 }));
  });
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

  it.each([70, 115])("sends the runner's actual mass of %i kg to the solver", (weightKg) => {
    jostle.mockClear();
    meet(weightKg);
    expect(jostle).toHaveBeenCalledTimes(1);
    expect(jostle.mock.calls[0]![0]).toMatchObject([{ mass: 84 }, { mass: weightKg }]);
  });

  it("passes the measured approach and the shorter time to plant, even when the runner finishes still", () => {
    const before = 2 * LEG - 0.08;
    const r = { ...runner(2 * LEG), pace: 0 };
    const start = onPath(before);
    const f = beside(before, 0.2);
    jostle.mockClear();
    bump(
      physics,
      [
        { who: f, trunk: trunkOf() },
        { who: r, trunk: trunkOf(), before, start, plantAt: 0.5 },
      ],
      () => true,
    );
    expect(jostle).toHaveBeenCalledOnce();
    const input = jostle.mock.calls[0]![0][1]!;
    expect(input.at).toEqual(start);
    expect(input.plant).toBeCloseTo(0.01, 8);
    expect(Math.hypot(...input.velocity)).toBeCloseTo(8, 8);
    expect(r.along).toBe(2 * LEG);
  });
  it.each([true, false])(
    "keeps one forward velocity through first (measured start: %s)",
    (measured) => {
      const before = LEG - 0.4;
      const r = { ...runner(before + 0.16), from: 0 as const };
      const start = onPath(before);
      const f = beside(before, 0);
      const [ux, uz] = headingOf(before);
      const solve = vi.fn<Solve>(
        (): ReturnType<Solve> => [
          { at: [f.x, f.z], velocity: [0, 0], by: 1 },
          { at: [...onPath(before + 0.14)], velocity: [6 * ux, 6 * uz], by: 0 },
        ],
      );
      bump(
        { jostle: solve },
        [
          { who: f, trunk: trunkOf() },
          { who: r, trunk: trunkOf(), before, ...(measured && { start }) },
        ],
        () => true,
      );
      const input = solve.mock.calls[0]![0][1]!;
      expect(input.plant).toBeUndefined();
      expect(distance(input.at, start)).toBeLessThan(1e-8);
      expect(Math.hypot(...input.velocity)).toBeCloseTo(8, 8);
      expect(r.touched).toBe(1);
      expect(r.along).toBeCloseTo(before + 0.16, 8);
      expect(distance(runnerSpot(r), onPath(before + 0.14))).toBeLessThan(1e-8);
      expect(r.pace).toBeCloseTo(6, 8);
      expect(Math.hypot(r.aside!.vx, r.aside!.vz)).toBeLessThan(1e-8);
    },
  );

  it.each([1.8, 2])(
    "keeps a retreat from %f legs on the path back to first after a shove",
    (legs) => {
      const before = legs * LEG;
      const r = { ...runner(before - 0.12), mustReturn: true, touched: 2 as const, pace: -6 };
      const homeward = onPath(before - 0.118);
      const f = beside(before, 0.1);
      const solve: Pick<BatPhysics, "jostle"> = {
        jostle: () => [
          { at: [f.x, f.z], velocity: [0, 0], by: 1 },
          { at: [...homeward], velocity: [3, 3], by: 0 },
        ],
      };
      bump(
        solve,
        [
          { who: f, trunk: trunkOf() },
          { who: r, trunk: trunkOf(), before },
        ],
        () => false,
      );
      expect(r.along).toBeCloseTo(before - 0.118, 7);
      expect(r.pace).toBeCloseTo(-3 * Math.SQRT2, 7);
      expect(Math.hypot(r.aside!.vx, r.aside!.vz)).toBeLessThan(1e-7);
      expect(r.aside!.x).toBeCloseTo(0, 7);
      expect(r.aside!.z).toBeCloseTo(0, 7);
      expect(r.touched).toBe(2);
      expect(r.mustReturn).toBe(true);
    },
  );
  it("nothing happens to those who don't touch", () => {
    const [r, f] = [runner(), beside(35.35, 0.6)];
    const people = [
      { who: f, trunk: trunkOf() },
      { who: r, trunk: trunkOf(), before: 34.84 },
    ];
    jostle.mockClear();
    expect(bump(physics, people, () => false)).toEqual([]);
    expect(jostle).not.toHaveBeenCalled();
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

describe("a chain of contacts", () => {
  it("checks both ground axes in the broad phase, including later pairs", () => {
    expect(anyNear([])).toBe(false);
    expect(
      anyNear([
        [0, 0],
        [0, 2],
        [2, 2],
      ]),
    ).toBe(false);
    expect(
      anyNear([
        [0, 0],
        [5, 2],
        [6.5, 3.5],
      ]),
    ).toBe(true);
  });

  const three = () =>
    [0, 8, 0.37, 0.74].map((x, i) => ({
      who: { ...fielder(x, 0), id: `f${i}` },
      trunk: trunkOf(),
    }));

  it("maps the direct partner through a group that skips a distant fielder", () => {
    const people = three();
    const chain: Pick<BatPhysics, "jostle"> = {
      jostle: (players) =>
        players.map(({ at }, i) => ({
          at: [...at],
          velocity: [[-3, 1, 2][i]!, 0],
          by: [1, 0, 1][i]!,
        })),
    };
    const hit = bump(chain, people, () => false);
    expect(hit.map(({ who, by }) => [who.id, by])).toEqual([
      ["f0", "f2"],
      ["f2", "f0"],
      ["f3", "f2"],
    ]);
    expect(people[1]!.who.vx).toBe(0);
  });

  it("counts the player's blow even when the wall takes up his neighbour's speed", () => {
    const pair = [0, 0.37].map((x, i) => ({
      who: { ...fielder(x, -121.52), id: `f${i}` },
      trunk: trunkOf(),
    }));
    const pinned: Pick<BatPhysics, "jostle"> = {
      jostle: (players) =>
        players.map(({ at, wall }, i) => {
          expect(wall).toBeDefined();
          return { at: [...at], by: 1 - i, velocity: [0, 0], push: [0, i === 0 ? -5 : 5] };
        }),
    };
    const hits = bump(pinned, pair, () => false);
    expect(hits.map(({ by, change }) => [by, change])).toEqual([
      ["f1", 5],
      ["f0", 5],
    ]);
    expect(pair[0]!.who.vz).toBe(0);
    expect(pair[1]!.who.z).toBeGreaterThan(-121.52);
  });

  it("keeps the engine path when there was no contact, even with solver rounding", () => {
    const people = three();
    const noTouch: Pick<BatPhysics, "jostle"> = {
      jostle: (players) => players.map(() => ({ at: [0, 0], velocity: [1e-8, 0], by: null })),
    };
    expect(bump(noTouch, people, () => false)).toEqual([]);
    expect(people).toEqual(three());
    expect(bump({}, people, () => false)).toEqual([]);
  });
});
