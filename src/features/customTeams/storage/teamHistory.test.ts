import "fake-indexeddb/auto";

/** A team that something still refers to can be hidden, but never erased. */
import { getRxStorageMemory } from "rxdb/plugins/storage-memory";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import type { BallgameDb } from "@storage/db";
import { findStoredDocs } from "@storage/storedDocs";
import { makePlayer } from "@test/helpers/customTeams";
import { createTestDb } from "@test/helpers/db";
import { openTwoTabs } from "@test/helpers/twoTabs";

import { _resetLockCacheForTests, makeCustomTeamStore } from "./customTeamStore";
import { CustomTeamGoneError, CustomTeamHasHistoryError, CustomTeamLockedError } from "./errors";

let db: BallgameDb;
let store: ReturnType<typeof makeCustomTeamStore>;
let id: string;
let unused: string;

const createTeam = (name: string) =>
  store.createCustomTeam({ name, roster: { lineup: [makePlayer()], bench: [], pitchers: [] } });

beforeEach(async () => {
  _resetLockCacheForTests();
  db = await createTestDb(getRxStorageMemory());
  store = makeCustomTeamStore(() => Promise.resolve(db));
  [id, unused] = [await createTeam("Otters"), await createTeam("Bears")];
});

afterEach(() => db.close().then(() => undefined));

const finishedGame = (homeTeamId: string, awayTeamId: string) =>
  db.completedGames.insert({
    ...{ id: "g1", playedAt: 1, seed: "s", rngState: null, innings: 9, schemaVersion: 1 },
    ...{ homeTeamId, awayTeamId, homeScore: 1, awayScore: 0 },
  } as never);

const statLine = { gameId: "g1", opponentTeamId: "x", isHome: true, playerId: "p", createdAt: 1 };

const REFERENCES: [string, () => Promise<unknown>][] = [
  [
    "a season",
    () =>
      db.seasonTeams.insert({
        ...{ id: "st", seasonId: "s", leagueId: "l", customTeamId: id, rosterSnapshot: {} },
        ...{ wins: 0, losses: 0, ties: 0, runDifferential: 0 },
      }),
  ],
  ["a finished game at home", () => finishedGame(id, "x")],
  ["a finished game away", () => finishedGame("x", id)],
  [
    "a batting line",
    () =>
      db.batterGameStats.insert({
        ...{ id: "b", teamId: id, playerKey: "k", nameAtGameTime: "N", role: "batter" },
        ...{ ...statLine, batting: {}, schemaVersion: 1 },
      } as never),
  ],
  [
    "a pitching line",
    () =>
      db.pitcherGameStats.insert({
        ...{ id: "p", teamId: id, pitcherKey: "k", nameAtGameTime: "N", schemaVersion: 1 },
        ...statLine,
      } as never),
  ],
  [
    "a saved game",
    () =>
      db.engineGames.insert({
        ...{ id: "e", seasonGameId: "", status: "live", updated: 1, format: 1 },
        body: { app: { setup: { homeTeam: "x", awayTeam: id } } },
      } as never),
  ],
  [
    "a saved game in the previous format",
    () =>
      db.saves.insert({
        ...{ id: "s", name: "n", seed: "s", homeTeamId: "x", awayTeamId: id, setup: {} },
        ...{ createdAt: 1, updatedAt: 1, progressIdx: 0, schemaVersion: 1 },
      } as never),
  ],
];

describe("a team that has played", () => {
  it.each(REFERENCES)("is not erased while %s refers to it", async (_, refer) => {
    expect(await store.listTeamsWithHistory([id, unused])).toEqual(new Set());
    await refer();
    expect(await store.listTeamsWithHistory([id, unused])).toEqual(new Set([id]));

    await expect(store.deleteCustomTeam(id)).rejects.toThrow(CustomTeamHasHistoryError);
    expect((await store.getCustomTeam(id))!.roster.lineup).toHaveLength(1);

    await store.deleteCustomTeam(unused);
    expect(await store.getCustomTeam(unused)).toBeNull();
  });
});

describe("hiding a team", () => {
  it("keeps all of it and can be undone, without counting as an edit", async () => {
    const before = await store.getCustomTeam(id);
    await store.setTeamHidden(id, true);
    expect((await store.listCustomTeams()).map((team) => team.id)).toEqual([unused]);
    const hidden = await store.getCustomTeam(id);
    expect(hidden).toEqual({ ...before, metadata: { ...before!.metadata, archived: true } });

    await store.setTeamHidden(id, false);
    expect(await store.getCustomTeam(id)).toEqual(before);
  });

  it("is refused during a season", async () => {
    await db.seasons.insert({
      ...{ id: "s", name: "S", status: "active", createdAt: 1, preset: "mini" },
      ...{ seasonLength: "sprint", masterSeed: "m", currentGameDay: 0, rulesetVersion: 1 },
      leagues: [{ id: "lg", name: "L", teamIds: [id], dhEnabled: true }],
    } as never);
    await expect(store.setTeamHidden(id, true)).rejects.toThrow(CustomTeamLockedError);
    expect(await store.listCustomTeams()).toHaveLength(2);
  });

  it("keeps its name, and says where the team with that name is", async () => {
    await store.setTeamHidden(id, true);
    await expect(createTeam("otters")).rejects.toThrow('A hidden team is named "Otters"');
  });
});

describe("in a tab that is behind another one", () => {
  let front: BallgameDb;
  let backTeams: BallgameDb["teams"];
  let behind: ReturnType<typeof makeCustomTeamStore>;

  beforeEach(async () => {
    await db.close();
    const [first, back] = await openTwoTabs();
    front = first;
    backTeams = back.teams;
    behind = makeCustomTeamStore(() => Promise.resolve(back));
    id = await behind.createCustomTeam({
      name: "Owls",
      roster: { lineup: [makePlayer()], bench: [], pitchers: [] },
    });
    // What Manage Teams asks when it opens, and RxDB remembers.
    expect((await behind.listTeamsWithHistory([id])).size).toBe(0);
    expect((await behind.listLockedTeamIds()).size).toBe(0);
  });

  const playInFront = () =>
    front.completedGames.insert({
      ...{ id: "g1", playedAt: 1, seed: "s", rngState: null, innings: 9, schemaVersion: 1 },
      ...{ homeTeamId: id, awayTeamId: "x", homeScore: 1, awayScore: 0 },
    } as never);
  const inFront = () => makeCustomTeamStore(() => Promise.resolve(front));

  const expectWhole = async () => {
    const [teams, players] = await Promise.all([
      findStoredDocs(front.teams, {}),
      findStoredDocs(front.players, { teamId: id }),
    ]);
    expect(teams.map((team) => [team.id, team.metadata.archived])).toEqual([[id, false]]);
    expect(players).toHaveLength(1);
  };

  it("doesn't erase a team that has played in the other one", async () => {
    await playInFront();
    expect((await behind.listTeamsWithHistory([id])).size).toBe(1);
    await expect(behind.deleteCustomTeam(id)).rejects.toThrow(CustomTeamHasHistoryError);
    await expectWhole();
  });

  it("keeps what the other one changed on a team that has played, when it is hidden", async () => {
    await inFront().updateCustomTeam(id, { name: "Eagles" });
    await playInFront();
    await expect(behind.deleteCustomTeam(id)).rejects.toThrow(CustomTeamHasHistoryError);
    await behind.setTeamHidden(id, true);
    expect(await inFront().getCustomTeam(id)).toMatchObject({
      ...{ name: "Eagles", metadata: { archived: true }, roster: { lineup: [{}] } },
    });
  });

  it("leaves a team hidden that the other one hid, when it saves its changes", async () => {
    await inFront().setTeamHidden(id, true);
    await behind.updateCustomTeam(id, { name: "Eagles", metadata: { notes: "mine" } });
    expect(await inFront().getCustomTeam(id)).toMatchObject({
      ...{ name: "Eagles", metadata: { archived: true, notes: "mine" } },
    });
  });

  /** Runs this while the tab behind is saving a new name: after it read the team. */
  const whileSaving = (act: () => Promise<void>) => {
    const storage = backTeams.storageInstance;
    const query = storage.query.bind(storage);
    const spy = vi.spyOn(storage, "query").mockImplementationOnce(async (wanted) => {
      await act();
      return query(wanted);
    });
    onTestFinished(() => spy.mockRestore());
  };

  it("leaves a team hidden that the other one hides during the save", async () => {
    whileSaving(() => inFront().setTeamHidden(id, true));
    await behind.updateCustomTeam(id, { name: "Eagles", metadata: { notes: "mine" } });
    expect(await inFront().getCustomTeam(id)).toMatchObject({
      ...{ name: "Eagles", metadata: { archived: true, notes: "mine" } },
    });
  });

  it("leaves no players behind when the other one deletes the team during the save", async () => {
    const { roster } = (await behind.getCustomTeam(id))!;
    whileSaving(() => inFront().deleteCustomTeam(id));
    await expect(behind.updateCustomTeam(id, { name: "Eagles", roster })).rejects.toThrow(
      CustomTeamGoneError,
    );
    expect(await findStoredDocs(front.teams, {})).toEqual([]);
    expect(await findStoredDocs(front.players, { teamId: id })).toEqual([]);
  });

  it("doesn't bring back a team that the other one deleted", async () => {
    await inFront().deleteCustomTeam(id);
    await expect(behind.setTeamHidden(id, true)).rejects.toThrow(CustomTeamGoneError);
    await expect(behind.setTeamHidden(id, false)).rejects.toThrow(CustomTeamGoneError);
    await expect(behind.updateCustomTeam(id, { name: "Eagles" })).rejects.toThrow(
      CustomTeamGoneError,
    );
    await behind.deleteCustomTeam(id);
    expect(await findStoredDocs(front.teams, {})).toEqual([]);
    expect(await findStoredDocs(front.players, { teamId: id })).toEqual([]);
  });

  it("neither erases nor hides a team whose season began in the other one", async () => {
    await front.seasons.insert({
      ...{ id: "s", name: "S", status: "active", createdAt: 1, preset: "mini" },
      ...{ seasonLength: "sprint", masterSeed: "m", currentGameDay: 0, rulesetVersion: 1 },
      leagues: [{ id: "lg", name: "L", teamIds: [id], dhEnabled: true }],
    } as never);
    const team = await front.teams.findOne(id).exec();
    await team!.patch({ activeLeagueIds: ["s"] });
    await expect(behind.deleteCustomTeam(id)).rejects.toThrow(CustomTeamLockedError);
    await expect(behind.setTeamHidden(id, true)).rejects.toThrow(CustomTeamLockedError);
    await expectWhole();
  });
});
