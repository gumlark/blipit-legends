/**
 * A backup file must open in every later version. These files hold the databases that were recorded
 * from older versions (`src/test/safetyNet/databases`), and one is a real download. When this fails
 * after a change, fix the change: players keep these files as their only copy.
 */
import "fake-indexeddb/auto";

import { encodeFile } from "@gumlark/blipit-saves";
import { readdirSync, readFileSync } from "fs";
import path from "path";
import { DecompressionStream } from "stream/web";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { COLLECTION_CONFIGS, openTransferDatabase } from "@storage/db";
import { databaseName } from "@storage/progressProfile";

import { restore, reviewFile, withVerifiedProfile } from "./portable";

type Row = Record<string, unknown> & { id: string };
type Tables = Record<string, { version: number; records: Row[] }>;
interface Recording {
  databases: { name: string; stores: { name: string; rows: Row[] }[] }[];
}

const SAFETY_NET = path.join(__dirname, "../test/safetyNet");
const RECORDINGS = readdirSync(path.join(SAFETY_NET, "databases")).filter((file) =>
  /^[^.]+\.json$/.test(file),
);
const FILES = readdirSync(path.join(SAFETY_NET, "backups"));
/** The oldest layout and the newest. */
const READ_AGAIN = ["2026-12-22.json", "2026-12-24-release.json"];
const TIMEOUT_MS = 60_000;

// Browsers have both of these, jsdom neither.
vi.stubGlobal("DecompressionStream", DecompressionStream);
Object.defineProperty(navigator, "locks", {
  configurable: true,
  value: {
    request: async (_: string, ...rest: unknown[]) =>
      (rest.at(-1) as (lock: object) => unknown)({}),
  },
});

const pack = async (tables: Tables) =>
  new Uint8Array(
    await encodeFile({
      game: "legends",
      kind: "progress",
      schemaVersion: 1,
      data: { prefs: { local: {}, tab: {} }, tables },
    }),
  ).buffer;

const emptyTables = (): Tables =>
  Object.fromEntries(
    Object.entries(COLLECTION_CONFIGS).map(([key, { schema }]) => [
      key,
      { version: schema.version, records: [] },
    ]),
  );

/** What a backup made on the recorded device would have held. */
const recordedTables = (file: string): Tables => {
  const text = readFileSync(path.join(SAFETY_NET, "databases", file), "utf8");
  const tables = emptyTables();
  for (const { name, stores } of (JSON.parse(text) as Recording).databases) {
    const [, version, collection] = name.split("--");
    if (!(collection in tables)) continue;
    const records = stores
      .find((store) => store.name === "docs")!
      .rows.filter((row) => row._deleted === "0")
      // A backup leaves out the last two, see importedTeams.integration.test.ts.
      .map(({ _meta, _rev, _deleted, _attachments, source, roster, ...row }) => row as Row);
    tables[collection] = { version: Number(version), records };
  }
  return tables;
};

const byId = (a: Row, b: Row) => (a.id < b.id ? -1 : 1);

const readBack = async (): Promise<Record<string, Row[]>> => {
  const db = await openTransferDatabase(databaseName());
  try {
    const rows: Record<string, Row[]> = {};
    for (const [key, collection] of Object.entries(db.collections)) {
      const docs = await collection.find().exec();
      rows[key] = docs.map((doc) => doc.toJSON() as Row).sort(byId);
    }
    return rows;
  } finally {
    await db.close();
  }
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe("a backup from an older version", () => {
  it.each(RECORDINGS)(
    "restores everything saved in %s",
    async (file) => {
      const tables = recordedTables(file);
      expect(tables.seasonGames.records).toHaveLength(56);
      const pending = await reviewFile(await pack(tables));
      const expectEverythingIn = (now: Record<string, Row[]>) => {
        for (const [key, { records }] of Object.entries(tables)) {
          expect(now[key], key).toHaveLength(records.length);
          // A newer version may add fields to a row, but not drop or change one.
          expect(now[key], key).toMatchObject(records.sort(byId));
        }
      };
      const upgraded = Object.entries(pending.progress.tables);
      expectEverythingIn(
        Object.fromEntries(
          upgraded.map(([key, { records }]) => [key, (records as Row[]).toSorted(byId)]),
        ),
      );
      // Ends with an error unless the new database holds exactly these rows.
      await restore(pending);
      expect(databaseName()).toMatch(/^ballgameimport/);
      if (!READ_AGAIN.includes(file)) return;
      expectEverythingIn(await readBack());

      // It can still be checked against the receipt of the move before the original is removed.
      const receipt = { ...pending, name: databaseName(), canRemove: true };
      await expect(withVerifiedProfile(receipt, async () => "same")).resolves.toBe("same");

      // The same file is still the same copy.
      const again = await reviewFile(await pack(recordedTables(file)));
      await expect(restore(again)).rejects.toThrow(/already in use/);
    },
    TIMEOUT_MS,
  );

  it.each(FILES)(
    "restores the season and the game left partway in the real file %s",
    async (file) => {
      const content = new Uint8Array(readFileSync(path.join(SAFETY_NET, "backups", file)));
      const pending = await reviewFile(content.buffer);
      expect(pending.summary).toMatch(/1 season · .*1 saved game .*Moved House/);
      await restore(pending);
      const { engineGames, seasonGames } = await readBack();
      const left = engineGames.filter((game) => game.status === "live");
      expect(left).toHaveLength(1);
      expect(seasonGames.map(({ id }) => id)).toContain(left[0].seasonGameId);
      expect(localStorage.getItem("gameView")).toBe('"classic"');
    },
    TIMEOUT_MS,
  );

  it("takes each step up to today's layout, and leaves out what a step drops", async () => {
    const steps = COLLECTION_CONFIGS.teams.migrationStrategies as unknown as Record<
      number,
      (row: Row) => Row | null
    >;
    const tables = recordedTables("2026-12-22.json");
    tables.teams.version = 1;
    const [first, second] = tables.teams.records;
    first.autogen = { version: 1, theme: "x", paritySeed: "seed" };
    const last = vi
      .spyOn(steps, 6)
      .mockImplementation((row) => (row.id === second.id ? null : row));
    const { progress, fingerprint, stored } = await reviewFile(await pack(tables));
    last.mockRestore();
    // The steps change what is stored, and not which copy this is.
    const plain = await reviewFile(await pack(tables));
    expect(fingerprint).toBe(plain.fingerprint);
    expect(stored).not.toBe(plain.stored);
    const teams = progress.tables.teams;
    expect(teams.version).toBe(COLLECTION_CONFIGS.teams.schema.version);
    expect(teams.records).toHaveLength(13);
    expect(teams.records.find(({ id }) => id === first.id)).toMatchObject({
      autogen: { version: 1, theme: "x", parity: "mixed", baseSeed: "seed" },
    });
  });

  it("opens without a collection that didn't exist yet, but not without one that did", async () => {
    vi.resetModules();
    vi.doMock("@storage/db", async (original) => {
      const actual = await original<typeof import("@storage/db")>();
      const { seasons } = actual.COLLECTION_CONFIGS;
      return { ...actual, COLLECTION_CONFIGS: { ...actual.COLLECTION_CONFIGS, trades: seasons } };
    });
    const later = await import("./portable");
    const { progress } = await later.reviewFile(await pack(emptyTables()));
    expect(progress.tables).toHaveProperty("trades.records", []);
    const { seasons: _, ...incomplete } = emptyTables();
    await expect(later.reviewFile(await pack(incomplete))).rejects.toThrow(/incomplete/);
    vi.doUnmock("@storage/db");
  });
});

it("refuses an older file with something else in place of a record", async () => {
  const tables = recordedTables("2026-12-22.json");
  tables.teams.records.push(null as unknown as Row);
  await expect(reviewFile(await pack(tables))).rejects.toThrow(/damaged/);
});

describe("a backup from a newer version", () => {
  it("asks for an update of the game", async () => {
    const newerLayout = emptyTables();
    newerLayout.teams.version++;
    await expect(reviewFile(await pack(newerLayout))).rejects.toThrow(/newer version.*Update/);
    const newCollection = { ...emptyTables(), trades: { version: 0, records: [] } };
    await expect(reviewFile(await pack(newCollection))).rejects.toThrow(/newer version.*Update/);
  });
});
