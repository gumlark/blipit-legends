import { expect, it, vi } from "vitest";

import * as physics from "./physics";
import { currentMovement, loadGamePhysics, prepareBodies } from "./physics";

it("yields between expensive players, skips absent measurements and stops after navigation", async () => {
  const actual = await loadGamePhysics();
  const calls: number[] = [];
  let live = true,
    elapsed = 0,
    yields = 0;
  await prepareBodies(
    {
      ...actual,
      bodyFor(fit) {
        calls.push(fit.heightCm!);
        elapsed += 10;
        return actual.body!;
      },
    },
    [{ a: {}, b: { physical: { heightCm: 172 } }, c: { physical: { heightCm: 205 } } }],
    () => live,
    async () => {
      yields++;
      live = false;
    },
    () => elapsed,
  );
  expect(calls).toEqual([172]);
  expect(yields).toBe(1);
});

it("keeps the league's support values after the corresponding clips are evicted", async () => {
  const reference = (await loadGamePhysics()).body!;
  const solve = vi.fn(() => reference);
  const lookup = physics.profiles(solve);
  const players = Array.from({ length: 200 }, (_, i) => ({ weightKg: 70 + i / 10 }));
  const profiles = players.map(lookup);
  expect(solve).toHaveBeenCalledTimes(200);
  for (const player of players) expect(lookup(player).stop).toBe(reference.stop);
  expect(solve).toHaveBeenCalledTimes(200);

  // A camera needs poses again. The first read rebuilds the missing frames.
  expect(profiles[0]!.rig).toBe(reference.rig);
  expect(lookup({ ...players[0] }).rig).toBe(reference.rig);
  expect(solve).toHaveBeenCalledTimes(201);
  // Even the small responses have a limit when cycling through many leagues.
  for (let i = 0; i < 2048; i++) lookup({ weightKg: 100 + i / 100 });
  expect(lookup(players[0]!).stop).toBe(reference.stop);
  expect(solve).toHaveBeenCalledTimes(2250);
});

it("lets the game start while other players are waiting for their first solve", async () => {
  const { loadGameEngine } = await import("./session");
  await loadGamePhysics();
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const warm = vi.spyOn(physics, "prepareBodies").mockReturnValueOnce(pending);
  try {
    const ready = loadGameEngine({ rosters: [{}, {}], active: () => true });
    // Bound the failure path too. A blocked start would wait for the next task.
    const result = await Promise.race([
      ready,
      new Promise<null>((resolve) => setTimeout(resolve, 0, null)),
    ]);
    expect(warm).toHaveBeenCalledOnce();
    expect(result?.requiresPhysics).toBe(true);
  } finally {
    release();
    warm.mockRestore();
  }
});

it("fits a player by body dimensions and shares the actual solver result with the camera", async () => {
  const [a, b] = await Promise.all([loadGamePhysics(), loadGamePhysics()]);
  expect(a).toBe(b);
  const fit = { heightCm: 185, weightKg: 92, bulk: 0.7, softness: 0.1 };
  const athlete = a.bodyFor!(fit);
  expect(athlete).toBe(a.bodyFor!({ ...fit }));
  expect(athlete.rig).toBe(currentMovement(fit));
  expect(athlete.rig.massKg).toBeCloseTo(92 + 0.145 + 0.45);
  expect(athlete.windup).toBeGreaterThan(0.1);
  expect(athlete.kneeRatio).toBeLessThanOrEqual(1);
  for (const change of [{ heightCm: 200 }, { weightKg: 110 }, { bulk: 0.1 }, { softness: 0.75 }]) {
    const other = a.bodyFor!({ ...fit, ...change });
    expect(other.rig.run).not.toEqual(athlete.rig.run);
    expect(other.rig.field).not.toEqual(athlete.rig.field);
    expect(other.rig.throw).not.toEqual(athlete.rig.throw);
    expect(other.rig.slide).not.toEqual(athlete.rig.slide);
    expect([other.brace, other.drive, other.stop, other.landing]).not.toEqual([
      athlete.brace,
      athlete.drive,
      athlete.stop,
      athlete.landing,
    ]);
  }
  expect(a.bodyFor!({ heightCm: NaN, weightKg: Infinity })).toBe(a.body);
  expect(a.bodyFor!({ heightCm: 10, weightKg: 300 })).toBe(
    a.bodyFor!({ heightCm: 160, weightKg: 180 }),
  );
});
