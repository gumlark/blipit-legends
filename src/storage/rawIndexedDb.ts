import { expectNoDatabase } from "./deviceSpace";
import { databaseName, validName } from "./progressProfile";

/**
 * Direct access to the IndexedDB databases behind RxDB, for when RxDB itself can't open them.
 *
 * The Dexie storage keeps one IndexedDB database per collection and schema version, named
 * `rxdb-dexie-<database>--<version>--<collection>`. While an upgrade is unfinished both the
 * old and the new version exist.
 */

const prefixOf = (database: string) => `rxdb-dexie-${database}--`;
const NAME_PREFIX = prefixOf(databaseName());

const toPromise = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const finished = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    // An error always ends in an abort, and only then does the transaction know its error.
    tx.onabort = () => reject(tx.error);
  });

/** `database` is the RxDB database's own name, for one that may not be the player's current one. */
export const getRawDatabaseName = (
  collection: string,
  version: number,
  database?: string,
): string => `${database ? prefixOf(database) : NAME_PREFIX}${version}--${collection}`;

/** What an app from before March 17, 2026 left, unchanged. See earlyDatabase.ts. */
export const getEarlyOriginalsName = (database?: string): string =>
  getRawDatabaseName("before-march-17", 0, database);

const INTERNAL_DATABASE = getRawDatabaseName("_rxdb_internal", 0);

/** Opens a database only if it exists: a plain `open` would create it. */
const openExisting = (name: string): Promise<IDBDatabase | null> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(name);
    let missing = false;
    request.onupgradeneeded = () => {
      missing = true;
      request.transaction?.abort();
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => (missing ? resolve(null) : reject(request.error));
  });

const withDatabase = async <T>(
  name: string,
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction) => Promise<T>,
): Promise<T | null> => {
  const db = await openExisting(name);
  if (!db) return null;
  try {
    const stores = [...db.objectStoreNames];
    return stores.length > 0 ? await run(db.transaction(stores, mode)) : null;
  } finally {
    db.close();
  }
};

/** The active profile only. A backup must never mix two profiles. */
export const listRawDatabases = async (): Promise<string[]> => {
  // Firefox before 126 can't list databases, so look in RxDB's own list of collections there.
  if (!("databases" in indexedDB)) {
    const rows = await withDatabase(INTERNAL_DATABASE, "readonly", (tx) =>
      toPromise<{ context?: string; data?: { name: string; version: number } }[]>(
        tx.objectStore("docs").getAll(),
      ),
    );
    const collections = (rows ?? []).flatMap(({ context, data }) =>
      context === "collection" && data ? [getRawDatabaseName(data.name, data.version)] : [],
    );
    const early = await openExisting(getEarlyOriginalsName());
    early?.close();
    const others = early ? [getEarlyOriginalsName()] : [];
    return rows ? [...new Set([INTERNAL_DATABASE, ...collections, ...others])].sort() : [];
  }
  return (await indexedDB.databases())
    .flatMap(({ name }) => (name?.startsWith(NAME_PREFIX) ? [name] : []))
    .sort();
};

/** Ids of all records in a collection's database. Empty when there is no such database. */
export const readRawRecordIds = async (name: string): Promise<Set<string>> => {
  const ids = await withDatabase(name, "readonly", (tx) =>
    toPromise(tx.objectStore("docs").getAllKeys()),
  );
  return new Set((ids ?? []).map(String));
};

/** All records of a store, deleted ones included. Empty when there is no such database. */
export const readRawRecords = async (name: string, store: string): Promise<unknown[]> =>
  (await withDatabase(name, "readonly", (tx) =>
    tx.objectStoreNames.contains(store)
      ? toPromise<unknown[]>(tx.objectStore(store).getAll())
      : Promise.resolve([]),
  )) ?? [];

/**
 * Adds records to a database of our own that RxDB doesn't know, by store: all of them, or none if
 * anything goes wrong. Creates the database, with these stores, if there is none.
 */
export const addRawRecords = async (
  name: string,
  stores: readonly string[],
  records: Record<string, unknown[]>,
): Promise<void> => {
  const opening = indexedDB.open(name, 1);
  opening.onupgradeneeded = () => {
    for (const store of stores) opening.result.createObjectStore(store, { keyPath: "id" });
  };
  const db = await toPromise(opening);
  try {
    const tx = db.transaction(stores, "readwrite", { durability: "strict" });
    const done = finished(tx);
    for (const [store, rows] of Object.entries(records))
      for (const row of rows) tx.objectStore(store).put(row);
    await done;
  } finally {
    db.close();
  }
};

/**
 * Replaces every record of a collection by what `change` makes of it: all of them, or none if
 * anything goes wrong. It may not change the primary key.
 */
export const changeRawRecords = async (
  name: string,
  change: (record: Record<string, unknown>) => Record<string, unknown>,
): Promise<void> => {
  await withDatabase(name, "readwrite", async (tx) => {
    const done = finished(tx);
    const request = tx.objectStore("docs").openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      cursor.update(change(cursor.value));
      cursor.continue();
    };
    await done;
  });
};

/** Empties a database but leaves it in place, because RxDB may have it open. */
export const clearRawDatabase = async (name: string): Promise<void> => {
  await withDatabase(name, "readwrite", async (tx) => {
    for (const store of tx.objectStoreNames) tx.objectStore(store).clear();
    await finished(tx);
  });
};

/**
 * Empties a collection's database, but only if it holds exactly `records` as `readRawRecords` read
 * them. Answers false, with nothing changed, when another tab wrote to it since.
 */
export const clearRawDatabaseIfUnchanged = async (
  name: string,
  records: readonly unknown[],
): Promise<boolean> => {
  const cleared = await withDatabase(name, "readwrite", async (tx) => {
    const done = finished(tx);
    const unchanged =
      JSON.stringify(await toPromise(tx.objectStore("docs").getAll())) === JSON.stringify(records);
    if (unchanged) for (const store of tx.objectStoreNames) tx.objectStore(store).clear();
    await done;
    return unchanged;
  });
  return cleared ?? true;
};

export interface RawBackup {
  format: "ballgame-raw-backup";
  version: 1;
  createdAt: string;
  /** Rows by database name and then by store name, exactly as they are stored. */
  databases: Record<string, Record<string, unknown[]>>;
}

/** Copies every record as it is stored. Reads only. */
export const readRawBackup = async (): Promise<RawBackup> => {
  const databases: RawBackup["databases"] = {};
  for (const name of await listRawDatabases()) {
    const rows = await withDatabase(name, "readonly", async (tx) => {
      const stores = [...tx.objectStoreNames].map(
        async (store) => [store, await toPromise(tx.objectStore(store).getAll())] as const,
      );
      return Object.fromEntries(await Promise.all(stores));
    });
    databases[name] = rows ?? {};
  }
  return {
    format: "ballgame-raw-backup",
    version: 1,
    createdAt: new Date().toISOString(),
    databases,
  };
};

/** A blocked request can still finish later, but we cannot report success now. */
export const deleteRawDatabase = (name: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onblocked = () => reject(new Error("Another window still has the database open."));
    request.onerror = () => reject(request.error);
  });

/** Include interrupted imports that never made it into the directory. RxDB's own
 * list alone cannot identify them, so an exhaustive erase requires enumeration. */
const allProfiles = async (): Promise<string[]> =>
  (await indexedDB.databases()).flatMap(({ name }) => {
    const profile = name && /^rxdb-dexie-([^-]+)--\d+--.+$/.exec(name)?.[1];
    return name && profile && validName(profile) ? [name] : [];
  });

/** Only after confirmation. One database that can't be deleted doesn't keep the others. The
 * catalogs go last, and only once every collection has gone, so that what is left can be found. */
export const deleteRawDatabases = async (): Promise<void> => {
  const names = await allProfiles();
  expectNoDatabase();
  const catalog = (name: string) => name.endsWith("--_rxdb_internal");
  const deleteAll = async (some: string[]) => {
    const results = await Promise.allSettled(some.map(deleteRawDatabase));
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
  };
  await deleteAll(names.filter((name) => !catalog(name)));
  await deleteAll(names.filter(catalog));
  if ((await allProfiles()).length) throw new Error("Some saved data remains.");
};
