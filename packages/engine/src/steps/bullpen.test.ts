import { describe, expect, it } from "vitest";

import { takeTurn } from "../../takeTurn";
import type { Side } from "../contract";
import { testSetup } from "../testing";
import { advance, createGame, readBullpen } from ".";

const SIDES: Side[] = [0, 1];

describe("readBullpen", () => {
  it("sees nearly every change of the computer coming, and whom it brings in", async () => {
    let [changes, foreseen, readings, soon] = [0, 0, 0, 0];
    for (let seed = 1; seed <= 20; seed++) {
      await takeTurn();
      let game = createGame(testSetup(seed, { spread: 20 }));
      while (game.phase.at !== "final") {
        const before = SIDES.map((side) => readBullpen(game, side));
        readings += 2;
        soon += before.filter((pen) => pen.soon).length;
        const step = advance(game, { until: "pitch" });
        for (const event of step.events) {
          if (event.type !== "changed" || event.as !== "pitch") continue;
          changes += 1;
          const pen = before[event.side]!;
          expect(pen.arms).toContain(event.in);
          if (pen.soon && pen.next.includes(event.in)) foreseen += 1;
        }
        game = step.game;
      }
    }
    expect(changes).toBeGreaterThan(60);
    expect(foreseen / changes).toBeGreaterThan(0.9);
    // Nobody would throw for a whole game.
    expect(soon / readings).toBeLessThan(0.5);
  });

  it("has somebody ready when the pitcher was batted for and must be replaced", () => {
    const game = createGame(testSetup(3));
    const teams = structuredClone(game.now.teams);
    // Fielding is over for now, and a hitter from the bench stands where the pitcher was.
    teams[0].fielders.P = teams[0].bench[0]!;
    const { now } = game;
    const batting: typeof game = { ...game, now: { ...now, teams, batting: 0 } };
    const pen = readBullpen(batting, 0);
    expect(pen.soon).toBe(true);
    expect(pen.next.length).toBeGreaterThan(0);
    expect(pen.arms).toEqual(expect.arrayContaining(pen.next));
  });

  it("changes nothing in the game", () => {
    const { game } = advance(createGame(testSetup(3)), { until: "pitch" });
    const copy = structuredClone(game);
    SIDES.forEach((side) => readBullpen(game, side));
    expect(game).toEqual(copy);
  });

  it("has nobody next when nobody is left, or the game is over", () => {
    const game = createGame(testSetup(3));
    expect(readBullpen({ ...game, phase: { at: "final" } }, 0)).toMatchObject({
      next: [],
      soon: false,
    });
    const teams = structuredClone(game.now.teams);
    teams[1].bullpen = [];
    const empty = { ...game, now: { ...game.now, teams } };
    expect(readBullpen(empty, 1)).toEqual({ arms: [], next: [], soon: false });
  });
});
