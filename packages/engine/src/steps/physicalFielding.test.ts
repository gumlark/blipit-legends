import { describe, expect, it } from "vitest";

import { armSpeed, fieldSpeed, firstStep, onField, runSpeed } from "../people";
import type { BatPhysics } from "../physics";
import { diceFor } from "../random";
import { testSetup } from "../testing";
import { createGame } from "./advance";
import { atThePlate, deliver } from "./pitch";
import { handsOf, startPlay } from "./play";
import { startWork } from "./work";

const gameWith = (condition?: number) => {
  const game = createGame(testSetup(8, { spread: 0 }));
  game.now.batting = 0;
  for (const team of game.setup.teams)
    for (const player of Object.values(team.players)) player.condition = condition;
  return game;
};

const field = (condition?: number, physical = true) => {
  const game = gameWith(condition);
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

describe("the condition of the players in the physical trial", () => {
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
    const trial: BatPhysics = {
      sweepSphereCapsule: () => {
        throw new Error("taken pitch");
      },
    };
    const run = (physical: boolean, restore: boolean) => {
      const work = startWork(gameWith(0));
      const going = work.game.setup.teams[0].lineup[1]!.id;
      work.game.now.going = going;
      work.game.now.bases[0] = { id: going, earned: true, pitcher: "P" };
      const physics = physical ? trial : undefined;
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
    expect(physical.flight.spot).toEqual(standard.flight.spot);
    expect(physical.flight.speed).toEqual(standard.flight.speed);
    expect(run(true, true)).toEqual(physical);
    expect(physical.play.runners[0]!.speed).toBeLessThan(standard.play.runners[0]!.speed);
    const catcher = (p: typeof physical) => p.play.fielders.find((f) => f.spot === "C")!;
    expect(catcher(physical).arm).toBeLessThan(catcher(standard).arm);
  });
});
