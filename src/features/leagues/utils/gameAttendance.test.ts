import type { SeasonGameRecord, SeasonTeamRecord } from "@blipit/league";
import { expect, it } from "vitest";

import { gameAttendance } from "./gameAttendance";

const club = (id: string, rating = 50): SeasonTeamRecord => ({
  id,
  seasonId: "s",
  leagueId: "lg",
  customTeamId: id,
  wins: 0,
  losses: 0,
  ties: 0,
  runDifferential: 0,
  rosterSnapshot: {
    lineup: [{ batting: { contact: rating, power: rating, speed: rating } }],
    pitchers: [{ pitching: { velocity: rating, control: rating, movement: rating } }],
  },
});
const game: SeasonGameRecord = {
  id: "today",
  seasonId: "s",
  gameDay: 8,
  homeSeasonTeamId: "h",
  awaySeasonTeamId: "a",
  seriesId: "series",
  status: "scheduled",
  derivedSeed: "preview",
};
const matchup = { game, away: club("a"), home: club("h"), season: { rulesetVersion: 1 } };
const win: SeasonGameRecord = {
  ...game,
  id: "prior",
  gameDay: 1,
  awaySeasonTeamId: "other",
  status: "completed",
  boxscore: { homeScore: 7, awayScore: 0 },
};

it("uses both locked rosters and earlier games against other clubs, favoring the home draw", () => {
  const typical = gameAttendance(matchup, []).share;
  const betterHome = gameAttendance({ ...matchup, home: club("h", 60) }, []).share;
  const betterAway = gameAttendance({ ...matchup, away: club("a", 60) }, []).share;
  expect(betterHome).toBeGreaterThan(betterAway);
  expect(betterAway).toBeGreaterThan(typical);
  expect(gameAttendance(matchup, [win]).share).toBeGreaterThan(typical);
  expect(gameAttendance(matchup, [{ ...win, homeSeasonTeamId: "a" }]).share).toBeGreaterThan(
    typical,
  );
  expect(
    gameAttendance(matchup, [{ ...win, boxscore: { homeScore: 0, awayScore: 5 } }]).share,
  ).toBeLessThan(typical);
  expect(gameAttendance({ ...matchup, home: { ...club("h"), rosterSnapshot: {} } }, []).share).toBe(
    typical,
  );
});

it("keeps the original crowd on resume and ignores current, later, other-season and playoff results", () => {
  const before = gameAttendance(matchup, [win]);
  expect(
    gameAttendance(
      { ...matchup, game: { ...game, status: "in_progress" }, home: { ...club("h"), wins: 22 } },
      [
        win,
        { ...win, id: "today", gameDay: 8 },
        { ...win, id: "later", gameDay: 9 },
        { ...win, id: "s:semi1:1" },
        { ...win, seasonId: "another" },
        { ...win, status: "in_progress" },
      ],
    ),
  ).toEqual(before);
  expect(
    gameAttendance({ ...matchup, game: { ...game, derivedSeed: "other" } }, [win]).seed,
  ).not.toBe(before.seed);
});

it("increases demand in each playoff round without using future series results", () => {
  const at = (id: string) => gameAttendance({ ...matchup, game: { ...game, id } }, [win]).share;
  expect(at("s:semi1:1")).toBeGreaterThan(at("regular"));
  expect(at("s:east-semi1:1")).toBe(at("s:west-semi2:1"));
  expect(at("s:east-final:1")).toBeGreaterThan(at("s:east-semi1:1"));
  expect(at("s:final:1")).toBeGreaterThan(at("s:west-final:1"));
  expect(at("s:final:1")).toBeLessThanOrEqual(1);
});
