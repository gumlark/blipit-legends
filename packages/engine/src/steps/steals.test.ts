import { describe, expect, it } from "vitest";

import type { Game, Strategy } from "../contract";
import { testSetup } from "../testing";
import { stealChance } from "./forecast";
import { advance, createGame } from "./index";

const runnerOnFirst = (speed: number, strategy: Strategy = "balanced") => {
  const setup = structuredClone(testSetup(1));
  const game: Game = advance(createGame(setup), { until: "phase" }).game;
  const id = setup.teams[0].lineup[3]!.id;
  Object.assign(game.setup.teams[0].players[id]!.ratings, { speed });
  game.now.teams[0].strategy = strategy;
  game.now.bases = [{ id, pitcher: "x", earned: true }, null, null];
  return { game, id };
};
const chanceAt = (speed: number, strategy?: Strategy) => {
  const { game, id } = runnerOnFirst(speed, strategy);
  return stealChance(game, id);
};

describe("the chance of a steal", () => {
  it("leaves something to ask about on the slowest team, and little doubt with the fastest", () => {
    expect(chanceAt(-20)).toBeGreaterThan(0.62);
    expect(chanceAt(-10)).toBeGreaterThan(0.67);
    expect(chanceAt(0)).toBeGreaterThan(0.72);
    expect(chanceAt(0)).toBeLessThan(0.82);
    expect(chanceAt(20)).toBeGreaterThan(0.88);
    expect(chanceAt(20)).toBeLessThan(0.97);
  });

  it("is best for an aggressive team and least for a patient one", () => {
    const all = (["patient", "power", "balanced", "contact", "aggressive"] as const).map((style) =>
      chanceAt(0, style),
    );
    expect(all).toEqual([...all].sort((a, b) => a - b));
    expect(all[4]! - all[2]!).toBeGreaterThan(0.02);
    expect(all[2]! - all[0]!).toBeGreaterThan(0.015);
  });
});
