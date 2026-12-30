import { describe, expect, it } from "vitest";

import { PI } from "../math";
import { armSpeed, fieldSpeed, firstStep, onField, runSpeed } from "../people";
import {
  ballAt,
  type BatPhysics,
  FORCED_THROWS,
  forcedThrowOf,
  loosePath,
  thrownPath,
} from "../physics";
import { TYPICAL_SPEED } from "../physics/pitch";
import { gripSpeed } from "../physics/pitchStyle";
import { adjustThrow } from "../physics/throwFlight";
import { diceFor } from "../random";
import { testSetup } from "../testing";
import { createGame } from "./advance";
import { atThePlate, deliver } from "./pitch";
import { handsOf, startPlay } from "./play";
import { pitcherNow, startWork } from "./work";

const gameWith = (condition?: number) => {
  const game = createGame(testSetup(8, { spread: 0 }));
  game.now.batting = 0;
  for (const team of game.setup.teams)
    for (const player of Object.values(team.players)) player.condition = condition;
  return game;
};

const field = (condition?: number, physical = true, turns = 0, stamina = 0, pitches = 0) => {
  const game = gameWith(condition);
  for (const side of [0, 1] as const) {
    const team = game.now.teams[side];
    team.pitches = pitches;
    for (const player of Object.values(game.setup.teams[side].players)) {
      player.ratings.stamina = stamina;
      team.turns[player.id] = turns;
    }
  }
  const play = startPlay(
    game,
    diceFor(8, 0),
    {
      start: "contact",
      launch: { speed: 35, angle: 10, spray: 0 },
      flight: 0.4,
      going: null,
      batterRuns: true,
      bunt: false,
      away: null,
      outs: [],
    },
    physical,
  );
  const hands = handsOf(game, physical);
  const ss = play.fielders.find((f) => f.spot === "SS")!;
  return { play, hands, ss };
};

describe("the air around a field throw", () => {
  const throwAt = (along: number, across: number, celsius = 22.2) => {
    const path = thrownPath([0, -67], [0, -7], 34, 0, 4, {
      weather: { wind: [across, along], celsius },
    });
    return { path, arrival: ballAt(path, 4 + path.lands) };
  };
  it("starts from the existing still-air time and moves arrival in the wind direction", () => {
    const calm = throwAt(0, 0);
    expect(calm.path).toEqual(thrownPath([0, -67], [0, -7], 34, 0, 4));
    const head = throwAt(-8, 0),
      tail = throwAt(8, 0);
    expect(head.path.lands).toBeGreaterThan(calm.path.lands);
    expect(tail.path.lands).toBeLessThan(calm.path.lands);
    for (const throw_ of [head, tail]) {
      expect(throw_.arrival.z).toBeCloseTo(-7, 3);
      expect(throw_.arrival.height).toBe(0);
      expect(Math.abs(throw_.path.lands / calm.path.lands - 1)).toBeLessThan(0.1);
    }
    expect(throwAt(0, 0, 35).path.lands).toBeLessThan(throwAt(0, 0, 5).path.lands);
  });
  it("drifts in a crosswind even when the thrower picked the same bag", () => {
    const right = throwAt(0, 8),
      left = throwAt(0, -8);
    expect(right.arrival.x).toBeGreaterThan(0.05);
    expect(left.arrival.x).toBe(-right.arrival.x);
    expect(left.path.lands).toBe(right.path.lands);
    expect(throwAt(0, 8)).toEqual(right);
    expect(right.path.points.every((p, i) => !i || p[0] > right.path.points[i - 1]![0])).toBe(true);
  });
  it("stops a missed target and a loose ball at the configured wall", () => {
    const park = {
      fence: [
        [-45, 70, 3],
        [45, 70, 3],
      ],
    } as const;
    const weather = { park, wind: [0, 0] as const, celsius: 22.2 };
    const wall = thrownPath([0, -7], [0, -67], 34, 0, 4, { weather });
    const empty = thrownPath([0, -7], [0, -67], 34, 0, 4);
    const roll = loosePath(PI, 9, 4, [0, -65], park);
    for (const path of [wall, roll]) {
      const z = path.points.at(-1)![3];
      expect(z).toBeGreaterThan(-70);
      expect(z).toBeLessThan(-69);
    }
    expect(empty.points.at(-1)![3]).toBeLessThan(-70);
  });
  it("keeps the wall contact and lets a wind-blown throw drop to a playable height", () => {
    const fence = [
      [-45, 70, 3],
      [45, 70, 3],
    ] as const;
    const path = adjustThrow(
      {
        startTick: 0,
        points: [
          [0, 0, 1.2, -10],
          [50, 0, 4, -43],
          [90, 0, 2, -70],
          [95, 0, 0, -73],
        ],
        lands: 95,
        leaves: null,
      },
      { wind: [8, 0], celsius: 22.2, park: { fence } },
      [0, -1],
      33,
      50,
    );
    const hit = ballAt(path, path.lands);
    expect(hit.height).toBeGreaterThan(0);
    expect(Math.sqrt(hit.x * hit.x + hit.z * hit.z)).toBeCloseTo(70, 4);
    expect(ballAt(path, path.lands + 100).height).toBe(0);
    expect(path.points.at(-1)![0]).toBeGreaterThan(path.lands);
  });
  it("uses weather from setup only for a physical throw", () => {
    const game = gameWith(1);
    game.setup.weather = { wind: [3, -2], celsius: 20 };
    expect(handsOf(game, true).weather).toEqual(game.setup.weather);
    expect(handsOf(game).weather).toBeUndefined();
  });
});

describe("the condition of the players in the physical game", () => {
  it("leaves the ordinary game and a rested player's rates unchanged", () => {
    const usual = field(1, false);
    expect(field(0, false)).toEqual(usual);
    expect(field(1)).toEqual(usual);
    expect(field()).toEqual(usual);
    expect(field(1.5)).toEqual(usual);
    expect(field(-1)).toEqual(field(0));
  });
  it("takes at most four rating points off legs and glove without spending condition twice", () => {
    const game = gameWith(0);
    const ss = game.setup.teams[1].players[game.now.teams[1].fielders.SS]!;
    const view = onField(ss, true);
    expect(view.ratings).toEqual({ ...ss.ratings, speed: -4, fielding: -4 });
    expect(ss.ratings).toMatchObject({ speed: 0, fielding: 0 });
    expect(onField(ss, true)).toEqual(view);
    expect(firstStep(view, "SS")).toBeGreaterThan(firstStep(ss, "SS"));
    expect(armSpeed(view, "SS")).toBeLessThan(armSpeed(ss, "SS"));
    expect(runSpeed(view)).toBeLessThan(runSpeed(ss));
    expect(fieldSpeed(view)).toBeLessThan(fieldSpeed(ss));
    const slow = { ...ss, ratings: { ...ss.ratings, speed: -19, fielding: -20 } };
    expect(onField(slow, true).ratings).toMatchObject({ speed: -20, fielding: -20 });
  });
  it("uses actual turns and stamina for rested position players, with a single cap", () => {
    const early = field(undefined, true, 3),
      late = field(undefined, true, 5),
      deep = field(undefined, true, 15);
    expect(early).toEqual(field(undefined));
    expect(late.ss.arm).toBeLessThan(early.ss.arm);
    expect(late.play.runners[0]!.speed).toBeLessThan(early.play.runners[0]!.speed);
    expect(late.hands.wild[late.ss.id]!).toBeGreaterThan(early.hands.wild[early.ss.id]!);
    expect(field(undefined, true, 5, 8)).toEqual(early);
    expect(field(undefined, true, 3, -8).ss.arm).toBeLessThan(early.ss.arm);
    expect(deep).toEqual(field(0, true, 15));
    expect(field(0.5, true, 5)).toEqual(field(0.5, true, 0));
    expect(field(0, false, 15)).toEqual(field(1, false, 0));
  });
  it("uses the active pitcher’s workload even with no batting turns", () => {
    const fresh = field(1),
      late = field(1, true, 0, 0, 115);
    const arm = (p: typeof fresh) => p.play.fielders.find((f) => f.spot === "P")!.arm;
    expect(arm(late)).toBeLessThan(arm(fresh));
    expect(late.ss).toEqual(fresh.ss);
  });
  it("feeds the existing runner, fielder and throwing curves once", () => {
    const well = field(1),
      some = field(0.5),
      worn = field(0);
    const id = well.ss.id;
    expect(worn.play.runners[0]!.speed).toBeLessThan(well.play.runners[0]!.speed);
    expect(worn.ss.speed).toBeLessThan(well.ss.speed);
    expect(worn.ss.arm).toBeLessThan(some.ss.arm);
    expect(some.ss.arm).toBeLessThan(well.ss.arm);
    expect(worn.ss.arm).toBeCloseTo(35.4 * (1 - 0.003 * 4 * 0.62), 9);
    expect(worn.hands.wild[id]!).toBeGreaterThan(some.hands.wild[id]!);
    expect(some.hands.wild[id]!).toBeGreaterThan(well.hands.wild[id]!);
    expect(worn.hands.drop[id]!).toBeGreaterThan(well.hands.drop[id]!);
    expect(worn.hands.hard[id]!).toBeGreaterThan(well.hands.hard[id]!);
  });
  it("threads the physical option through delivery and a live steal after restoring a pitch", () => {
    const bat: BatPhysics = {
      sweepSphereCapsule: () => {
        throw new Error("taken pitch");
      },
    };
    const run = (physical: boolean, restore: boolean) => {
      const work = startWork(gameWith(0));
      const going = work.game.setup.teams[0].lineup[1]!.id;
      work.game.now.going = going;
      work.game.now.bases[0] = { id: going, earned: true, pitcher: "P" };
      const physics = physical ? bat : undefined;
      deliver(
        work,
        { at: "delivery", plan: { kind: "fastball", target: { x: 0, y: 0 } } },
        physics,
      );
      const phase = work.game.phase;
      if (phase.at !== "flight") throw new Error("expected a delivery");
      const flight = restore ? JSON.parse(JSON.stringify(phase.flight)) : phase.flight;
      atThePlate(work, { at: "plate", flight, swing: { swing: false }, bunt: false }, physics);
      const result = work.game.phase;
      if (result.at !== "live") throw new Error("expected a steal");
      return { flight: phase.flight, play: result.play, events: work.events };
    };
    const standard = run(false, false);
    const physical = run(true, false);
    expect(standard.flight.release).toBeUndefined();
    expect(physical.flight.release).toBeDefined();
    // Muscles and fingers of his own arm slot threw it, and he aimed it at the same place.
    const { id } = pitcherNow(gameWith(0));
    expect(standard.flight.forced).toBeUndefined();
    expect(physical.flight.forced).toBe(forcedThrowOf(id, "fastball"));
    expect(physical.flight.spot.x).toBeCloseTo(standard.flight.spot.x, 3);
    expect(physical.flight.spot.y).toBeCloseTo(standard.flight.spot.y, 3);
    // A completely tired, otherwise average starter still has an individual grip speed. His throw
    // comes as much faster or slower than the one that was worked out.
    const offset = gripSpeed(id, "fastball") * 0.44704 * (1 - 0.07 * 0.12);
    const pace = (standard.flight.speed + offset) / TYPICAL_SPEED.fastball;
    const { velocity } = FORCED_THROWS[physical.flight.forced!];
    expect(physical.flight.speed).toBeCloseTo(pace * Math.hypot(...velocity), 2);
    expect(run(true, true)).toEqual(physical);
    expect(physical.play.runners[0]!.speed).toBeLessThan(standard.play.runners[0]!.speed);
    const catcher = (p: typeof physical) => p.play.fielders.find((f) => f.spot === "C")!;
    expect(catcher(physical).arm).toBeLessThan(catcher(standard).arm);
  });
});
