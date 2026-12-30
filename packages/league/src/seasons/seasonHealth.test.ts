import { describe, expect, it } from "vitest";

import { seasonProblemOf } from "./seasonHealth";
import type { SeasonGameRecord, SeasonTeamRecord } from "./types";

type Season = Parameters<typeof seasonProblemOf>[0];

const game = (
  gameDay: number,
  score: [home: number, away: number] | null,
  over: Partial<SeasonGameRecord> = {},
): SeasonGameRecord => ({
  id: `g${gameDay}`,
  seasonId: "s",
  gameDay,
  homeSeasonTeamId: "a",
  awaySeasonTeamId: "b",
  seriesId: "series",
  status: score ? "completed" : "scheduled",
  boxscore: score && { homeScore: score[0], awayScore: score[1] },
  derivedSeed: "seed",
  ...over,
});

const team = (id: string, wins: number, losses: number, runDifferential: number, ties = 0) =>
  ({ id, wins, losses, ties, runDifferential }) as SeasonTeamRecord;

const ACTIVE: Season = { status: "active", currentGameDay: 1 };
const COMPLETE: Season = { status: "complete", currentGameDay: 2, championTeamId: "a" };
const GAMES = [game(0, [3, 1]), game(1, [2, 2])];
const TEAMS = [team("a", 1, 0, 2, 1), team("b", 0, 1, -2, 1)];

const ONE_LEFT = [game(0, [3, 1]), game(1, null)];
const AFTER_ONE = [team("a", 1, 0, 2), team("b", 0, 1, -2)];

describe("seasonProblemOf", () => {
  it("finds nothing wrong with a season in order", () => {
    expect(seasonProblemOf(ACTIVE, ONE_LEFT, AFTER_ONE)).toBeNull();
    expect(seasonProblemOf(COMPLETE, GAMES, TEAMS)).toBeNull();
    const playing = [ONE_LEFT[0], game(1, null, { status: "in_progress" })];
    expect(seasonProblemOf(ACTIVE, playing, AFTER_ONE)).toBeNull();
  });

  it("says when there are no games", () => {
    expect(seasonProblemOf(ACTIVE, [], TEAMS)).toBe("no_games");
    expect(seasonProblemOf(COMPLETE, [], TEAMS)).toBe("no_games");
  });

  it.each([
    ["every game is over, but not the season", { currentGameDay: 2 }, GAMES],
    ["a game was left behind", { currentGameDay: 2 }, ONE_LEFT],
    ["its day has no games", { currentGameDay: 0 }, ONE_LEFT],
    ["the final was never planned", { currentGameDay: 2, playoffFormat: "final" }, GAMES],
  ])("is stuck when %s", (_, over, games) => {
    expect(seasonProblemOf({ ...ACTIVE, ...over }, games, TEAMS)).toBe("stuck");
  });

  it("is stuck when a team of a game that is left is gone", () => {
    const strangers = game(1, null, { awaySeasonTeamId: "gone" });
    expect(seasonProblemOf(ACTIVE, [ONE_LEFT[0], strangers], AFTER_ONE)).toBe("stuck");
  });

  it("notices a season that ended with games left, or before its final", () => {
    expect(seasonProblemOf(COMPLETE, ONE_LEFT, AFTER_ONE)).toBe("unfinished");
    expect(seasonProblemOf({ ...COMPLETE, playoffFormat: "final" }, GAMES, TEAMS)).toBe(
      "unfinished",
    );
  });

  it.each([null, undefined, "gone"])("misses the champion when it is %s", (championTeamId) => {
    expect(seasonProblemOf({ ...COMPLETE, championTeamId }, GAMES, TEAMS)).toBe("no_champion");
  });

  it.each([
    ["wins", [team("a", 2, 0, 2, 1), TEAMS[1]]],
    ["losses", [TEAMS[0], team("b", 0, 0, -2, 1)]],
    ["ties", [TEAMS[0], team("b", 0, 1, -2)]],
    ["runs", [TEAMS[0], team("b", 0, 1, -3, 1)]],
  ])("notices %s that don't match the games", (_, teams) => {
    expect(seasonProblemOf(COMPLETE, GAMES, teams)).toBe("standings");
  });

  it("notices a finished game that the standings can't count", () => {
    const noScore = game(2, null, { status: "completed" });
    const strangers = game(2, [1, 0], { homeSeasonTeamId: "gone" });
    expect(seasonProblemOf(COMPLETE, [...GAMES, noScore], TEAMS)).toBe("standings");
    expect(seasonProblemOf(COMPLETE, [...GAMES, strangers], TEAMS)).toBe("standings");
  });

  it("wants the winner of the final as champion, whose games don't count in the standings", () => {
    const finals = [1, 2].map((number) =>
      game(1 + number, [number === 1 ? 9 : 0, number === 1 ? 0 : 9], {
        id: `s:final:${number}`,
        ...(number === 2 && { homeSeasonTeamId: "b", awaySeasonTeamId: "a" }),
      }),
    );
    const season = { ...COMPLETE, playoffFormat: "final" };
    expect(seasonProblemOf(season, [...GAMES, ...finals], TEAMS)).toBeNull();
    const loser = { ...season, championTeamId: "b" };
    expect(seasonProblemOf(loser, [...GAMES, ...finals], TEAMS)).toBe("no_champion");
  });

  it("asks nothing of a season that was given up", () => {
    expect(seasonProblemOf({ ...ACTIVE, status: "abandoned" }, [], [])).toBeNull();
  });
});
