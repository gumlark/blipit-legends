import "fake-indexeddb/auto";

import { advance, keepUp } from "@blipit/engine";
import { scheduledTimeOfDay } from "@blipit/league";
import { writePlayerRecords } from "@feat/customTeams/storage/customTeamPlayerDocs";
import { storeEngineGameFile } from "@feat/engineGames/storage/engineSaves";
import { throwPitch } from "@feat/gameplay/context/engine";
import type { State } from "@feat/gameplay/context/index";
import {
  lastSeasonGameId,
  readSeasonGameProgress,
  type SeasonGameProgress,
  writeSeasonGameProgress,
} from "@feat/leagues/storage/seasonGameProgress";
import { forgetLeftGame, keepLeftGame, readLeftGame } from "@feat/saves/storage/leftGame";
import { makeSaveStore, SaveStore } from "@feat/saves/storage/saveStore";
import { onSavesMoved, SaveIsGone } from "@feat/saves/utils/savesMoved";
import { appLog } from "@shared/utils/logger";
import { getRxStorageMemory } from "rxdb/plugins/storage-memory";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BallgameDb } from "@storage/db";
import { readStoredDocs, writeStoredDoc } from "@storage/storedDocs";
import type { GameSaveSetup, SaveRecord, TeamRecord, TeamRoster } from "@storage/types";
import { createTestDb } from "@test/helpers/db";
import { makeEngineTeams, startEngineGame, WATCHING } from "@test/helpers/engine";
import { simulateGame } from "@test/helpers/simulateGame";

import clubs from "../../../../e2e/fixtures/fixture-teams.json";
import midGame from "../../../../e2e/fixtures/mid-game-with-rbi.json";
import pinchHitter from "../../../../e2e/fixtures/pending-decision-pinch-hitter.json";
import inning8 from "../../../../e2e/fixtures/pr-regression-inning8-save.json";
import noLineups from "../../../../e2e/fixtures/sample-save.json";
import database from "../../../test/safetyNet/databases/2026-12-22.json";
import databaseBeforeNumbers from "../../../test/safetyNet/databases/2026-12-22-before-numbers.json";
import newestDatabase from "../../../test/safetyNet/databases/2026-12-22b.json";
import { carryOverAll, gameEngine } from ".";
import { carryOverLeagueChoice } from "./carryOverSaves";
import type { Session } from "./sessionType";
import { show } from "./view";

const disk = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@storage/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@storage/db")>()),
  getDb: async () => disk.db,
}));

let db: BallgameDb;

const states: State[] = [];
simulateGame({
  seed: 3,
  setup: makeEngineTeams(),
  onStep: ({ after }) => void states.push({ ...after, gameInstanceId: "game_run" }),
});
const stateAt = (share: number) => states[Math.floor((states.length - 1) * share)];

const setup: GameSaveSetup = {
  strategy: "power",
  managedTeam: 1,
  managerMode: true,
  awayTeam: "away",
  homeTeam: "home",
};
const saveOf = (id: string, state: State, change: Partial<SaveRecord> = {}): SaveRecord => ({
  id,
  name: "Visitors vs Hosts · Inning 4",
  seed: "abc",
  homeTeamId: "home",
  awayTeamId: "away",
  createdAt: 10,
  updatedAt: 20,
  progressIdx: state.pitchKey,
  setup,
  stateSnapshot: { state, rngState: 5 },
  schemaVersion: 1,
  ...change,
});
const put = async (save: SaveRecord) => {
  await db.saves.insert(structuredClone(save));
  await SaveStore.appendEvents(save.id, [{ at: 1, type: "pitch", payload: {} }]);
};
const gameOf = async (id: string) => (await readStoredDocs(db.engineGames, [id]))[0];
const isOldSaveThere = async (id: string) => (await readStoredDocs(db.saves, [id])).length === 1;

const keeping = { onSaving: () => {}, onTaken: () => {} };

/** Opens a stored game as the game page does, and plays it to its end. */
const playToTheEnd = async (id: string): Promise<State> => {
  const opened = await gameEngine.open({ id }, keeping);
  if (!opened.ok) throw new Error(opened.why);
  let { game } = opened;
  for (let i = 0; i < 2000 && !game.view.gameOver; i++)
    game = gameEngine.act(game, throwPitch(WATCHING)).game;
  opened.keeper.keep(game, opened.labels);
  await opened.keeper.settle();
  return game.view;
};

const addLeagueGame = async (id: string) => {
  await db.seasons.insert({
    id: "s_1",
    name: "Spring",
    status: "active",
    createdAt: 1,
    preset: "mini",
    seasonLength: "sprint",
    masterSeed: "m",
    leagues: [],
    currentGameDay: 0,
    rulesetVersion: 1,
  });
  await db.seasonGames.insert({
    id,
    seasonId: "s_1",
    gameDay: 0,
    homeSeasonTeamId: "st_home",
    awaySeasonTeamId: "st_away",
    seriesId: "ser",
    status: "scheduled",
    boxscore: null,
    derivedSeed: "a1",
    completedAt: null,
    claimedBy: null,
  });
};

beforeEach(async () => {
  localStorage.clear();
  forgetLeftGame();
  vi.spyOn(appLog, "warn").mockImplementation(() => {});
  db = await createTestDb(getRxStorageMemory());
  disk.db = db;
});

afterEach(async () => {
  vi.restoreAllMocks();
  await db.close();
});

it.each(["exhibition", "league"])(
  "restores the three-batter minimum in a new %s save",
  async (kind) => {
    const id = kind === "league" ? "sg_1" : "exhibition";
    if (kind === "league") await addLeagueGame(id);
    const fixture = startEngineGame(3, { gameInstanceId: id });
    for (let i = 0; i < 100 && fixture.view().atBat === 0; i++) fixture.pitch();
    expect(fixture.view().atBat).toBe(1);
    expect(fixture.view().pitcherMinimumRemaining?.[1]).toBe(0);
    const swap = (pitcherIdx: number) =>
      ({
        type: "make_substitution",
        payload: { teamIdx: 1, kind: "pitcher", pitcherIdx },
      }) as const;
    expect(fixture.send(swap(1)).activePitcherIdx[1]).toBe(1);
    const labels = {
      name: kind,
      seed: "3",
      createdAt: 10,
      setup: kind === "league" ? { ...setup, seasonGameId: id } : setup,
    };
    const keeper = gameEngine.begin(fixture.session(), labels, keeping)!;
    await keeper.stop();
    if (kind === "league") expect(await gameOf(id)).toMatchObject({ seasonGameId: id });
    const opened = await gameEngine.open({ id }, keeping);
    if (!opened.ok) throw new Error(opened.why);
    try {
      expect(opened.game.view.pitcherMinimumRemaining?.[1]).toBe(3);
      expect(gameEngine.act(opened.game, swap(2)).game.view.activePitcherIdx[1]).toBe(1);
      const next = gameEngine.act(opened.game, throwPitch(WATCHING));
      expect(next.game.view.pitchKey).toBe(fixture.view().pitchKey + 1);
    } finally {
      await opened.keeper.stop();
    }
  },
);

it("retires an open engine shift once before showing the restored game", async () => {
  const start = startEngineGame(3).session();
  const asked = advance(start.running.game, {
    orders: [
      { do: "takeSeat", seat: { side: 1, role: "manager" } },
      { do: "settings", side: 1, value: { shift: true } },
    ],
    until: "phase",
  });
  expect(asked.game.open?.kind).toBe("shift");
  const running = keepUp(start.running, asked);
  const old: Session = {
    ...start,
    running,
    view: { ...show(start.view, running), pendingDecision: { kind: "defensive_shift" } },
  };
  const labels = { name: "Old rules", seed: "3", createdAt: 10, setup };
  const keeper = gameEngine.begin(old, labels, keeping)!;
  await keeper.stop();

  for (let i = 0; i < 2; i++) {
    const opened = await gameEngine.open({ id: keeper.id }, keeping);
    if (!opened.ok) throw new Error(opened.why);
    const game = opened.game as Session;
    opened.keeper.keep(game, opened.labels);
    await opened.keeper.stop();
    expect(game.view).toMatchObject({
      pendingDecision: null,
      defensiveShift: false,
      pitchKey: old.view.pitchKey,
      decisionLog: old.view.decisionLog,
    });
    expect(game.running.game.open).toBeNull();
    expect(game.running.book.next).toBe(running.book.next + 1);
    expect(game.running.current.at(-1)).toMatchObject({
      type: "decided",
      kind: "shift",
      by: "skip",
      value: "normal",
    });
    const pitch = throwPitch({ ...WATCHING, managerMode: true, managedTeam: 1 });
    const next = gameEngine.act(game, pitch);
    expect(next.game.view.pitchKey).toBe(old.view.pitchKey + 1);
  }
});

describe("snapshot conversion after an app update", () => {
  it("preserves the order of saved games", async () => {
    const state = stateAt(0.4);
    await put(saveOf("save_1", state));
    await carryOverAll();

    expect(await isOldSaveThere("save_1")).toBe(false);
    expect(await db.events.find().exec()).toHaveLength(0);
    const [listed, ...more] = await SaveStore.listSaves();
    expect(more).toEqual([]);
    expect(listed).toMatchObject({
      id: "game_run",
      onEngine: true,
      name: `Visitors vs Hosts · Inning ${state.inning}`,
      createdAt: 10,
      updatedAt: 20,
      progressIdx: state.pitchKey,
      setup,
      scoreSnapshot: { away: state.score[0], home: state.score[1] },
    });

    const end = await playToTheEnd("game_run");
    expect(end.gameOver).toBe(true);
    expect(end.score[0]).toBeGreaterThanOrEqual(state.score[0]);
    // Nothing of a settled game is kept twice.
    expect((await gameOf("game_run"))?.status).toBe("settled");
    expect(await db.engineEvents.find().exec()).toHaveLength(0);
  });

  it("creates separate sessions for two snapshots but counts only the first finish", async () => {
    await put(saveOf("save_early", stateAt(0.2)));
    await put(saveOf("save_late", stateAt(0.6)));
    await carryOverAll();
    expect((await gameOf("game_run"))?.body.app.carriedFrom).toBe("save_late");
    const other = (await db.engineGames.find().exec()).find(({ id }) => id !== "game_run")!;
    expect(other.body.app.view).toMatchObject({
      gameInstanceId: other.id,
      countsAs: "game_run",
      pitchKey: stateAt(0.2).pitchKey,
    });
    expect((await gameOf("game_run"))?.body.app.view?.countsAs).toBeUndefined();
  });

  it("opens a finished snapshot for viewing without counting it twice", async () => {
    await put(saveOf("save_over", states.at(-1)!));
    await carryOverAll();
    expect((await SaveStore.listSaves())[0].name).toBe("Visitors vs Hosts · Final");
    const opened = await gameEngine.open({ id: "game_run" }, keeping);
    expect(opened).toMatchObject({ ok: true, settled: true, game: { view: { gameOver: true } } });
    if (!opened.ok) throw new Error("Expected a settled save");
    expect(gameEngine.fieldPlan!(opened.game)).toBeUndefined();
  });

  const installTeams = async (count = 2) => {
    for (const { roster, ...team } of clubs.payload.teams.slice(0, count)) {
      await db.teams.insert({
        ...team,
        nameLowercase: team.name.toLowerCase(),
        rosterSchemaVersion: 1,
      } as TeamRecord);
      await writePlayerRecords(db, team.id, roster as unknown as TeamRoster);
    }
  };

  it("recovers absent players by exact team ID only when the owner opens the save", async () => {
    const save = noLineups.header as unknown as SaveRecord;
    await installTeams();
    await put(save);
    await carryOverAll();
    expect(await isOldSaveThere(save.id)).toBe(true);
    const moved = await gameEngine.carryOver(save);
    const view = moved?.stateSnapshot?.state;
    expect(view).toMatchObject({
      inning: 2,
      score: [1, 0],
      balls: 2,
      strikes: 1,
      outs: 2,
      pitchKey: 12,
      batterIndex: [3, 0],
    });
    expect(view?.lineupOrder[0]).toEqual(clubs.payload.teams[0].roster.lineup.map((p) => p.id));
    expect(view?.rosterPitchers).toEqual([["p_fix_away_p1"], ["p_fix_home_p1"]]);
    expect(await isOldSaveThere(save.id)).toBe(false);
    expect((await playToTheEnd(moved!.id)).gameOver).toBe(true);
  });

  it("keeps the source untouched if one of the original teams is missing", async () => {
    const save = noLineups.header as unknown as SaveRecord;
    await installTeams(1);
    await put(save);
    expect(await gameEngine.carryOver(save)).toBeNull();
    expect(await isOldSaveThere(save.id)).toBe(true);
    expect(await db.engineGames.find().exec()).toHaveLength(0);
  });

  it("leaves a save intact when the matching roster has no pitcher", async () => {
    const save = noLineups.header as unknown as SaveRecord;
    await installTeams();
    await db.players.findOne("p_fix_home_p1").remove();
    await put(save);
    expect(await gameEngine.carryOver(save)).toBeNull();
    expect(await isOldSaveThere(save.id)).toBe(true);
    expect(await db.engineGames.find().exec()).toHaveLength(0);
  });

  it("keeps the saved batting order, overrides and progress when only pitchers are missing", async () => {
    const save = structuredClone(midGame.header) as unknown as SaveRecord;
    const snap = save.stateSnapshot!.state;
    snap.lineupOrder[0].reverse();
    snap.playerOverrides[0]["p_fix_away_1"] = { nickname: "Saved name" };
    await installTeams();
    await put(save);
    const view = (await gameEngine.carryOver(save))?.stateSnapshot?.state;
    expect(view?.lineupOrder[0]).toEqual(snap.lineupOrder[0]);
    expect(view?.playerOverrides[0]["p_fix_away_1"].nickname).toBe("Saved name");
    expect(view?.playLog).toEqual(snap.playLog);
    expect(view?.score).toEqual(snap.score);
    expect(view?.rosterPitchers[0]).toEqual(["p_fix_away_p1"]);
  });

  it("preserves a snapshot that lacks player data", async () => {
    await put(noLineups.header as unknown as SaveRecord);
    await carryOverAll();
    expect(await isOldSaveThere(noLineups.header.id)).toBe(true);
    expect(await db.engineGames.find().exec()).toHaveLength(0);
  });

  it("preserves the original after a failed write and retries conversion", async () => {
    vi.spyOn(appLog, "error").mockImplementation(() => {});
    await put(saveOf("save_1", stateAt(0.4)));
    const write = vi
      .spyOn(db.engineGames.storageInstance, "bulkWrite")
      .mockRejectedValue(new Error("disk full"));
    await carryOverAll();
    expect(await isOldSaveThere("save_1")).toBe(true);
    write.mockRestore();
    await carryOverAll();
    expect(await isOldSaveThere("save_1")).toBe(false);
  });

  it("converts once if the app closed before deleting the source snapshot", async () => {
    vi.spyOn(appLog, "error").mockImplementation(() => {});
    await put(saveOf("save_1", stateAt(0.4)));
    vi.spyOn(SaveStore, "deleteMovedSave").mockRejectedValueOnce(new Error("closed"));
    await carryOverAll();
    expect(await isOldSaveThere("save_1")).toBe(true);
    await carryOverAll();
    expect(await SaveStore.listSaves()).toHaveLength(1);
    expect(await isOldSaveThere("save_1")).toBe(false);
  });

  it("keeps progress when the source snapshot could not be deleted", async () => {
    vi.spyOn(appLog, "error").mockImplementation(() => {});
    const save = saveOf("save_1", stateAt(0.4));
    await put(save);
    vi.spyOn(SaveStore, "deleteMovedSave").mockRejectedValueOnce(new Error("closed"));
    expect((await gameEngine.carryOver(save))?.id).toBe("game_run");
    await playToTheEnd("game_run");
    await carryOverAll();
    expect(await SaveStore.listSaves()).toHaveLength(1);
    expect(await isOldSaveThere("save_1")).toBe(false);
  });

  it("converts the latest revision if an earlier app version writes to the save", async () => {
    const further = stateAt(0.5);
    await put(saveOf("save_1", stateAt(0.4)));
    const deleteOld = SaveStore.deleteMovedSave;
    vi.spyOn(SaveStore, "deleteMovedSave").mockImplementationOnce(async (save) => {
      await SaveStore.updateProgress("save_1", further.pitchKey, {
        stateSnapshot: { state: further, rngState: 1 },
      });
      return deleteOld(save);
    });
    await carryOverAll();
    expect(await SaveStore.listSaves()).toMatchObject([
      { id: "game_run", progressIdx: further.pitchKey },
    ]);
    expect(await isOldSaveThere("save_1")).toBe(false);
  });

  it("respects deletion during conversion", async () => {
    await put(saveOf("save_1", stateAt(0.4)));
    const deleteOld = SaveStore.deleteMovedSave;
    vi.spyOn(SaveStore, "deleteMovedSave").mockImplementationOnce(async (save) => {
      await SaveStore.deleteSave("save_1");
      return deleteOld(save);
    });
    await carryOverAll();
    expect(await SaveStore.listSaves()).toEqual([]);
  });

  it("allows export and deletion from a list that still shows the snapshot", async () => {
    await put(saveOf("save_1", stateAt(0.4)));
    const told = vi.fn();
    const stop = onSavesMoved(told);
    await carryOverAll();
    stop();
    expect(told).toHaveBeenCalledOnce();
    expect(JSON.parse(await SaveStore.exportRxdbSave("save_1")).header.id).toBe("game_run");
    await SaveStore.deleteSave("save_1");
    expect(await SaveStore.listSaves()).toEqual([]);
  });

  it("waits while another tab may still be playing", async () => {
    await put(saveOf("save_now", stateAt(0.4), { updatedAt: Date.now() }));
    await carryOverAll();
    expect(await isOldSaveThere("save_now")).toBe(true);
  });
});

describe("opening a snapshot save", () => {
  it.each([false, true])(
    "shows the right fielding arms immediately when opening a saved game (finished: %s)",
    async (finished) => {
      await put(saveOf("save_1", stateAt(0.4)));
      await carryOverAll();
      let legacy = "";
      let recorded = "";
      await writeStoredDoc(db.engineGames, "game_run", (stored) => {
        const body = structuredClone(stored!.body);
        const view = body.app.view!;
        [legacy, recorded] = view.lineupOrder[1];
        delete view.playerOverrides[1][legacy].throwingHand;
        view.playerOverrides[1][recorded] = {
          ...view.playerOverrides[1][recorded],
          throwingHand: "R",
        };
        body.game.setup.teams[1].players[legacy].bats = "L";
        body.game.setup.teams[1].players[legacy].throws = "R";
        body.game.setup.teams[1].players[recorded].throws = "L";
        if (finished) {
          body.game.snapshot = null;
          view.gameOver = true;
        }
        return { ...stored!, body };
      });
      const opened = await gameEngine.open({ id: "game_run" }, keeping);
      if (!opened.ok) throw new Error(opened.why);
      expect(opened.game.view.playerOverrides[1][legacy].throwingHand).toBe("L");
      expect(opened.game.view.playerOverrides[1][recorded].throwingHand).toBe("L");
      await opened.keeper.stop();
    },
  );

  it("goes on where this tab left it, which can be further than its save", async () => {
    const save = saveOf("save_1", stateAt(0.4), { updatedAt: Date.now() });
    const further = stateAt(0.45);
    await put(save);
    const { id, seed } = save;
    keepLeftGame({
      ...{ id, seed, setup, progressIdx: further.pitchKey },
      stateSnapshot: { state: further, rngState: 7 },
    });
    const moved = await gameEngine.carryOver(save);
    expect(moved).toMatchObject({ id: "game_run", onEngine: true });
    expect(moved?.stateSnapshot?.state.pitchKey).toBe(further.pitchKey);
    // Both the session id and the original snapshot id lead to the same game after reload.
    expect(readLeftGame()).toMatchObject({ id: "game_run", engineGame: { stored: true } });
    expect((await gameEngine.carryOver(save))?.id).toBe("game_run");
  });

  it("can come from an old file, also when the game from it was played on since", async () => {
    const store = makeSaveStore(async () => db);
    await db.teams.bulkInsert(
      ["away", "home"].map((id) => ({
        ...{ id, schemaVersion: 1, createdAt: "", updatedAt: "", name: id, nameLowercase: id },
        ...{ rosterSchemaVersion: 1, metadata: {} },
      })) as never,
    );
    await put(saveOf("save_1", stateAt(0.4)));
    const file = await store.exportRxdbSave("save_1");
    expect(JSON.parse(file).version).toBe(1);
    await carryOverAll();
    await playToTheEnd("game_run");

    const imported = await store.importRxdbSave(file);
    const again = await gameEngine.carryOver(imported);
    expect(again?.id).not.toBe("game_run");
    expect(again?.stateSnapshot?.state).toMatchObject({ gameOver: false, countsAs: "game_run" });
    // The converted session exports in format 3.
    expect(JSON.parse(await store.exportRxdbSave(again!.id)).version).toBe(3);
  });

  it("is kept when a file of the game it became is imported next to it", async () => {
    const store = makeSaveStore(async () => db);
    const save = saveOf("save_1", stateAt(0.4));
    await put(save);
    await carryOverAll();
    const game = (await gameOf("game_run"))!;
    await put(save);
    await storeEngineGameFile(db, { game, events: [], save });
    await carryOverAll();
    expect(await store.listSaves()).toHaveLength(2);
  });

  it("is of a game that was counted and then deleted: it doesn't count again", async () => {
    await put(saveOf("save_1", stateAt(0.4)));
    await db.completedGames.insert({
      ...{ id: "game_run", playedAt: 1, seed: "abc", rngState: null, schemaVersion: 2 },
      ...{ homeTeamId: "home", awayTeamId: "away", homeScore: 3, awayScore: 2, innings: 9 },
    });
    await carryOverAll();
    const [moved] = await SaveStore.listSaves();
    expect(moved.id).not.toBe("game_run");
    expect(moved.stateSnapshot?.state.countsAs).toBe("game_run");
  });

  it("is found where another tab moved it to at the same moment", async () => {
    const save = saveOf("save_1", stateAt(0.4));
    await put(save);
    const deleteOld = SaveStore.deleteMovedSave;
    const file = { carriedFrom: "save_1", carriedAt: 20 };
    vi.spyOn(SaveStore, "deleteMovedSave").mockImplementationOnce(async (stored) => {
      const mine = (await gameOf("game_run"))!;
      const body = { ...mine.body, app: { ...mine.body.app, ...file } };
      await db.engineGames.insert({ ...mine, id: "game_other_tab", body });
      await deleteOld(stored);
      return "gone";
    });
    expect((await gameEngine.carryOver(save))?.id).toBe("game_other_tab");
    expect(await SaveStore.listSaves()).toHaveLength(1);
  });

  it("says so when it was deleted", async () => {
    await expect(gameEngine.carryOver(saveOf("save_1", stateAt(0.4)))).rejects.toThrow(SaveIsGone);
  });

  describe("while tabs share a lock", () => {
    const withLocks = (request: (...args: never[]) => Promise<unknown>) =>
      vi.stubGlobal("navigator", { locks: { request } });
    afterEach(() => vi.unstubAllGlobals());

    it("moves once it has the lock", async () => {
      const request = vi.fn((_: string, _options: object, task: () => Promise<unknown>) => task());
      withLocks(request);
      const save = saveOf("save_1", stateAt(0.4));
      await put(save);
      expect((await gameEngine.carryOver(save))?.id).toBe("game_run");
      expect(request).toHaveBeenCalledOnce();
    });

    it("moves without it when another tab doesn't let go", async () => {
      withLocks(() => Promise.reject(new DOMException("too long", "TimeoutError")));
      const save = saveOf("save_1", stateAt(0.4));
      await put(save);
      expect((await gameEngine.carryOver(save))?.id).toBe("game_run");
    });
  });

  it("is a league game: it is stored for its season and noted there", async () => {
    await addLeagueGame("sg_1");
    const state = { ...stateAt(0.5), gameInstanceId: "sg_1" };
    writeSeasonGameProgress({
      seed: "abc",
      setup: { ...setup, seasonGameId: "sg_1" },
      stateSnapshot: { state, rngState: 5 },
    });
    await carryOverAll();
    expect(await gameOf("sg_1")).toMatchObject({ seasonGameId: "sg_1", status: "live" });
    const note = readSeasonGameProgress("sg_1");
    expect(note?.engineGame?.stored).toBe(true);
    expect(note?.stateSnapshot.state).toMatchObject({ pitchKey: state.pitchKey });
    expect(lastSeasonGameId()).toBe("sg_1");
    expect(await SaveStore.listSaves()).toEqual([]);
  });

  describe("is a league game that was moved before", () => {
    const noteOf = (state: State, chosen?: true): SeasonGameProgress => ({
      ...{ seed: "abc", setup: { ...setup, seasonGameId: "sg_1" }, chosen },
      stateSnapshot: { state: { ...state, gameInstanceId: "sg_1" }, rngState: 5 },
    });
    const pitchStored = async () => (await gameOf("sg_1"))?.body.app.view?.pitchKey;
    beforeEach(async () => {
      await addLeagueGame("sg_1");
      writeSeasonGameProgress(noteOf(stateAt(0.5)));
      await carryOverAll();
    });

    it("commits a chosen checkpoint only after it converts", async () => {
      const chosen = noteOf(stateAt(0.3));
      expect(await carryOverLeagueChoice(db, chosen, new AbortController().signal)).toBe(true);
      expect(await pitchStored()).toBe(stateAt(0.3).pitchKey);
      expect(readSeasonGameProgress("sg_1")?.stateSnapshot.state.pitchKey).toBe(
        stateAt(0.3).pitchKey,
      );
    });

    it.each(["unsupported", "storage full", "cancelled"])(
      "keeps the later checkpoint and database game when the choice fails (%s)",
      async (problem) => {
        const chosen = noteOf(stateAt(0.3));
        const prior = readSeasonGameProgress("sg_1");
        const abort = new AbortController();
        if (problem === "unsupported") chosen.stateSnapshot.state.rosterPitchers = [[], []];
        if (problem === "cancelled") abort.abort();
        const fail =
          problem === "storage full"
            ? vi
                .spyOn(db.engineGames.storageInstance, "bulkWrite")
                .mockRejectedValue(new Error("full"))
            : null;
        try {
          const commit = carryOverLeagueChoice(db, chosen, abort.signal);
          if (problem === "unsupported") await expect(commit).resolves.toBe(false);
          else await expect(commit).rejects.toThrow();
        } finally {
          fail?.mockRestore();
        }
        expect(readSeasonGameProgress("sg_1")).toEqual(prior);
        expect(await pitchStored()).toBe(stateAt(0.5).pitchKey);
      },
    );

    it("and doesn't go back to an older note", async () => {
      writeSeasonGameProgress(noteOf(stateAt(0.3)));
      await carryOverAll();
      expect(await pitchStored()).toBe(stateAt(0.5).pitchKey);
      expect(readSeasonGameProgress("sg_1")).toMatchObject({
        engineGame: { stored: true },
        stateSnapshot: { state: { pitchKey: stateAt(0.5).pitchKey } },
      });
    });

    it("is played at the time on the schedule, which it was begun without", async () => {
      const opened = await gameEngine.open(
        { ...noteOf(stateAt(0.5)), ...readSeasonGameProgress("sg_1")!, id: "sg_1" },
        keeping,
      );
      if (!opened.ok) throw new Error(opened.why);
      await opened.keeper.stop();
      expect(stateAt(0.5).timeOfDay).toBeUndefined();
      expect(opened.game.view.timeOfDay).toBe(scheduledTimeOfDay("abc"));
    });

    it("but does go back when the player chose an older save", async () => {
      const chosen = noteOf(stateAt(0.3), true);
      writeSeasonGameProgress(chosen);
      expect((await gameEngine.carryOver({ ...chosen, id: "" }))?.id).toBe("sg_1");
      expect(await pitchStored()).toBe(stateAt(0.3).pitchKey);
      // Once is enough: from here on it is a game like any other.
      expect(readSeasonGameProgress("sg_1")?.chosen).toBeUndefined();
    });

    it("and does so also after the choice couldn't be stored and it was played on", async () => {
      writeSeasonGameProgress(noteOf(stateAt(0.2), true));
      // A later snapshot records progress without repeating the player's choice.
      writeSeasonGameProgress(noteOf(stateAt(0.3)));
      await carryOverAll();
      expect(await pitchStored()).toBe(stateAt(0.3).pitchKey);
    });

    it("and keeps a result that waits to be counted", async () => {
      await writeStoredDoc(db.engineGames, "sg_1", (game) => ({
        ...game!,
        status: "final" as const,
      }));
      const chosen = noteOf(stateAt(0.3), true);
      expect(await carryOverLeagueChoice(db, chosen, new AbortController().signal)).toBe(false);
      writeSeasonGameProgress(chosen);
      await gameEngine.carryOver({ ...chosen, id: "" });
      expect(await gameOf("sg_1")).toMatchObject({ status: "final" });
      expect(await pitchStored()).toBe(stateAt(0.5).pitchKey);
    });

    it("and stays as it is when the chosen save can't be stored", async () => {
      const chosen = noteOf(stateAt(0.3), true);
      writeSeasonGameProgress(chosen);
      vi.spyOn(db.engineGames.storageInstance, "bulkWrite").mockRejectedValue(new Error("full"));
      await expect(gameEngine.carryOver({ ...chosen, id: "" })).rejects.toThrow();
      vi.restoreAllMocks();
      expect(await pitchStored()).toBe(stateAt(0.5).pitchKey);
    });

    it("removes the stale progress note if storage is full during conversion", async () => {
      localStorage.setItem("seasonGameInProgress:sg_1", JSON.stringify(noteOf(stateAt(0.3))));
      vi.spyOn(localStorage, "setItem").mockImplementation(() => {
        throw new Error("full");
      });
      await carryOverAll();
      vi.restoreAllMocks();
      expect(localStorage.getItem("seasonGameInProgress:sg_1") === null).toBe(true);
      expect(await pitchStored()).toBe(stateAt(0.5).pitchKey);
    });
  });

  it("is a save made in a league game that is over: it goes on as a copy", async () => {
    const save = saveOf("save_1", { ...stateAt(0.5), gameInstanceId: "sg_9" });
    await put(save);
    await carryOverAll();
    expect(await isOldSaveThere("save_1")).toBe(true);
    expect((await gameEngine.carryOver(save))?.id).toBe("copy:save_1:sg_9");
  });
});

describe("saves from real older versions", () => {
  const savesIn = (value: unknown): SaveRecord[] => {
    if (Array.isArray(value)) return value.flatMap(savesIn);
    if (value === null || typeof value !== "object") return [];
    const { stateSnapshot } = value as SaveRecord;
    if (stateSnapshot?.state) return [value as SaveRecord];
    return Object.values(value).flatMap(savesIn);
  };
  const all = [
    inning8.header,
    pinchHitter.header,
    ...savesIn(databaseBeforeNumbers),
    ...savesIn(database),
    ...savesIn(newestDatabase),
  ] as unknown as SaveRecord[];

  it.each(all.map((save) => ({ save, id: save.id })))(
    "$id is played to its end",
    async ({ save }) => {
      const before = save.stateSnapshot!.state;
      const { _rev, _meta, _attachments, _deleted, ...record } = save as never as Record<
        string,
        unknown
      >;
      await put(record as never);
      const moved = await gameEngine.carryOver(save);
      expect(moved?.stateSnapshot?.state).toMatchObject({
        ...{ inning: before.inning, atBat: before.atBat, score: before.score },
        ...{ outs: before.outs, balls: before.balls, strikes: before.strikes },
        ...{ baseLayout: before.baseLayout, gameOver: before.gameOver },
      });
      const end = await playToTheEnd(moved!.id);
      expect(end.gameOver).toBe(true);
      expect(end.score[0]).toBeGreaterThanOrEqual(before.score[0]);
      expect(end.score[1]).toBeGreaterThanOrEqual(before.score[1]);
    },
  );
});
