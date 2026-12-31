import { Hit } from "@shared/constants/hitTypes";
import { describe, expect, it } from "vitest";

import { countInnings, summarizeGame } from "./summarizeGame";

type FinishedGame = Parameters<typeof summarizeGame>[0];
type Play = FinishedGame["playLog"][number];

const play = (team: 0 | 1, event: Hit) => ({ team, event }) as Play;

const finished = (changes: Partial<FinishedGame> = {}): FinishedGame => ({
  score: [1, 2],
  inning: 10,
  atBat: 0,
  inningRuns: [
    [0, 1],
    [2, 0],
  ],
  playLog: [],
  pitcherGameLog: [[], []],
  ...changes,
});

describe("countInnings", () => {
  it("does not count the inning after the last out", () => {
    expect(countInnings({ inning: 10, atBat: 0 })).toBe(9);
  });

  it("counts an inning that ended in a walk-off or needed no bottom half", () => {
    expect(countInnings({ inning: 9, atBat: 1 })).toBe(9);
  });
});

describe("summarizeGame", () => {
  it("gives each team its own runs, with 0 for a half inning that wasn't played", () => {
    const summary = summarizeGame(finished());
    expect(summary).toMatchObject({ awayScore: 1, homeScore: 2, innings: 9 });
    expect(summary.lineScore).toEqual([
      [0, 1, 0, 0, 0, 0, 0, 0, 0],
      [2, 0, 0, 0, 0, 0, 0, 0, 0],
    ]);
  });

  it("counts hits by team, without walks", () => {
    const playLog = [play(0, Hit.Single), play(0, Hit.Walk), play(1, Hit.Homerun)];
    expect(summarizeGame(finished({ playLog: [...playLog, play(1, Hit.Double)] })).hits).toEqual([
      1, 2,
    ]);
  });

  it("charges errors to the team that made them, once there is official scoring", () => {
    const error = (team: 0 | 1, playerId: string) =>
      ({ team, playerId }) as NonNullable<FinishedGame["errorLog"]>[number];
    const errorLog = [error(1, "short"), error(0, "third"), error(1, "left")];
    expect(summarizeGame(finished({ errorLog }))).not.toHaveProperty("errorsBy");
    const officialScore = {} as FinishedGame["officialScore"];
    const { errorsBy } = summarizeGame(finished({ errorLog, officialScore }));
    expect(errorsBy).toEqual([["third"], ["short", "left"]]);
  });

  it("names every pitcher once, the starter first", () => {
    const appearance = (pitcherId: string) =>
      ({ pitcherId }) as FinishedGame["pitcherGameLog"][0][number];
    const pitcherGameLog: FinishedGame["pitcherGameLog"] = [
      ["starter", "closer", "starter"].map(appearance),
      [appearance("ace")],
    ];
    expect(summarizeGame(finished({ pitcherGameLog })).pitchers).toEqual([
      ["starter", "closer"],
      ["ace"],
    ]);
  });
});
