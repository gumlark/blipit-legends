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
// 14 games for each team, so the last day is 13.
const season = { rulesetVersion: 1, preset: "mini", seasonLength: "sprint" } as const;
const matchup = { game, away: club("a"), home: club("h"), season };
const win: SeasonGameRecord = {
  ...game,
  id: "prior",
  gameDay: 1,
  awaySeasonTeamId: "other",
  status: "completed",
  boxscore: { homeScore: 7, awayScore: 0 },
};

it("uses both locked rosters and earlier games against other clubs, favoring the home draw", () => {
  const tie = { ...win, boxscore: { homeScore: 2, awayScore: 2 } };
  const typical = gameAttendance(matchup, [tie]).share;
  const betterHome = gameAttendance({ ...matchup, home: club("h", 60) }, [tie]).share;
  const betterAway = gameAttendance({ ...matchup, away: club("a", 60) }, [tie]).share;
  expect(betterHome).toBeGreaterThan(betterAway);
  expect(betterAway).toBeGreaterThan(typical);
  expect(gameAttendance(matchup, [win]).share).toBeGreaterThan(typical);
  expect(gameAttendance(matchup, [tie, { ...win, homeSeasonTeamId: "a" }]).share).toBeGreaterThan(
    typical,
  );
  expect(
    gameAttendance(matchup, [{ ...win, boxscore: { homeScore: 0, awayScore: 5 } }]).share,
  ).toBeLessThan(typical);
  expect(
    gameAttendance({ ...matchup, home: { ...club("h"), rosterSnapshot: {} } }, [tie]).share,
  ).toBe(typical);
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

/** One result for each letter: W and L are the home team's, w and l the visitors'. */
const results = (letters: string): SeasonGameRecord[] =>
  [...letters].map((letter, i) => ({
    ...win,
    id: `r${i}`,
    gameDay: 0,
    homeSeasonTeamId: "WL".includes(letter) ? "h" : "a",
    boxscore: { homeScore: "Ww".includes(letter) ? 5 : 1, awayScore: 3 },
  }));
const onDay = (gameDay: number, games: SeasonGameRecord[], id = "today") =>
  gameAttendance({ ...matchup, game: { ...game, gameDay, id } }, games).share;

it("fills up as the season goes on while a team wins, and not while it loses", () => {
  const race = results("WWWWWW");
  expect(onDay(7, race)).toBeGreaterThan(onDay(2, race) + 0.02);
  expect(onDay(13, race)).toBeGreaterThan(onDay(7, race) + 0.02);
  const visitorsRace = results("LLLLLLwwwwww");
  expect(onDay(13, visitorsRace)).toBeGreaterThan(onDay(2, visitorsRace));
  const lost = results("LLLLLLllllll");
  expect(onDay(13, lost)).toBe(onDay(2, lost));
  expect(onDay(13, race)).toBeGreaterThan(onDay(13, lost) + 0.15);
});

it("counts how far into this season it is, whatever its length", () => {
  const long = { ...matchup, season: { ...season, seasonLength: "marathon" as const } };
  const late = { ...game, gameDay: 13 };
  const race = results("WWWWWW");
  expect(gameAttendance({ ...long, game: late }, race).share).toBeLessThan(onDay(13, race));
  expect(gameAttendance({ ...long, game: { ...game, gameDay: 41 } }, race).share).toBe(
    onDay(13, race),
  );
});

it("makes the first home game an event, even when the team has been on the road", () => {
  const road = { ...win, homeSeasonTeamId: "other", awaySeasonTeamId: "h" };
  const tied = { boxscore: { homeScore: 2, awayScore: 2 } };
  const opener = onDay(2, [{ ...road, ...tied }]);
  expect(opener).toBeGreaterThan(onDay(2, [{ ...win, ...tied }]) + 0.05);
  expect(onDay(0, [])).toBe(opener);
  // Later in the season, no results at all means that they couldn't be read.
  expect(onDay(5, [])).toBeLessThan(opener - 0.05);
});

it("never draws more on a regular day than in the first playoff round", () => {
  const best = { ...matchup, home: club("h", 99), away: club("a", 99) };
  const race = results("W".repeat(40) + "w".repeat(40));
  const worst = { ...matchup, home: club("h", 0), away: club("a", 0) };
  const lost = results("L".repeat(40) + "l".repeat(40));
  const regular = gameAttendance({ ...best, game: { ...game, gameDay: 13 } }, race).share;
  const playoff = gameAttendance({ ...worst, game: { ...game, id: "s:semi1:1" } }, lost).share;
  expect(regular).toBeLessThan(playoff);
});

it("fills about two seats in three for average clubs, and never leaves a park empty", () => {
  const even = results("WLwl");
  expect(onDay(7, even)).toBeGreaterThan(0.6);
  expect(onDay(7, even)).toBeLessThan(0.78);
  const worst = { ...matchup, home: club("h", 0), away: club("a", 0) };
  const lost = results("L".repeat(40) + "l".repeat(40));
  expect(gameAttendance(worst, lost).share).toBe(0.35);
});
