import { describe, expect, it } from "vitest";

import { makeBlankBatter, makeBlankPitcher } from "./blankPlayers";
import type { EditorBatterPlayer, EditorPitcherPlayer } from "./editorState";
import { hitterBudgetOf } from "./editorState";
import { BATTER_POSITION_OPTIONS } from "./playerConstants";
import { rolledRatings } from "./randomRatings";
import { HITTER_STAT_CAP, hitterStatTotal, PITCHER_STAT_CAP, pitcherStatTotal } from "./statBudget";

const dice = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};

const hitters = (position: string, count = 200): EditorBatterPlayer[] => {
  const random = dice(position.length + 7);
  return Array.from({ length: count }, () => {
    const player = makeBlankBatter(position);
    return { ...player, ...rolledRatings(player, random).patch } as EditorBatterPlayer;
  });
};
const pitchers = (position: string, count = 200): EditorPitcherPlayer[] => {
  const random = dice(5);
  return Array.from({ length: count }, () => {
    const player = makeBlankPitcher(position);
    return { ...player, ...rolledRatings(player, random).patch } as EditorPitcherPlayer;
  });
};
const average = (values: number[]) => values.reduce((sum, one) => sum + one, 0) / values.length;

describe("rolledRatings", () => {
  it("spends exactly the points a hitter has, at every position", () => {
    const positions = ["", ...BATTER_POSITION_OPTIONS.map(({ value }) => value)];
    for (const player of positions.flatMap((position) => hitters(position))) {
      const { stats, overCap } = hitterBudgetOf(player);
      expect(hitterStatTotal(stats)).toBe(HITTER_STAT_CAP);
      expect(overCap).toBe(false);
      for (const rating of Object.values(stats)) {
        expect(rating).toBeGreaterThanOrEqual(15);
        expect(rating).toBeLessThanOrEqual(95);
      }
    }
  });

  it("spends exactly the points a pitcher has, and starters last longer", () => {
    for (const { velocity, control, movement } of [...pitchers("SP"), ...pitchers("RP")])
      expect(pitcherStatTotal(velocity, control, movement)).toBe(PITCHER_STAT_CAP);
    const lowest = Math.min(...pitchers("SP").map(({ stamina }) => stamina!));
    const highest = Math.max(...pitchers("RP").map(({ stamina }) => stamina!));
    expect(lowest).toBeGreaterThan(highest);
  });

  it("suits the position", () => {
    const [short, center, first] = ["SS", "CF", "1B"].map((position) => hitters(position));
    const mean = (players: EditorBatterPlayer[], stat: "power" | "speed" | "fielding") =>
      average(players.map((player) => player[stat]!));
    expect(mean(short, "fielding")).toBeGreaterThan(mean(first, "fielding") + 10);
    expect(mean(center, "speed")).toBeGreaterThan(mean(first, "speed") + 15);
    expect(mean(first, "power")).toBeGreaterThan(mean(short, "power") + 15);
    const fast = (list: EditorPitcherPlayer[]) => average(list.map(({ velocity }) => velocity));
    expect(fast(pitchers("RP"))).toBeGreaterThan(fast(pitchers("SP")));
  });

  it("says what came out", () => {
    const { text, patch } = rolledRatings(makeBlankBatter("DH"), () => 0);
    expect(text).toMatch(/^A slugger: contact \d+, power \d+, speed \d+, fielding \d+\.$/);
    expect(text).toContain(`power ${(patch as EditorBatterPlayer).power}`);
  });
});
