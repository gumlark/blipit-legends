/**
 * A database saved by an older version of the app must open and read the same after any change.
 *
 * Each file in databases/ is every IndexedDB store of the real app, copied from Chromium by
 * e2e/tests/record-database.spec.ts on the day in its name. Add recordings, never replace them. Each
 * has a test file of its own.
 *
 * What the app showed for it that day is in the .shown.json file beside it.
 *
 * New fields are fine. Any other failure means that a player with that database loses something, so
 * fix the code. If a change renames or replaces a field on purpose, translate the recorded rows here,
 * in the same pull request, and leave the recordings alone.
 */
import type { PlayerLook } from "@blipit/league";
import {
  finalGameNumber,
  hasPlayoffs,
  isShirtNumber,
  parseLook,
  PLAYER_FACES,
  seasonProblemOf,
} from "@blipit/league";
import { GameHistoryStore } from "@feat/careerStats/storage/gameHistoryStore";
import { CustomTeamStore } from "@feat/customTeams/storage/customTeamStore";
import { fillLooks } from "@feat/customTeams/storage/fillLooks";
import { EngineGameStore } from "@feat/engineGames/storage/engineGameStore";
import type { HeadlessGameOptions } from "@feat/gameplay/sim/headless";
import { LeagueStore } from "@feat/league/storage/leagueStore";
import { deriveStandings } from "@feat/league/utils/deriveStandings";
import { SaveStore } from "@feat/saves/storage/saveStore";
import { existsSync, readFileSync, writeFileSync } from "fs";
import path from "path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { _resetDbSingletonForTests, type DbCollections, getDb } from "@storage/db";

/** The league games that are really played, and all that were begun by the real engine. */
const games = vi.hoisted(() => ({ real: new Set<string>(), begun: [] as string[] }));

/** The engine only notices a value such as how rested a pitcher is once he throws. */
const expectNumbers = (value: unknown, where: string): void => {
  if (typeof value === "number") expect(value, where).toSatisfy(Number.isFinite);
  else if (value && typeof value === "object")
    for (const [key, inner] of Object.entries(value)) expectNumbers(inner, `${where} ${key}`);
};

// This is about what is saved, so most games are made up. But the real engine begins each of them,
// for which it reads both teams with all their pitchers.
vi.mock("@feat/gameplay/engineAdapter", async (importActual) => {
  const actual = await importActual<typeof import("@feat/gameplay/engineAdapter")>();
  const { start } = await import("@feat/gameplay/engineAdapter/simulation");
  const { setUpGame, withOwnRandomness } = await import("@feat/gameplay/sim/setUpGame");
  const { playMadeUpGame } = await import("./madeUpGame");
  return {
    ...actual,
    runEngineGameSim: async (options: HeadlessGameOptions) => {
      const { setup } = options;
      games.begun.push(setup.seasonGameId!);
      if (games.real.has(setup.seasonGameId!)) return actual.runEngineGameSim(options);
      const { running } = withOwnRandomness(setup.seed, () => start(setUpGame(setup), 1, false));
      for (const team of running.game.setup.teams) expectNumbers(team, team.name);
      return playMadeUpGame(options);
    },
  };
});

type Row = Record<string, unknown> & { id: string };

interface RecordedStore {
  name: string;
  keyPath: string;
  autoIncrement: boolean;
  indexes: {
    name: string;
    keyPath: string | string[];
    unique: boolean;
    multiEntry: boolean;
  }[];
  rows: Row[];
}

interface RecordedDatabase {
  name: string;
  version: number;
  stores: RecordedStore[];
}

interface Recording {
  /** The marker that older versions kept beside the database. */
  epoch?: string;
  databases: RecordedDatabase[];
}

const RECORDINGS = path.join(__dirname, "databases");
const TIMEOUT_MS = 60_000;

/** Where an app keeps the games it plays on the snapshot and session formats. */
const SNAPSHOT_GAMES = ["saves", "events"];
const ENGINE_GAMES = ["engineGames", "engineEvents"];

/** Deleted rows stay in the store, marked "1". */
const STILL_THERE = "0";

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

async function restore({ name, version, stores }: RecordedDatabase): Promise<void> {
  const opening = indexedDB.open(name, version);
  opening.onupgradeneeded = () => {
    for (const { name: storeName, keyPath, autoIncrement, indexes, rows } of stores) {
      const store = opening.result.createObjectStore(storeName, { keyPath, autoIncrement });
      for (const index of indexes) store.createIndex(index.name, index.keyPath, index);
      for (const row of rows) store.put(row);
    }
  };
  (await done(opening)).close();
}

/** What the app saved in a collection, without the fields the database library keeps for itself. */
function recordedRows(recording: Recording): Map<keyof DbCollections, Row[]> {
  const collections = new Map<keyof DbCollections, Row[]>();
  for (const { name, stores } of recording.databases) {
    const collection = name.split("--").at(-1)!;
    if (collection.startsWith("_")) continue;
    const rows = stores.find((store) => store.name === "docs")!.rows;
    collections.set(
      collection as keyof DbCollections,
      rows
        .filter((row) => row._deleted === STILL_THERE)
        .map(({ _meta, _rev, _deleted, _attachments, ...row }) => row as Row),
    );
  }
  return collections;
}

const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : 1);

/**
 * Compares with a recording, allowing new fields. The first run of a new recording writes the file
 * and fails, so that nobody records by accident and the file gets read before it's committed.
 */
function expectRecorded(file: string, value: unknown): void {
  if (!existsSync(file)) {
    writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
    throw new Error(`Wrote ${file}. Check that it is right, then run the test again.`);
  }
  const plain: unknown = JSON.parse(JSON.stringify(value));
  expect(plain).toMatchObject(JSON.parse(readFileSync(file, "utf8")) as object);
}

type OldLook = Omit<Partial<PlayerLook>, "height" | "beard"> & { height: number; beard: number[] };

/**
 * Call it from one test file per recording: the database library can't open a database again after
 * closing it in the same process, so the tests below share one, and each file gets its own process.
 *
 * @param realDays On so many days, from the one that is under way, the games are really played.
 */
export function describeOldDatabase(name: string, { realDays = 0 } = {}): void {
  describe(`the database recorded on ${name}`, () => {
    const file = path.join(RECORDINGS, `${name}.json`);
    const recording = JSON.parse(readFileSync(file, "utf8")) as Recording;

    beforeAll(async () => {
      if (recording.epoch) localStorage.setItem("ballgame:schemaEpoch", recording.epoch);
      await Promise.all(recording.databases.map(restore));
    });

    afterAll(_resetDbSingletonForTests);

    it(
      "opens with no saved field lost or changed",
      async () => {
        const db = await getDb();
        const rowsBefore = recordedRows(recording);
        const mayBeEmpty = rowsBefore.get("engineGames")?.length ? SNAPSHOT_GAMES : ENGINE_GAMES;
        for (const [collection, recorded] of rowsBefore) {
          if (!mayBeEmpty.includes(collection))
            expect(recorded.length, `${collection} was recorded empty`).toBeGreaterThan(0);
          const docs = await db[collection].find().exec();
          const rows = docs.map((doc) => doc.toJSON() as unknown as Row);
          expect(rows.length, collection).toBe(recorded.length);
          // A newer version may add fields to a row, but not drop or change one.
          expect(rows.sort(byId), collection).toMatchObject(recorded.sort(byId));
        }
      },
      TIMEOUT_MS,
    );

    it(
      "shows the same teams, saves, standings and career stats",
      async () => {
        const teams = await CustomTeamStore.listCustomTeams();
        const saves = await SaveStore.listSaves();
        const season = (await LeagueStore.getActiveSeason())!;
        const seasonTeams = await LeagueStore.getSeasonTeams(season.id);
        const seasonGames = await LeagueStore.getSeasonGames(season.id, "completed");
        const teamsWithGames = recordedRows(recording)
          .get("completedGames")!
          .flatMap((game) => [game.homeTeamId as string, game.awayTeamId as string]);

        const playerWithStats = (collection: "batterGameStats" | "pitcherGameStats") =>
          recordedRows(recording).get(collection)![0].playerId as string;

        const shown = {
          teams: teams.map(({ id, name, roster }) => ({
            id,
            name,
            lineup: roster.lineup.map((player) => player.name),
            bench: roster.bench?.map((player) => player.name),
            pitchers: roster.pitchers.map((player) => player.name),
          })),
          saves: saves.map(({ name, progressIdx, inningSnapshot, scoreSnapshot }) => ({
            name,
            progressIdx,
            inningSnapshot,
            scoreSnapshot,
          })),
          season: { name: season.name, day: season.currentGameDay, seed: season.masterSeed },
          standings: deriveStandings(
            seasonGames,
            seasonTeams.map((team) => team.id),
            season.rulesetVersion,
          ),
          careers: await Promise.all(
            [...new Set(teamsWithGames)].sort().map(async (id) => ({
              id,
              summary: await GameHistoryStore.getTeamCareerSummary(id),
              batting: await GameHistoryStore.getTeamCareerBattingStats(id),
              pitching: await GameHistoryStore.getTeamCareerPitchingStats(id),
              battingLeaders: await GameHistoryStore.getTeamBattingLeaders(id, { minAbForAvg: 1 }),
              pitchingLeaders: await GameHistoryStore.getTeamPitchingLeaders(id, {
                minOutsForEra: 1,
              }),
            })),
          ),
          batter: await GameHistoryStore.getPlayerCareerBatting(playerWithStats("batterGameStats")),
          pitcher: await GameHistoryStore.getPlayerCareerPitching(
            playerWithStats("pitcherGameStats"),
          ),
        };

        expectRecorded(path.join(RECORDINGS, `${name}.shown.json`), shown);
      },
      TIMEOUT_MS,
    );

    it("opens every unfinished session in the recorded database", async () => {
      const games = recordedRows(recording).get("engineGames") ?? [];
      for (const { id, seasonGameId } of games.filter(({ status }) => status === "live"))
        expect(await EngineGameStore.open(id)).toMatchObject({
          ok: true,
          seasonGameId: seasonGameId || null,
        });
    });

    it("has a shirt number saved for every player, different within each team", async () => {
      const players = await (await getDb()).players.find().exec();
      const shirts = players.map(({ teamId, jerseyNumber }) => `${teamId} ${jerseyNumber}`);
      expect(players.every(({ jerseyNumber }) => isShirtNumber(jerseyNumber))).toBe(true);
      expect(new Set(shirts).size).toBe(players.length);
    });

    it("has a look saved for every player, with a face that no teammate has", async () => {
      const players = await (await getDb()).players.find().exec();
      expect(players.every(({ look }) => parseLook(look))).toBe(true);
      const faces = players.map(({ teamId, look }) => `${teamId} ${look!.face}`);
      // Only relievers may share one, on a team with more players than there are faces.
      const teams = new Set(players.map(({ teamId }) => teamId));
      const crowded = [...teams].reduce((over, id) => {
        const size = players.filter(({ teamId }) => teamId === id).length;
        return over + Math.max(0, size - PLAYER_FACES.length);
      }, 0);
      expect(new Set(faces).size).toBe(players.length - crowded);
    });

    it("has hair and a beard for every player, and nobody is given them twice", async () => {
      const players = await (await getDb()).players.find().exec();
      for (const { look } of players)
        expect(look).toMatchObject({
          groomed: true,
          features: { hair: expect.any(String), beard: expect.any(String) },
        });
      expect(await fillLooks((await getDb()).players)).toBe(0);
    });

    const looks = path.join(RECORDINGS, `${name}.looks.json`);
    it.runIf(existsSync(looks))("keeps the looks that 3D gave before they were saved", async () => {
      // Worked out by the game as it was before looks were saved (f9696975). Saving rounds to 0.01.
      const before = JSON.parse(readFileSync(looks, "utf8")) as Record<string, OldLook>;
      const players = await (await getDb()).players.find().exec();
      expect(players).toHaveLength(Object.keys(before).length);
      for (const { id, look } of players) {
        const { height, beard, ...rest } = before[id];
        expect(look).toMatchObject(rest);
        expect(look!.height).toBeCloseTo(height, 1);
        const { goatee, full, scruff } = look!.beard;
        [goatee, full, scruff].forEach((is, i) => expect(is).toBeCloseTo(beard[i], 1));
      }
    });

    const problemOf = async (id: string) =>
      seasonProblemOf(
        (await (await getDb()).seasons.findOne(id).exec())!,
        await LeagueStore.getSeasonGames(id),
        await LeagueStore.getSeasonTeams(id),
      );

    // Last, because it changes the database.
    it(
      "can finish its league",
      async () => {
        const { id } = (await LeagueStore.getActiveSeason())!;
        expect(await problemOf(id), "before").toBeNull();
        const planned = await LeagueStore.getSeasonGames(id);
        const left = planned.filter(({ status }) => status !== "completed");
        const today = Math.min(...left.map(({ gameDay }) => gameDay));
        const real = left.filter(({ gameDay }) => gameDay < today + realDays);
        real.forEach((game) => games.real.add(game.id));
        await LeagueStore.playAhead({ seasonId: id, withPlayoffs: true });

        const season = await (await getDb()).seasons.findOne(id).exec();
        const finished = await LeagueStore.getSeasonGames(id, "completed");
        const teams = await LeagueStore.getSeasonTeams(id);
        expect(games.begun.sort(), "games that the engine began").toEqual(
          finished
            .map((game) => game.id)
            .filter((gameId) => !planned.some((g) => g.id === gameId && g.status === "completed"))
            .sort(),
        );
        // Only a real game has stat lines for its batters.
        const lines = await (await getDb()).batterGameStats.find().exec();
        for (const { id: gameId } of left)
          expect(lines.filter((line) => line.gameId === gameId).length >= 18, gameId).toBe(
            games.real.has(gameId),
          );
        if (realDays > 0)
          expect(
            new Set(real.flatMap((game) => [game.homeSeasonTeamId, game.awaySeasonTeamId])).size,
            "teams in a real game",
          ).toBe(teams.length);
        const seedById = new Map(finished.map((game) => [game.id, game.derivedSeed]));
        expect(
          planned.filter((game) => seedById.get(game.id) !== game.derivedSeed),
          "games that lost the seed they were scheduled with",
        ).toEqual([]);
        const finals = finished.filter((game) => finalGameNumber(game) !== null);
        const decider = finals.sort((a, b) => a.gameDay - b.gameDay).at(-1);
        // The winner of the final's last game, or first place in seasons without a final.
        const [champion] = deriveStandings(
          decider ? [{ ...decider, id: "decider" }] : finished,
          teams.map((team) => team.id),
          season!.rulesetVersion,
        );
        expect(finals.length > 0, "a final only where one is planned").toBe(hasPlayoffs(season!));
        expect(finished.length - finals.length).toBeGreaterThanOrEqual(planned.length);
        expect(season?.status).toBe("complete");
        expect(season?.championTeamId).toBe(champion.seasonTeamId);
        expect(finished).toHaveLength((await LeagueStore.getSeasonGames(id)).length);
        expect(await problemOf(id), "after").toBeNull();
      },
      TIMEOUT_MS,
    );
  });
}
