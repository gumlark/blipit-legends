/** Teams without marked starters, in league games that are really played. */
import "fake-indexeddb/auto";

import { getRxStorageMemory } from "rxdb/plugins/storage-memory";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { type BallgameDb, getDb } from "@storage/db";
import { createTestDb } from "@test/helpers/db";
import { makeRosterSnapshot } from "@test/helpers/league";

import { runHeadlessGame } from "./runHeadlessGame";

vi.mock("@storage/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@storage/db")>()),
  getDb: vi.fn(),
}));

const ARMS = 8;
let db: BallgameDb;

/** `key` names the team, and its pitchers have these roles, one after the other. */
const addTeam = async (key: string, roles: readonly ("RP" | "SP/RP" | undefined)[]) => {
  const roster = makeRosterSnapshot(key);
  const pitchers = Array.from({ length: ARMS }, (_, i) => ({
    ...roster.pitchers[0],
    id: `${key}_${i + 1}`,
    name: `${key} ${i + 1}`,
    pitchingRole: roles[i % roles.length],
  }));
  await db.seasonTeams.insert({
    id: `st_${key}`,
    seasonId: "s_1",
    customTeamId: `ct_${key}`,
    leagueId: "lg",
    rosterSnapshot: { ...roster, pitchers },
    wins: 0,
    losses: 0,
    ties: 0,
    runDifferential: 0,
  });
  await db.seasonPlayerState.bulkInsert(
    pitchers.map(({ id }) => ({
      id: `s_1:st_${key}:${id}`,
      seasonId: "s_1",
      seasonTeamId: `st_${key}`,
      playerId: id,
      pitcherDaysRest: 4,
      pitcherAvailability: 1,
      pitcherStartsThisSeason: 0,
    })),
  );
};

beforeAll(async () => {
  db = await createTestDb(getRxStorageMemory());
  vi.mocked(getDb).mockResolvedValue(db);
  await db.seasons.insert({
    id: "s_1",
    name: "Rotation",
    status: "active",
    createdAt: 1,
    preset: "mini",
    seasonLength: "sprint",
    masterSeed: "m",
    leagues: [],
    currentGameDay: 0,
    rulesetVersion: 1,
  });
});

afterAll(async () => {
  await db.close();
});

it("five pitchers take turns, always rested", async () => {
  // Nobody is a starter: unmarked pitchers and relievers in turn, against a team marked as both.
  await addTeam("unmarked", [undefined, "RP"]);
  await addTeam("both", ["SP/RP"]);
  const starters: Record<string, string[]> = { unmarked: [], both: [] };
  const gameOf = (day: number) => ({
    id: `sg_${day}`,
    seasonId: "s_1",
    gameDay: day,
    homeSeasonTeamId: "st_both",
    awaySeasonTeamId: "st_unmarked",
    seriesId: "ser",
    status: "scheduled" as const,
    boxscore: null,
    derivedSeed: `unmarked${day}`,
    completedAt: null,
    claimedBy: null,
  });
  // One more than is played, so that the season goes on.
  await db.seasonGames.bulkInsert([0, 1, 2, 3, 4, 5, 6].map(gameOf));
  let relieved = 0;
  for (let day = 0; day < 6; day++) {
    const before = await db.seasonPlayerState.find().exec();
    const rest = new Map(before.map((s) => [s.playerId, s.pitcherAvailability]));
    await runHeadlessGame({ seasonGameId: gameOf(day).id, claimToken: "t" });

    const rows = await db.seasonPlayerState.find().exec();
    for (const { playerId, pitcherDaysRest, pitcherStartsThisSeason } of rows) {
      const was = before.find((s) => s.playerId === playerId)!.pitcherStartsThisSeason;
      if (pitcherStartsThisSeason === was) {
        if (pitcherDaysRest === 0) relieved++;
        continue;
      }
      starters[playerId.split("_")[0]].push(playerId.split("_")[1]);
      expect(rest.get(playerId)).toBeGreaterThanOrEqual(0.7);
    }
  }
  expect(starters).toEqual({
    unmarked: ["1", "2", "3", "4", "5", "1"],
    both: ["1", "2", "3", "4", "5", "1"],
  });
  expect(relieved, "pitchers who came in from the bullpen of a real game").toBeGreaterThan(6);
}, 60_000);
