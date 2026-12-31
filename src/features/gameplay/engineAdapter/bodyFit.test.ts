import type { BatPhysics, BodyResponse } from "@blipit/engine";
import { expect, it, vi } from "vitest";

import { prepareBodies, profiles } from "./physics";

/** What the solver would say of a body. Its numbers only have to be passed on. */
const body = { rig: { run: [] }, stop: 1.5 } as unknown as BodyResponse;
const none = {} as BatPhysics;

it("yields between expensive players, skips absent measurements and stops after navigation", async () => {
  const calls: number[] = [];
  let live = true,
    elapsed = 0,
    yields = 0;
  await prepareBodies(
    {
      ...none,
      bodyFor(fit) {
        calls.push(fit.heightCm!);
        elapsed += 10;
        return body;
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

it("keeps the league's support values after the corresponding clips are evicted", () => {
  const reference = body;
  const solve = vi.fn(() => reference);
  const lookup = profiles(solve);
  const players = Array.from({ length: 200 }, (_, i) => ({ weightKg: 70 + i / 10 }));
  const found = players.map(lookup);
  expect(solve).toHaveBeenCalledTimes(200);
  for (const player of players) expect(lookup(player).stop).toBe(reference.stop);
  expect(solve).toHaveBeenCalledTimes(200);

  // A camera needs poses again. The first read rebuilds the missing frames.
  expect(found[0]!.rig).toBe(reference.rig);
  expect(lookup({ ...players[0] }).rig).toBe(reference.rig);
  expect(solve).toHaveBeenCalledTimes(201);
  // Even the small responses have a limit when cycling through many leagues.
  for (let i = 0; i < 2048; i++) lookup({ weightKg: 100 + i / 100 });
  expect(lookup(players[0]!).stop).toBe(reference.stop);
  expect(solve).toHaveBeenCalledTimes(2250);
});
