import { jostle } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { beforeAll, expect, it } from "vitest";

import type { FielderNow, RunnerNow } from "../contract";
import { bump, trunkOf } from "./bump";
import { onPath } from "./field";

beforeAll(async () => {
  await R.init();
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
