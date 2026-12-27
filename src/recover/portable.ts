import { decodeBackup, encodeBackup } from "@gumlark/blipit-core/progress";
import { decodeFile, encodeFile } from "@gumlark/blipit-saves";
import type { RxCollection } from "rxdb";
import { createAjv } from "rxdb/plugins/validate-ajv";

import { type BallgameDb, COLLECTION_CONFIGS, openTransferDatabase } from "@storage/db";
import {
  databaseName,
  directory,
  exclusive,
  type Preferences,
  preferences,
  selectProfile,
  validatePreferences,
} from "@storage/progressProfile";

type Key = keyof typeof COLLECTION_CONFIGS;
type Row = { id: string };
type Tables = Record<Key, { version: number; records: Row[] }>;
type Data = { tables: Tables; prefs: Preferences };
const keys = Object.keys(COLLECTION_CONFIGS) as Key[];
const validators = new Map<Key, (value: unknown) => boolean>();
const ajv = createAjv({ strict: false });
const collection = (db: BallgameDb, key: Key) =>
  db.collections[key] as unknown as RxCollection<Row>;

function validate(data: Data) {
  validatePreferences(data?.prefs);
  if (!data.tables || Object.keys(data.tables).length !== keys.length)
    throw new Error("This backup is incomplete.");
  for (const key of keys) {
    const table = data.tables[key];
    const schema = COLLECTION_CONFIGS[key].schema;
    if (table?.version !== schema.version || !Array.isArray(table.records))
      throw new Error("This backup requires a different version of Legends.");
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
async function read(db: BallgameDb): Promise<Tables> {
  const tables = {} as Tables;
  for (const key of keys) {
    const c = collection(db, key);
    const records = (await c.find().exec()).map((doc) => doc.toJSON()).sort(compare);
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
export const backup = async () => encodeBackup(stamp.game, await readProgress());
export const backupFile = async () => encodeFile({ ...stamp, data: await readProgress() });
export const review = async (file: string) => checkProgress(await decodeBackup(file, stamp.game));
export const reviewFile = async (file: ArrayBuffer) => checkProgress(await decodeFile(file, stamp));

async function checkProgress({ data, created }: { data: unknown; created: string }) {
  const progress = data as Data;
  validate(progress);
  const bytes = new TextEncoder().encode(canonical(progress));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const fingerprint = Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, "0")).join(
    "",
  );
  const count = (name: Key) => progress.tables[name].records.length;
  return {
    progress,
    created,
    fingerprint,
    summary:
      count("seasons") +
      " seasons · " +
      count("teams") +
      " teams · " +
      count("saves") +
      " saves · " +
      count("engineGames") +
      " engine games · " +
      count("completedGames") +
      " results",
  };
}

/** Never import into the active database. Close and reopen the copy so verification
 * reads persisted rows, not the RxDB document cache. */
export function restore(request: Awaited<ReturnType<typeof review>>) {
  return exclusive(async () => {
    const { progress, fingerprint } = request;
    const current = directory();
    if (current.active.fingerprint === fingerprint)
      throw new Error("This copy is already in use. Your newer progress is safe.");
    if (current.previous.some((p) => p.fingerprint === fingerprint))
      throw new Error("You already have this copy. Select it from earlier progress.");
    const name = "ballgameimport" + crypto.randomUUID().replaceAll("-", "");
    let db = await openTransferDatabase(name);
    try {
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
    } catch (error) {
      // Only the newly allocated database can be discarded on a failed import.
      if (databaseName() !== name) await db.remove().catch(() => undefined);
      throw error;
    } finally {
      await db.close().catch(() => undefined);
    }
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
