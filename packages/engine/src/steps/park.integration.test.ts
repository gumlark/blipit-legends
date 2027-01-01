import { expect, it } from "vitest";

import { advance, createGame, readySpots } from "../index";
import { roomAt } from "../physics";
import { diceFor } from "../random";
import { tickPlay } from "../referee";
import { testSetup } from "../testing/teams";
import { handsOf, startPlay } from "./play";

it("places and keeps the defence inside a short uneven wall while a batted ball flies", () => {
  const setup = testSetup(31);
  const park = {
    fence: [
      [-45, 74, 4],
      [0, 75, 4],
      [45, 80, 4],
    ],
  } as const;
  setup.weather = { park, celsius: 22, wind: [0, 0] };
  const game = advance(createGame(setup), { until: "phase" }).game;
  const spots = readySpots(game);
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
  for (const f of play.fielders) {
    expect([f.x, f.z]).toEqual(spots[f.spot]);
    expect(roomAt([f.x, f.z], park)).toBeGreaterThanOrEqual(0.39999);
  }
  const cf = play.fielders.find((f) => f.spot === "CF")!;
  cf.busyUntil = 0;
  cf.vz = -6;
  play.intents[cf.id] = { do: "go", to: [0, -120] };
  const hands = handsOf(game, true);
  for (let i = 0; i < 20; i++) {
    tickPlay(play, hands, dice, [], true);
    expect(roomAt([cf.x, cf.z], park)).toBeGreaterThanOrEqual(0.39999);
  }
});

it("keeps a fielder who stops for a throw out of the seats, in the park everybody knows too", () => {
  const game = advance(createGame(testSetup(31)), { until: "phase" }).game;
  const dice = diceFor(31, 1);
  const play = startPlay(
    game,
    dice,
    {
      start: "contact",
      launch: { speed: 39, angle: 30, spray: 40, spin: [100, 0, 0] },
      flight: 0.4,
      going: null,
      batterRuns: true,
      bunt: false,
      away: null,
      outs: [],
    },
    true,
  );
  const rf = play.fielders.find((f) => f.spot === "RF")!;
  // Flat out toward the seats beside right field, with the ball in his glove, and about to throw.
  Object.assign(rf, { x: 66, z: -62, vx: 7, vz: 2, busyUntil: 200 });
  while (roomAt([rf.x, rf.z]) > 1.5) rf.x += 0.1;
  const hands = handsOf(game, true);
  for (let i = 0; i < 40; i++) {
    tickPlay(play, hands, dice, [], true);
    expect(roomAt([rf.x, rf.z])).toBeGreaterThan(0);
  }
});
