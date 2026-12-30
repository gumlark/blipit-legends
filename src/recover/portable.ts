import { decodeBackup, encodeBackup } from "@gumlark/blipit-core/progress";
import { decodeFile, encodeFile } from "@gumlark/blipit-saves";
import type { RxCollection } from "rxdb";
import { createAjv } from "rxdb/plugins/validate-ajv";

import { type BallgameDb, COLLECTION_CONFIGS, openTransferDatabase } from "@storage/db";
import { isEraseUnfinished } from "@storage/eraseMark";
import {
  databaseName,
  directory,
  exclusive,
  type Preferences,
  preferences,
  selectProfile,
  validatePreferences,
} from "@storage/progressProfile";
import { copiedThrough, SHORTCUT_COPY } from "@storage/progressReminder";
import type { TeamRecord } from "@storage/types";

import { noRoomFor, ranOutOfRoom } from "./room";
import { dropUnfinishedCopy, noteUnfinishedCopy } from "./unfinishedCopy";

type Key = keyof typeof COLLECTION_CONFIGS;
type Row = { id: string };
type Tables = Record<Key, { version: number; records: Row[] }>;
type Data = { tables: Tables; prefs: Preferences };
type Upgrade = (row: Record<string, unknown>) => unknown;
const keys = Object.keys(COLLECTION_CONFIGS) as Key[];
/** In every file since the first (2.2.0). A collection added later is missing in older files:
 * leave it out of this list, and they open with it empty. */
const inEveryFile: Key[] = [
  "saves",
  "events",
  "teams",
  "players",
  "completedGames",
  "batterGameStats",
  "pitcherGameStats",
  "seasons",
  "seasonTeams",
  "seasonGames",
  "seasonPlayerState",
  "engineGames",
  "engineEvents",
];
const validators = new Map<Key, (value: unknown) => boolean>();
const ajv = createAjv({ strict: false });
const collection = (db: BallgameDb, key: Key) =>
  db.collections[key] as unknown as RxCollection<Row>;

const NEWER =
  "This backup was made by a newer version of Legends. Update the game, then try again.";

/** Brings the records of an older file to today's layout, with the same steps as the database. */
async function upgrade(data: Data): Promise<Data> {
  const { tables } = data ?? {};
  if (!tables || inEveryFile.some((key) => !tables[key]))
    throw new Error("This backup is incomplete.");
  if (Object.keys(tables).some((key) => !keys.includes(key as Key))) throw new Error(NEWER);
  const upgraded = {} as Tables;
  for (const key of keys) {
    const { schema, ...config } = COLLECTION_CONFIGS[key];
    const table = tables[key] ?? { version: schema.version, records: [] };
    const { version } = table;
    if (!Number.isInteger(version) || version < 0 || !Array.isArray(table.records))
      throw new Error("This backup is damaged.");
    if (version > schema.version) throw new Error(NEWER);
    if (version === schema.version) {
      upgraded[key] = table;
      continue;
    }
    const steps = (config as { migrationStrategies?: Record<number, Upgrade> }).migrationStrategies;
    const records: Row[] = [];
    for (const old of table.records) {
      if (!old || typeof old !== "object") throw new Error("This backup is damaged.");
      // The steps may change the record they get. The file itself stays as it is.
      let row: unknown = structuredClone(old);
      for (let next = version + 1; row && next <= schema.version; next++) {
        const step = steps?.[next];
        if (!step) throw new Error("This backup is too old for this version of Legends.");
        row = await step(row as Record<string, unknown>);
      }
      // As in the database, a step that returns nothing drops the record, and undefined is no value.
      if (row) records.push(JSON.parse(JSON.stringify(row)) as Row);
    }
    upgraded[key] = { version: schema.version, records: records.sort(compare) };
  }
  return { ...data, tables: upgraded };
}

function validate(data: Data) {
  validatePreferences(data?.prefs);
  for (const key of keys) {
    const table = data.tables[key];
    const schema = COLLECTION_CONFIGS[key].schema;
    let valid = validators.get(key);
    if (!valid) {
      valid = ajv.compile({ ...schema, additionalProperties: false });
      validators.set(key, valid);
    }
    const ids = new Set<string>();
    for (const row of table.records) {
      if (!row?.id || ids.has(row.id) || !valid(row))
        throw new Error("Invalid or duplicate records in " + key + ".");
      ids.add(row.id);
    }
  }
}
const compare = (a: Row, b: Row) => (a.id < b.id ? -1 : a.id === b.id ? 0 : 1);
/**
 * Leaves out what the layout doesn't name, which the game doesn't read either. Teams imported from a
 * file by an older version have two such fields, and with them no backup could be made.
 */
function known(key: Key, row: Row): Row {
  const { properties } = COLLECTION_CONFIGS[key].schema;
  if (Object.keys(row).every((field) => Object.hasOwn(properties, field))) return row;
  return Object.fromEntries(
    Object.entries(row).filter(([field]) => Object.hasOwn(properties, field)),
  ) as Row;
}

async function read(db: BallgameDb): Promise<Tables> {
  const tables = {} as Tables;
  for (const key of keys) {
    const c = collection(db, key);
    const records = (await c.find().exec()).map((doc) => known(key, doc.toJSON())).sort(compare);
    tables[key] = { version: c.schema.version, records };
  }
  return tables;
}

const canonical = (data: unknown) =>
  JSON.stringify(data, (_key, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a === b ? 0 : 1)))
      : value,
  );

async function snapshot() {
  const db = await openTransferDatabase(databaseName());
  try {
    const data = { tables: await read(db), prefs: preferences() };
    validate(data);
    return data;
  } finally {
    await db.close();
  }
}
// A read-only file is still useful when the browser lacks Web Locks.
const readProgress = () => (navigator.locks ? exclusive(snapshot) : snapshot());

const stamp = { game: "legends", kind: "progress", schemaVersion: 1 } as const;
// The cross-window protocol carries strings. Files only use the binary container.
export async function prepareHandoff() {
  const capture = async () => ({ name: databaseName(), data: await snapshot() });
  const { name, data } = navigator.locks ? await exclusive(capture) : await capture();
  const payload = await encodeBackup(stamp.game, data);
  const { fingerprint, summary, created } = await review(payload);
  return { payload, receipt: { name, fingerprint, summary, created } };
}
export type Receipt = Awaited<ReturnType<typeof prepareHandoff>>["receipt"];
export const backupFile = async () => encodeFile({ ...stamp, data: await readProgress() });
/** A file of a copy that isn't in use yet, with the records as they came. */
export const copyFile = ({ data }: { data: object }) => encodeFile({ ...stamp, data });
export const review = async (file: string) => checkProgress(await decodeBackup(file, stamp.game));
export const reviewFile = async (file: ArrayBuffer) => checkProgress(await decodeFile(file, stamp));

async function digest(data: unknown): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical(data)));
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, "0")).join("");
}

/** When something was last played or changed, or 0. Teams that came with the game don't count. */
function lastPlayed(rows: Tables): number {
  const times = [
    ...rows.engineGames.records.map((row) => (row as { updated?: number }).updated),
    ...rows.saves.records.map((row) => (row as { updatedAt?: number }).updatedAt),
    ...rows.completedGames.records.map((row) => (row as { playedAt?: number }).playedAt),
    ...rows.seasonGames.records.map((row) => (row as { completedAt?: number }).completedAt),
    ...rows.seasons.records.map((row) => (row as { createdAt?: number }).createdAt),
  ];
  return times.reduce<number>((latest, time) => Math.max(latest, Number(time) || 0), 0);
}

async function checkProgress({ data, created }: { data: unknown; created: string }) {
  const progress = await upgrade(data as Data);
  validate(progress);
  // Of the records as they came, so that a file stays the same copy after a later upgrade.
  const fingerprint = await digest(data);
  const rows = progress.tables;
  const count = (n: number, word: string) => n + " " + word + (n === 1 ? "" : "s");
  const games = rows.engineGames.records.filter((row) => "status" in row && row.status === "live");
  const names = rows.seasons.records.flatMap((row) =>
    "name" in row && typeof row.name === "string" ? [row.name] : [],
  );
  const items = [
    count(rows.seasons.records.length, "season"),
    count(rows.teams.records.length, "team"),
    count(games.length + rows.saves.records.length, "saved game"),
    count(rows.completedGames.records.length, "result"),
  ];
  const latest = games.reduce<null | Row>(
    (newest, game) =>
      !newest ||
      ("updated" in newest && "updated" in game && Number(game.updated) > Number(newest.updated))
        ? game
        : newest,
    null,
  );
  const view = (
    latest as {
      body?: { app?: { view?: { inning?: number; teamLabels?: string[]; score?: number[] } } };
    } | null
  )?.body?.app?.view;
  if (names.length) items.push(names.slice(0, 3).join(", "));
  if (
    view &&
    Number.isInteger(view.inning) &&
    Array.isArray(view.score) &&
    view.score.length === 2 &&
    view.score.every(Number.isFinite)
  ) {
    const labels = view.teamLabels;
    const matchup =
      Array.isArray(labels) &&
      labels.length === 2 &&
      labels.every((label) => typeof label === "string")
        ? labels.join(" vs ") + ", "
        : "";
    items.push(matchup + "inning " + view.inning + ", " + view.score.join("–"));
  }
  if (!view) {
    const saves = rows.saves.records as Array<{
      id: string;
      updatedAt: number;
      inningSnapshot?: { inning: number };
      scoreSnapshot?: { away: number; home: number };
      setup?: { awayTeam: string; homeTeam: string };
    }>;
    const last = [...saves].sort((a, b) => b.updatedAt - a.updatedAt)[0];
    const score = last?.scoreSnapshot;
    if (
      last?.inningSnapshot &&
      Number.isInteger(last.inningSnapshot.inning) &&
      score &&
      Number.isFinite(score.away) &&
      Number.isFinite(score.home)
    ) {
      const matchup =
        typeof last.setup?.awayTeam === "string" && typeof last.setup.homeTeam === "string"
          ? last.setup.awayTeam + " vs " + last.setup.homeTeam + ", "
          : "";
      items.push(
        matchup + "inning " + last.inningSnapshot.inning + ", " + score.away + "–" + score.home,
      );
    }
  }
  return {
    progress,
    data: data as object,
    size: JSON.stringify(rows).length,
    created,
    fingerprint,
    summary: items.join(" · "),
    played: lastPlayed(rows),
  };
}

/** Never import into the active database. Close and reopen the copy so verification
 * reads persisted rows, not the RxDB document cache. */
export function restore(request: Awaited<ReturnType<typeof review>>) {
  return exclusive(async () => {
    const { progress, fingerprint } = request;
    const current = directory();
    // The note of a copy can outlive its records, when the browser erased them.
    if (current.active.fingerprint === fingerprint && (await holds(current.active.name, progress)))
      throw new Error("This copy is already in use. Your newer progress is safe.");
    for (const saved of current.previous)
      if (saved.fingerprint === fingerprint && (await holds(saved.name, progress)))
        throw new Error("You already have this copy. Select it from earlier progress.");
    await dropUnfinishedCopy().catch(() => {
      throw new Error(
        "Part of an earlier try is still here. Close this page, open it again, then try again. Your progress is safe.",
      );
    });
    const problem = await noRoomFor(canonical(progress.tables).length);
    if (problem) throw new Error(problem);
    const name = "ballgameimport" + crypto.randomUUID().replaceAll("-", "");
    let db: BallgameDb | undefined;
    try {
      // These two write as well, so a full device can already stop here.
      noteUnfinishedCopy(name);
      db = await openTransferDatabase(name);
      for (const key of keys) {
        const { records } = progress.tables[key];
        const store = collection(db, key);
        for (let index = 0; index < records.length; index += 250) {
          const result = await store.bulkInsert(records.slice(index, index + 250));
          if (result.error.length) throw new Error("Could not save every record in " + key + ".");
        }
      }
      await db.close();
      db = await openTransferDatabase(name);
      const persisted = await read(db);
      if (canonical(persisted) !== canonical(progress.tables))
        throw new Error("The saved copy could not be verified.");
      selectProfile({ name, fingerprint }, progress.prefs);
      return name;
    } catch (error) {
      // `dropUnfinishedCopy` can't list databases in older versions of Firefox. RxDB's own way needs
      // to write, which a full device refuses, so it is only for them.
      if (!("databases" in indexedDB) && databaseName() !== name)
        await db?.remove().catch(() => undefined);
      throw ranOutOfRoom(error) ?? error;
    } finally {
      await db?.close().catch(() => undefined);
      await dropUnfinishedCopy().catch(() => undefined);
    }
  });
}

/** Whether a profile still has records of every kind that the copy has. */
async function holds(name: string, { tables }: Data) {
  // Opening a database that is gone would create it, empty.
  const gone =
    "databases" in indexedDB &&
    !(await indexedDB.databases()).some((db) => db.name?.startsWith("rxdb-dexie-" + name + "--"));
  if (gone) return keys.every((key) => !tables[key].records.length);
  let db: BallgameDb | undefined;
  try {
    db = await openTransferDatabase(name);
    const kept = await read(db);
    // Resuming a save from before the engine moves it: the game and its plays leave their old places.
    const movedFrom = new Set(
      (kept.engineGames.records as Array<{ body?: { app?: { carriedFrom?: string } } }>).map(
        (row) => row.body?.app?.carriedFrom,
      ),
    );
    const moved = tables.saves.records.some((row) => movedFrom.has(String(row.id)));
    // A finished game keeps its result and drops its plays, so `engineGames` speaks for both.
    return keys.every(
      (key) =>
        !tables[key].records.length ||
        kept[key].records.length ||
        key === "engineEvents" ||
        (moved && (key === "saves" || key === "events")),
    );
  } catch {
    // What can't be read is no reason to refuse a copy: nothing is deleted by taking it.
    return false;
  } finally {
    await db?.close().catch(() => undefined);
  }
}

/**
 * Whether this very copy is the game in use here, from a move whose answer never reached the old
 * address. Then the old address can be told now. It may have been played on since.
 */
export function isInUse({ progress, fingerprint }: Awaited<ReturnType<typeof review>>) {
  return exclusive(async () => {
    const { active } = directory();
    // The note alone proves nothing: the browser can lose the records and keep it.
    return active.fingerprint === fingerprint && (await holds(active.name, progress));
  });
}

/** What is on this address now, to set beside a copy. Null when nothing was played. */
export function current() {
  return exclusive(async () => {
    const data = await snapshot();
    const { summary, played } = await checkProgress({ data, created: "" });
    return played ? { summary, played } : null;
  });
}

/** The two teams that the game adds by itself on a first visit. */
const DEMO_TEAM = /^ct_demo_/;
/** Notes of something begun and not saved yet. */
const BEGUN = /^(?:teamDraft:|seasonGameInProgress|gameBeingSaved$|gameLeft$|league_wizard_v1$)/;

/**
 * Whether nothing of the player's own is here: no games, no drafts, no earlier copy, and no team
 * but the game's own two, left as they came.
 */
export function isEmpty() {
  return exclusive(async () => {
    if (isEraseUnfinished() || directory().previous.length) return false;
    const { tables, prefs } = await snapshot();
    if ([prefs.local, prefs.tab].some((values) => Object.keys(values).some((k) => BEGUN.test(k))))
      return false;
    const untouched = new Set<string>();
    for (const team of tables.teams.records as unknown as TeamRecord[])
      // Every change a player makes to a team sets a new `updatedAt`.
      if (DEMO_TEAM.test(team.id) && team.createdAt === team.updatedAt && !team.metadata?.archived)
        untouched.add(team.id);
    return keys.every((key) =>
      tables[key].records.every((row) => {
        if (key === "teams") return untouched.has(String(row.id));
        return key === "players" && untouched.has(String((row as { teamId?: unknown }).teamId));
      }),
    );
  });
}

export async function switchBack(name: string) {
  await exclusive(async () => {
    const saved = directory().previous.find((item) => item.name === name);
    if (!saved) throw new Error("Refresh to see earlier progress.");
    // The original profile may contain only settings if the player has never opened the game.
    if (saved.name !== "ballgame" && indexedDB.databases) {
      const dbs = await indexedDB.databases();
      if (!dbs.some((db) => db.name?.startsWith("rxdb-dexie-" + name + "--")))
        throw new Error("This earlier copy is no longer available on your device.");
    }
    selectProfile(saved, saved.prefs);
  });
}

/** Run only on a launch via the old installed icon after the directory cutover.
 * Nothing here transfers, removes or switches a profile. Read errors stay in recovery.
 * An old hostname or the initial import fingerprint can both be out of date. */
export async function canForwardShortcut(destination: string) {
  return exclusive(async () => {
    const before = directory();
    if (isEraseUnfinished() || before.previous.length) return false;
    const data = await snapshot();
    if (Object.keys(data.prefs.tab).length) return false;
    if (
      !keys.some((key) => data.tables[key].records.length) &&
      !Object.keys(data.prefs.local).length
    )
      return true;
    if (!copiedThrough(destination)) return false;
    const { fingerprint } = await checkProgress({ data, created: "" });
    return (
      localStorage.getItem(SHORTCUT_COPY) === JSON.stringify([before.active.name, fingerprint]) &&
      databaseName() === before.active.name &&
      canonical(preferences()) === canonical(data.prefs)
    );
  });
}
