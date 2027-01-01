import { describe, expect, it } from "vitest";

import type { BallPath } from "../contract";
import { LEG, roundBag, TICKS } from "../physics";
import { diceFor } from "../random";
import type { PlayFact } from "../referee";
import { createGame } from "../steps";
import { handsOf, startPlay, stepPlay } from "../steps/play";
import { hitBall, testSetup } from "../testing";
import { fielderBrain } from "./field";
import { runnerBrain } from "./run";
import type { FieldView } from "./view";
import { readPlay, runnerTo } from "./view";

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
  it("trusts a throw to carry before anybody can see that it does", () => {
    // 36 m to first with backspin: as high at the bag as out of the hand.
    const first = LEG / Math.SQRT2;
    const from = [first - 25.5, -first - 25.5] as const;
    const thrown: BallPath = {
      startTick: 0,
      points: Array.from({ length: 11 }, (_, i): [number, number, number, number] => {
        const k = i / 10;
        return [i * 5, from[0] + 25.5 * k, 1.2 + 2 * k * (1 - k), from[1] + 25.5 * k];
      }),
      lands: 75,
      leaves: null,
      spins: [[0, -133, 0, 133]],
    };
    for (let tick = 1; tick < 10; tick++) {
      const ball = decisions(thrown, tick, "thrown").projection;
      const lands = "path" in ball ? ball.path.lands : 0;
      expect(lands).toBeGreaterThan(48);
      expect(lands).toBeLessThan(58);
    }
  });

  it("a late read can leave the right fielder diving in vain", () => {
    const replay = (speed: number, angle: number, until = Infinity) => {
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
      while (play.tick < until && !stepPlay(play, hands, rolls, events, undefined, true));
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
    const { events } = replay(...found!);
    expect(replay(...found!).events).toEqual(events);

    // Half a second before, he runs to a spot that isn't where the ball is going to be.
    const dive = events.find((e) => e.type === "chose" && e.what === "dive");
    if (dive?.type !== "chose") throw new Error("he has to dive");
    const { play } = replay(...found!, dive.tick - 25);
    if (play.ball.mode !== "batted") throw new Error("the ball has to be in the air");
    const meets = (physical: boolean, { spins, ...known }: BallPath) =>
      readPlay({
        ...{ physical, dares: 0, tick: play.tick, outs: 0, caught: false, throws: 0 },
        ...{ going: null, bunt: false, forced: {}, intents: {} },
        fielders: play.fielders,
        runners: play.runners,
        ball: { mode: "batted", path: physical ? { ...known, spins } : known },
      }).meetAt;
    const [thinks, truth] = [meets(true, play.ball.path), meets(false, play.ball.path)];
    expect(Math.hypot(thinks[0] - truth[0], thinks[1] - truth[1])).toBeGreaterThan(0.3);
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
    expect(choices).toEqual(["advance", "hold", "retreat", "advance", "retreat"]);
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

describe("the race to a bag", () => {
  const view = (change: Partial<FieldView> = {}): FieldView => ({
    ...{ physical: true, dares: 0, tick: 10, outs: 0, caught: false, throws: 0 },
    ...{ going: null, bunt: false, forced: {}, intents: {} },
    fielders: play.fielders,
    runners: play.runners,
    ball: { mode: "batted", path: path(1) },
    ...change,
  });

  it("sends the batter on to third when the throw will be a little late, sooner with one out", () => {
    const batter = {
      ...play.runners.find((r) => r.from === 0)!,
      ...{ touched: 2 as const, along: 2 * LEG },
    };
    const goes = (outs: number, spare: number) => {
      const now = view({ outs, runners: [batter], ball: { mode: "loose", path: path(1) } });
      const read = { ...readPlay(now), ballTo: () => runnerTo(now, batter, 3) + spare };
      return runnerBrain(now, read, batter.id).do === "advance";
    };
    expect([0.05, 0.15, 0.35].map((spare) => goes(1, spare))).toEqual([false, true, true]);
    expect([0.05, 0.15, 0.35].map((spare) => goes(0, spare))).toEqual([false, false, true]);
  });

  it("protects second against a close relay from right without calling back a committed runner", () => {
    const right = play.fielders.find((f) => f.spot === "RF")!;
    const fielders = play.fielders.map((f) => (f === right ? { ...f, x: 36, z: -76, arm: 38 } : f));
    const batter = {
      ...play.runners.find((r) => r.from === 0)!,
      touched: 2 as const,
      starts: 0,
      speed: 7.6,
      quick: 1,
    };
    // Two readings of the same play, 0.4 seconds and three metres apart.
    const readTurn = (outs: number, underway: boolean) => {
      const runner = {
        ...batter,
        along: 2 * LEG + (underway ? 3 : 0),
        pace: underway ? batter.speed : roundBag(batter.speed),
      };
      const now = view({
        tick: underway ? 120 : 100,
        outs,
        ball: { mode: "held", by: right.id, since: 100 },
        fielders,
        runners: [runner],
        intents: { [runner.id]: { do: "advance" } },
      });
      const read = readPlay(now);
      expect(read.relay?.id).toBe(fielders.find((f) => f.spot === "2B")!.id);
      const spare = read.ballTo(3) - runnerTo(now, runner, 3);
      expect(spare).toBeGreaterThan(0.05);
      expect(spare).toBeLessThan(0.1);
      return runnerBrain(now, read, runner.id).do;
    };
    expect(readTurn(1, false)).toBe("advance");
    for (const outs of [0, 2]) {
      expect(readTurn(outs, true)).toBe("advance");
      expect(readTurn(outs, false)).toBe("hold");
    }
  });

  describe("a throw from right to the cutoff man", () => {
    // A 42 m throw at 35 m/s. On tick 57 it is still 2.1 m from the receiver.
    const relay = play.fielders.find((f) => f.spot === "2B")!;
    const runner = play.runners.find((r) => r.from === 0)!;
    const flight = (height: number): BallPath => ({
      startTick: 0,
      points: Array.from(
        { length: 61 },
        (_, t) =>
          [
            t,
            18 + 0.42 * (60 - t),
            height + (2.5 * t * (60 - t)) / 2500,
            -68 - 0.56 * (60 - t),
          ] as const,
      ),
      lands: 80,
      arrives: 60,
      spins: [[0, 0, 0, 0]],
      leaves: null,
    });
    const read = (path: BallPath | null, busyUntil = 0) => {
      const tick = path ? 57 : 58;
      const batter = {
        ...runner,
        along: 2 * LEG + 6 + (7.5 * (tick - 58)) / TICKS,
        pace: 7.5,
        speed: 7.5,
        starts: 0,
        touched: 2 as const,
      };
      const now = view({
        tick,
        outs: 1,
        throws: 1,
        ball: path
          ? { mode: "thrown", path, to: relay.id }
          : { mode: "held", by: relay.id, since: tick },
        fielders: play.fielders.map((f) =>
          f === relay ? { ...f, x: 18, z: -68, busyUntil, arm: 34 } : f,
        ),
        runners: [batter],
        intents: { [runner.id]: { do: "advance" } },
      });
      const reading = readPlay(now);
      return { seconds: reading.ballTo(3), intent: runnerBrain(now, reading, runner.id).do };
    };

    it("sees the chest-high relay in time to turn back before the catch", () => {
      const before = read(flight(1.35));
      const caught = read(null);
      expect(caught.intent).toBe("retreat");
      expect(before.intent).toBe(caught.intent);
      expect(before.seconds).toBeGreaterThan(caught.seconds);
      expect(before.seconds - caught.seconds).toBeLessThanOrEqual(3 / TICKS);
    });

    it("does not count a throw over the glove or past a busy receiver", () => {
      const caught = read(null);
      expect(read(flight(3.35)).seconds).toBeGreaterThan(caught.seconds + 0.3);
      expect(read(flight(1.35), 65).seconds).toBeGreaterThan(caught.seconds + 0.3);
    });

    it("cannot see a later miss or read the actual future arrival time", () => {
      const arc = flight(1.35);
      const miss: BallPath = {
        ...arc,
        points: [...arc.points.slice(0, 58), [60, 21, 2.8, -67]],
        lands: 94,
        arrives: 86,
      };
      expect(read(miss)).toEqual(read(arc));
    });
  });

  it("counts the thrower's windup, which only starts once he has turned", () => {
    const inRight: BallPath = {
      ...{ startTick: 0, lands: 0, leaves: null },
      points: [
        [0, 35, 0.04, -85],
        [300, 35.1, 0.04, -85],
      ],
    };
    const reaches = (windup: number) => {
      const reference = { windup, kneeWindup: windup };
      const read = readPlay(view({ reference, ball: { mode: "batted", path: inRight } }));
      expect(play.fielders.find((f) => f.id === read.chaser)?.spot).toBe("RF");
      return read.ballTo(3);
    };
    expect(reaches(1) - reaches(0.6)).toBeCloseTo(0.4, 2);
  });
});
