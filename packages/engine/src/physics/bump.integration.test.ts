import { jostle } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { beforeAll, expect, it } from "vitest";

import type { FielderNow, RunnerNow } from "../contract";
import { bump, headingOf, trunkOf } from "./bump";
import { LEG, onPath } from "./field";

beforeAll(async () => {
  await R.init();
});

// Both pairs start and finish outside the combined 40 cm width. Only the
// first pair overlaps between the two sampled positions of the tick.
it.each([0.38, 0.42])("uses the swept approach for fielders passing %f m apart", (gap) => {
  const fielder = (id: string, x: number, z: number, vx: number): FielderNow => ({
    id,
    spot: id === "L" ? "LF" : "CF",
    x,
    z,
    vx,
    vz: 0,
    speed: 8,
    arm: 34,
    ran: 0,
    busyUntil: 0,
    lunge: null,
  });
  const trunk = { core: 0.17, soft: 0.03, mass: 84 };
  const left = fielder("L", 0.08, -40, 8);
  const right = fielder("R", -0.08, -40 - gap, -8);
  const hits = bump(
    { jostle: (people, seconds) => jostle(R, people, seconds) },
    [
      { who: left, trunk },
      { who: right, trunk },
    ],
    () => false,
  );
  if (gap < 0.4) {
    expect(hits.map(({ who, by }) => [who.id, by])).toEqual([
      ["L", "R"],
      ["R", "L"],
    ]);
    expect(left.vz).toBeGreaterThan(0);
    expect(right.vz).toBeLessThan(0);
  } else {
    expect(hits).toEqual([]);
    expect([left.x, left.vx, left.vz, right.x, right.vx, right.vz]).toEqual([
      0.08, 8, 0, -0.08, -8, 0,
    ]);
  }
});

it.each([0.11, 0.16])("checks a %f m stride before a plant", (stride) => {
  for (const gap of [0.397, 0.401]) {
    const before = 2 * LEG - stride;
    const [x, z] = onPath(before + stride / 2);
    const [ux, uz] = headingOf(before);
    const f: FielderNow = {
      id: "SS",
      spot: "SS",
      x: x - uz * gap,
      z: z + ux * gap,
      vx: 0,
      vz: 0,
      speed: 8,
      arm: 34,
      ran: 0,
      busyUntil: 0,
      lunge: null,
    };
    const r: RunnerNow = {
      id: "R",
      from: 1,
      touched: 1,
      along: 2 * LEG,
      pace: 8,
      speed: 8,
      starts: 0,
      mustReturn: false,
      done: null,
    };
    const arriving = {
      who: r,
      trunk: trunkOf(),
      before,
      start: onPath(before),
      plantAt: (stride / 8) * 50,
    };
    const hits = bump(
      { jostle: (people, seconds) => jostle(R, people, seconds) },
      [{ who: f, trunk: trunkOf() }, arriving],
      () => true,
    );
    expect(hits.map((h) => h.who.id)).toEqual(gap < 0.4 ? ["SS", "R"] : []);
    expect(r.along).toBe(2 * LEG);
    if (gap < 0.4) {
      expect(Math.hypot(f.vx, f.vz)).toBeGreaterThan(0);
      expect(r.aside!.vx).toBeCloseTo(-f.vx, 4);
      expect(r.aside!.vz).toBeCloseTo(-f.vz, 4);
    } else expect(r.aside).toBeUndefined();
  }
});

it.each([0.397, 0.401])("moves through first past a fielder %f m to the side", (gap) => {
  const before = LEG - 0.4;
  const [x, z] = onPath(before + 0.08);
  const [ux, uz] = headingOf(before);
  const f: FielderNow = {
    id: "1B",
    spot: "1B",
    x: x - uz * gap,
    z: z + ux * gap,
    vx: 0,
    vz: 0,
    speed: 8,
    arm: 34,
    ran: 0,
    busyUntil: 0,
    lunge: null,
  };
  const r: RunnerNow = {
    id: "B",
    from: 0,
    touched: 1,
    along: before + 0.16,
    pace: 8,
    speed: 8,
    starts: 0,
    mustReturn: false,
    done: null,
  };
  const hits = bump(
    { jostle: (people, seconds) => jostle(R, people, seconds) },
    [
      { who: f, trunk: trunkOf() },
      { who: r, trunk: trunkOf(), before, start: onPath(before) },
    ],
    () => true,
  );
  expect(hits.map((h) => h.who.id)).toEqual(gap < 0.4 ? ["1B", "B"] : []);
  expect(r.touched).toBe(1);
  expect(r.along).toBeCloseTo(before + 0.16, 8);
  if (gap < 0.4) {
    expect(Math.hypot(f.vx, f.vz)).toBeGreaterThan(0);
    expect(r.pace + f.vx * ux + f.vz * uz).toBeCloseTo(8, 4);
    expect(r.aside!.vx * ux + r.aside!.vz * uz).toBeCloseTo(0, 5);
  } else expect(r.aside).toBeUndefined();
});

// A wider runner starts compressing the soft layer sooner. Compare the first
// engine tick at equal width, and both natural builds through separation.
it.each(["mass only", "mass and width"])("the heavy runner loses less speed with %s", (which) => {
  const meet = (weightKg: number) => {
    const [x, z] = onPath(35.35);
    const f: FielderNow = {
      id: "SS",
      spot: "SS",
      speed: 8,
      arm: 34,
      x,
      z,
      vx: 0,
      vz: 0,
      ran: 0,
      busyUntil: 0,
      lunge: null,
    };
    const r: RunnerNow = {
      id: "R",
      from: 1,
      touched: 1,
      along: 35,
      pace: 8,
      speed: 8,
      starts: 0,
      mustReturn: false,
      done: null,
    };
    const trunk = which === "mass only" ? { ...trunkOf(), mass: weightKg } : trunkOf({ weightKg });
    let exitSpeed = 0;
    const hits = bump(
      {
        jostle: (people, seconds) => {
          const [defender, runner] = jostle(R, people, 0.3);
          const separation = Math.hypot(
            runner!.at[0] - defender!.at[0],
            runner!.at[1] - defender!.at[1],
          );
          const other = people[0]!;
          expect(separation).toBeGreaterThan(trunk.core + trunk.soft + other.core + other.soft);
          exitSpeed = Math.hypot(...runner!.velocity);
          return jostle(R, people, seconds);
        },
      },
      [
        { who: f, trunk: trunkOf() },
        { who: r, trunk, before: 34.84 },
      ],
      () => false,
    );
    expect(hits.map(({ who, by }) => [who.id, by])).toEqual([
      ["SS", "R"],
      ["R", "SS"],
    ]);
    expect(r.pace).toBeLessThan(8);
    expect(exitSpeed).toBeLessThan(8);
    return { pace: r.pace, exitSpeed };
  };
  const heavy = meet(115);
  const light = meet(70);
  if (which === "mass only") expect(heavy.pace).toBeGreaterThan(light.pace);
  expect(heavy.exitSpeed).toBeGreaterThan(light.exitSpeed);
});

it("includes a stationary neighbour reached by a secondary impact", () => {
  const trio = [0.08, 0.44, 0.840001].map((x, i) => ({
    who: {
      id: "f" + i,
      spot: "LF" as const,
      x,
      z: -50,
      vx: i === 0 ? 8 : 0,
      vz: 0,
      speed: 8,
      arm: 34,
      ran: 0,
      busyUntil: 0,
      lunge: null,
    },
    trunk: { core: 0.17, soft: 0.03, mass: 84 },
  }));
  const hits = bump({ jostle: (people, seconds) => jostle(R, people, seconds) }, trio, () => false);
  expect(hits.some((h) => h.who.id === "f2" && h.by === "f1")).toBe(true);
  expect(trio[2]!.who.vx).toBeGreaterThan(0);
});
