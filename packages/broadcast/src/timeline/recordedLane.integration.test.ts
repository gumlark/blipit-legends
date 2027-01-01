import type { Track } from "@blipit/engine";
import { distance, type GroundPoint } from "@blipit/scene3d/field/geometry";
import { expect, it } from "vitest";

import { ActorDraft } from "./actorDraft";
import { runnersStepAround } from "./collide";
import { bagSpot } from "./fielding";
import { follow, wayOf } from "./followTrack";

it("keeps the recorded lane when a runner has already followed it off the baseline", () => {
  const a = bagSpot(0);
  const b = bagSpot(1);
  const length = distance(a, b);
  const [dx, dz] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const rows = Array.from({ length: 41 }, (_, i) => {
    const along = 5 + i * 0.4;
    const side = 0.8 * Math.sin((Math.PI * i) / 40);
    return [
      Math.round(100 * (a[0] + dx * along - dz * side)),
      Math.round(100 * (a[1] + dz * along + dx * side)),
      0,
      0,
      0,
    ];
  });
  const track: Track = { who: ["r"], every: 5, from: 0, rows };
  const way = wayOf(track, "r", 1);
  const runner = new ActorDraft(
    {
      role: "runner_1",
      team: 0,
      playerId: "r",
      side: "R",
      at: way[0].at,
      yaw: 0,
      equipment: { glove: "none", head: "helmet" },
      idle: "stand",
    },
    { height: 1, heavy: 0, lean: 0, power: 0 },
  );
  follow(runner, way, { from: 1 });
  const middle = (): GroundPoint => runner.where(3).at;
  const before = middle();
  const lateral = ([x, z]: GroundPoint) => (z - a[1]) * dx - (x - a[0]) * dz;
  expect(lateral(before)).toBeCloseTo(0.8, 1);
  runnersStepAround({ actors: new Map([["runner_1", runner]]) }, track, 1);
  expect(middle()).toEqual(before);
});

it("keeps a short sidestep when following the recording installed no run", () => {
  // A step away from the home-to-first line and back, never even a metre away.
  const track: Track = {
    who: ["r"],
    every: 25,
    from: 0,
    rows: [
      [1000, -1000, 0, 0, 0],
      [1050, -950, 0, 0, 0],
      [1000, -1000, 0, 0, 0],
    ],
  };
  const runner = new ActorDraft(
    {
      role: "batter",
      team: 0,
      playerId: "r",
      side: "R",
      at: [10, -10],
      yaw: 0,
      equipment: { glove: "none", head: "helmet" },
      idle: "stand",
    },
    { height: 1, heavy: 0, lean: 0, power: 0 },
  );
  follow(runner, wayOf(track, "r", 1), { from: 1, until: 2 });
  expect(runner.where(1.5).at).toEqual([10, -10]);
  runnersStepAround({ actors: new Map([["batter", runner]]) }, track, 1);
  expect(distance(runner.where(1.5).at, [10.5, -9.5])).toBeLessThan(0.001);
  expect(distance(runner.where(2).at, [10, -10])).toBeLessThan(0.001);
});
