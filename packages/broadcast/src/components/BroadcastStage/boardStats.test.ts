import { inningCell } from "@blipit/scene3d/renderer/ballpark/screenPages";
import type { TeamLook } from "@blipit/scene3d/renderer/types";
import type { State } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import { handPitch, handPlays, handState } from "../../testing/handPlays.testHelper";
import { scoreboardFeed } from "./boardStats";

const LOOKS = ["AWY", "HOM"].map((abbreviation, i) => ({
  primary: "#123456",
  secondary: "#ffffff",
  home: i === 1,
  abbreviation,
})) as [TeamLook, TeamLook];

const ABOUT = { game: "abc", pacing: "realistic" } as const;

describe("scoreboardFeed", () => {
  it("starts empty", () => {
    const { stats, score } = scoreboardFeed(handState(), LOOKS, ABOUT);
    expect(score).toEqual([0, 0]);
    expect(stats).toMatchObject({ hits: [0, 0], homers: [0, 0], strikeouts: [0, 0], final: false });
    expect(stats!.batter.today).toBeNull();
    expect(stats!.batter.name).not.toBe("");
  });

  it("has the weather of the line score, and none for a game from before there was any", () => {
    const weather = { temperatureF: 82, windMph: 9, windTowardDeg: 0, wetness: 0.4 };
    expect(scoreboardFeed({ ...handState(), weather }, LOOKS, ABOUT).weather).toEqual({
      degrees: 82,
      feel: "Warm",
      wind: "wind blowing out to center",
      damp: true,
    });
    const old = scoreboardFeed({ ...handState(), weather: null }, LOOKS, ABOUT);
    expect(old).not.toHaveProperty("weather");
  });

  it("adds up hits, homers, strikeouts and runs for each side", () => {
    const [out, caught] = [{ result: "strikeout" }, { result: "fly_out" }] as const;
    const plays = handPlays(
      handState(),
      ...([{ result: "homerun" }, { result: "double" }, { result: "walk" }] as const),
      ...[out, out, caught],
      ...[{ result: "single" } as const, out, caught, caught],
      ...[out, caught],
    );
    const { stats, score, inning } = scoreboardFeed(plays.at(-1)!.after, LOOKS, ABOUT);
    expect([score, inning]).toEqual([[1, 0], 2]);
    // A walk is no hit, and a strikeout belongs to the side that was pitching.
    expect(stats).toMatchObject({
      ...{ runs: [[1], []], hits: [2, 1], homers: [1, 0], strikeouts: [1, 3], final: false },
    });
  });

  it("shows an inning without a run as a nought", () => {
    // The game leaves such an inning out.
    const inningRuns: State["inningRuns"] = [Object.assign([], { 1: 2 }), []];
    const { stats } = scoreboardFeed({ ...handState(), inningRuns }, LOOKS, ABOUT);
    expect(stats!.runs).toEqual([[0, 2], []]);
  });

  it("marks the last half as not needed when the home side has already won", () => {
    const lastOf = (atBat: 0 | 1, home: number) => {
      const game = { inning: 9, atBat, outs: 2, score: [2, home], inningRuns: [[2], [home]] };
      const before = handState(game as Partial<State>);
      const { after } = handPitch({ before, result: "strikeout" });
      const feed = scoreboardFeed(after, LOOKS, ABOUT);
      expect(feed.stats!.final).toBe(true);
      return inningCell(feed, 1, 9);
    };
    expect(lastOf(0, 3)).toBe("X");
    expect(lastOf(1, 1)).toBe("0");
  });

  it("leaves innings out when an old save does not know them", () => {
    const feed = scoreboardFeed({ ...handState(), score: [3, 1], inning: 5 }, LOOKS, ABOUT);
    expect(inningCell(feed, 0, 2)).toBeNull();
  });
});
