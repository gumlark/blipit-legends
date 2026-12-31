import { jostle } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { beforeAll, expect, it } from "vitest";

import { advance, createGame } from "../index";
import { roomAt } from "../physics";
import { diceFor } from "../random";
import { type PlayFact, tickPlay } from "../referee";
import { testSetup } from "../testing/teams";
import { handsOf, startPlay } from "./play";

beforeAll(async () => {
  await R.init();
});

const collision = (tracks: boolean) => {
  const setup = testSetup(31, { tracks });
  const park = {
    fence: [
      [-45, 80, 4],
      [0, 75, 4],
      [45, 80, 4],
    ],
  } as const;
  setup.weather = { park, celsius: 22, wind: [0, 0] };
  const game = advance(createGame(setup), { until: "phase" }).game;
  const dice = diceFor(31, 1);
  const play = startPlay(
    game,
    dice,
    {
      start: "contact",
      launch: { speed: 39, angle: 30, spray: 0, spin: [100, 0, 0] },
      flight: 0.4,
      going: null,
      batterRuns: true,
      bunt: false,
      away: null,
      outs: [],
    },
    true,
  );
  const hands = handsOf(game, true);
  hands.physics = {
    jostle: (people, seconds) => jostle(R, people, seconds),
    sweepSphereCapsule: () => {
      throw Error("unexpected bat contact");
    },
  };
  expect(Boolean(play.track)).toBe(tracks);
  // A fly still in the air. Isolate a hard shove without a new chase intent.
  const cf = play.fielders.find((f) => f.spot === "CF")!;
  const lf = play.fielders.find((f) => f.spot === "LF")!;
  Object.assign(cf, { x: 0, z: -74.6, vx: 0, vz: 0, busyUntil: 100 });
  Object.assign(lf, { x: 0, z: -74.17, vx: 0, vz: -7, busyUntil: 100 });
  const facts: PlayFact[] = [];
  const path = [];
  // Stay through all six ticks over which the umpire counts one blow.
  for (let i = 0; i < 6; i++) {
    tickPlay(play, hands, dice, facts, true);
    const gap = Math.hypot(cf.x - lf.x, cf.z - lf.z);
    expect(roomAt([cf.x, cf.z], park)).toBeGreaterThanOrEqual(0.39999);
    // Two 155 mm cores, allowing 1 mm for solver contact error.
    expect(gap).toBeGreaterThanOrEqual(0.309);
    path.push([cf.x, cf.z, lf.x, lf.z, cf.vx, cf.vz, lf.vx, lf.vz]);
  }
  const falls = facts.filter((f) => f.type === "fell");
  expect(falls).toHaveLength(2);
  expect(falls).toContainEqual(expect.objectContaining({ who: cf.id, by: lf.id, tick: 1 }));
  expect(falls).toContainEqual(expect.objectContaining({ who: lf.id, by: cf.id, tick: 1 }));
  return { path, falls };
};

it("keeps both fielders inside the fence through a collision with the same falls watched or skipped", () => {
  expect(collision(true)).toEqual(collision(false));
});
