import { describe, expect, it } from "vitest";

import type { BallPath } from "../contract";
import { diceFor } from "../random";
import type { PlayFact } from "../referee";
import { createGame } from "../steps";
import { handsOf, startPlay, stepPlay } from "../steps/play";
import { hitBall, testSetup } from "../testing";
import { fielderBrain } from "./field";
import { runnerBrain } from "./run";
import type { FieldView } from "./view";
import { readPlay } from "./view";

const { play } = hitBall(
  testSetup(17),
  { speed: 38, angle: 32, spray: 0 },
  { on: [true, false, false] },
);

const path = (side: number): BallPath => ({
  startTick: 0,
  points: [
    [0, 0, 1, 0],
    [5, 0, 2.65, -3],
    [10, 0, 4.22, -5.94],
    [15, 0.1 * side, 5.71, -8.82],
    [100, 10 * side, 15, -52],
    [175, 25 * side, 0, -88],
    [220, 30 * side, 0, -96],
  ],
  lands: side === 1 ? 175 : 180,
  leaves: side === 1 ? null : { tick: 199, how: "bounce" },
  spins: [[0, 90, side * 100, 0]],
});
const decisions = (
  path: BallPath,
  tick: number,
  mode: "batted" | "loose" | "thrown" = "batted",
) => {
  const view: FieldView = {
    physical: true,
    dares: 0,
    tick,
    outs: 0,
    caught: false,
    throws: 0,
    going: null,
    bunt: false,
    forced: {},
    intents: {},
    fielders: play.fielders,
    runners: play.runners,
    ball: mode === "thrown" ? { mode, path, to: 1 } : { mode, path },
  };
  const read = readPlay(view);
  return {
    chaser: read.chaser,
    meetAt: read.meetAt,
    meetIn: read.meetIn,
    backupAt: read.backupAt,
    estimates: [1, 2, 3, 4].map((b) => read.ballTo(b as 1 | 2 | 3 | 4)),
    projection: read.ball,
    cover: read.cover,
    relay: read.relay,
    air: read.inAir,
    shortBy: read.shortBy,
    stretch: read.stretch,
    field: view.fielders.map((f) => fielderBrain(view, read, f.id)),
    runners: view.runners.map((r) => runnerBrain(view, read, r.id)),
  };
};

describe("the ball the defense sees", () => {
  it("a late read can leave the right fielder diving in vain", () => {
    const replay = (speed: number, angle: number) => {
      const fresh = createGame(testSetup(3002, { spread: 8 }));
      const game = { ...fresh, now: { ...fresh.now, inning: 3, pitchNo: 31 } };
      const rolls = diceFor(game.setup.seed, game.now.pitchNo);
      const play = startPlay(
        game,
        rolls,
        {
          start: "contact",
          flight: 0.42,
          going: null,
          batterRuns: true,
          bunt: false,
          away: null,
          outs: [],
          launch: {
            speed,
            angle,
            spray: 9.51,
            spin: [224.76, -133.87, -202.43],
            origin: [-0.0573, 0.5018, -0.3299],
          },
        },
        true,
      );
      const hands = handsOf(game, true);
      const events: PlayFact[] = [];
      while (!stepPlay(play, hands, rolls, events, undefined, true));
      return { play, events };
    };
    const divesInVain = ({ play, events }: ReturnType<typeof replay>) => {
      const rf = play.fielders.find((f) => f.spot === "RF")!.id;
      const dive = events.findIndex((e) => e.type === "chose" && e.what === "dive" && e.by === rf);
      const miss = events.findIndex((e) => e.type === "missed" && e.how === "dive" && e.by === rf);
      return dive >= 0 && miss > dive;
    };
    // Which ball just gets away depends on every number about fielders, so look for one.
    const balls = [43, 43.5, 44, 44.5, 45, 45.5].flatMap((speed) =>
      [14, 14.35, 14.7, 15, 15.35, 15.7, 16, 16.35, 16.7].map((angle) => [speed, angle] as const),
    );
    const found = balls.find(([speed, angle]) => divesInVain(replay(speed, angle)));
    expect(found).toBeDefined();
    expect(replay(...found!).events).toEqual(replay(...found!).events);
  });
  it.each(["batted", "thrown", "loose"] as const)(
    "hides the future of a %s ball through the last common sample",
    (mode) => {
      for (const tick of [0, 5, 10])
        expect(decisions(path(-1), tick, mode)).toEqual(decisions(path(1), tick, mode));
    },
  );
  it("a runner changes his read before a deep drive actually drops", () => {
    const game = createGame(testSetup(3001, { spread: 8 }));
    game.now = { ...game.now, inning: 3, pitchNo: 153 };
    const { teams, batting } = game.now;
    const id = teams[batting].batting[3]!;
    game.now.bases = [
      { id, pitcher: teams[batting === 0 ? 1 : 0].fielders.P, earned: true },
      null,
      null,
    ];
    const rolls = diceFor(game.setup.seed, game.now.pitchNo);
    const live = startPlay(
      game,
      rolls,
      {
        start: "contact",
        flight: 0.42,
        going: null,
        batterRuns: true,
        bunt: false,
        away: null,
        outs: [],
        launch: {
          speed: 43.14,
          angle: 25.44,
          spray: 19.65,
          spin: [185.9, -183.26, 181.61],
          origin: [0.0162, 0.9006, -0.6238],
        },
      },
      true,
    );
    const hands = handsOf(game, true);
    const events: PlayFact[] = [];
    const choices: string[] = [];
    while (!stepPlay(live, hands, rolls, events, undefined, true)) {
      if (live.ball.mode !== "batted" || live.tick >= live.ball.path.lands) break;
      const choice = live.intents[id]?.do;
      if (choice && choice !== choices.at(-1)) choices.push(choice);
    }
    expect(live.caught).toBe(false);
    expect(choices).toEqual(["advance", "hold", "advance", "retreat"]);
  });
  it("corrects the route as the ball starts to bend", () => {
    const left = decisions(path(-1), 15);
    const right = decisions(path(1), 15);
    expect(left.meetAt[0]).toBeLessThan(0);
    expect(right.meetAt[0]).toBeGreaterThan(0);
    expect(left.field).not.toEqual(right.field);
  });
  it("waits for the carom before changing course", () => {
    const carom = (side: number): BallPath => ({
      ...path(side),
      lands: 10,
      points: [
        [0, 0, 1, -95],
        [5, 0, 0.5, -98],
        [10, 0, 0, -101],
        [15, side, 0.25, -103],
        [20, 2 * side, 0.4, -105],
        [100, 8 * side, 0, -110],
      ],
    });
    expect(decisions(carom(-1), 10)).toEqual(decisions(carom(1), 10));
    expect(decisions(carom(-1), 15).field).not.toEqual(decisions(carom(1), 15).field);
  });
});
