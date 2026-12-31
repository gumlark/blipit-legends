import { describe, expect, it } from "vitest";

import { finalScoreOf } from "./finalScore";
import type { SeasonGameRecord } from "./types";

const game = (changes: Partial<SeasonGameRecord> = {}): SeasonGameRecord => ({
  id: "sg_1",
  seasonId: "s_1",
  gameDay: 0,
  homeSeasonTeamId: "st_home",
  awaySeasonTeamId: "st_away",
  seriesId: "ser_1",
  status: "completed",
  derivedSeed: "seed",
  completedAt: 1,
  claimedBy: null,
  boxscore: { homeScore: 5, awayScore: 3 },
  ...changes,
});

describe("finalScoreOf", () => {
  it("gives each side its own score, and nothing else of the box score", () => {
    const boxscore = { homeScore: 5, awayScore: 0, innings: 9 };
    expect(finalScoreOf(game({ boxscore }))).toEqual({ homeScore: 5, awayScore: 0 });
  });

  it.each<SeasonGameRecord["status"]>(["scheduled", "in_progress"])(
    "has no score for a game that is %s, even if one is stored",
    (status) => expect(finalScoreOf(game({ status }))).toBeNull(),
  );

  it.each<[string, SeasonGameRecord["boxscore"]]>([
    ["no box score", null],
    ["a box score without the visitors' runs", { homeScore: 5 }],
    ["a box score without the home team's runs", { awayScore: 3 }],
    ["runs that aren't numbers", { homeScore: "5", awayScore: "3" }],
  ])("has no score for a finished game with %s", (_, boxscore) =>
    expect(finalScoreOf(game({ boxscore }))).toBeNull(),
  );
});
