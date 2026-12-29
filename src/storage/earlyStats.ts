import {
  getAllCollectionDocuments,
  type InternalStoreDocType,
  type RxStorageInstance,
  writeSingle,
} from "rxdb";

import { changeRawRecords, getRawDatabaseName } from "./rawIndexedDb";

type InternalStore = RxStorageInstance<InternalStoreDocType, unknown, unknown>;
type StatRow = Record<string, unknown>;

/**
 * The app of March 17 to 20, 2026 stored career stats under the same version number, 0, but with
 * a second player key. `field` is what only that layout has.
 */
const EARLY_LAYOUTS: Record<string, { field: string; convert: (row: StatRow) => StatRow }> = {
  batterGameStats: {
    field: "playerKey",
    convert: ({ playerKey: _, ...row }) => row,
  },
  pitcherGameStats: {
    field: "pitcherKey",
    convert: ({ pitcherKey: _, pitcherId, ...row }) => ({
      ...row,
      playerId: row.playerId ?? pitcherId,
    }),
  },
};

/**
 * Brings career stats from those days into today's layout. RxDB would refuse to open the whole
 * database (DB6), because it takes a layout with a known number for one that never changes.
 *
 * The records change all at once or not at all, and the old layout is forgotten only after that,
 * so this can be cut short anywhere and starts over the next time. Call it before the collections
 * are added.
 */
export async function convertEarlyStats({
  internalStore,
}: {
  internalStore: unknown;
}): Promise<void> {
  const store = internalStore as InternalStore;
  for (const previous of await getAllCollectionDocuments(store)) {
    const { name, version, schema } = previous.data;
    const early = Object.hasOwn(EARLY_LAYOUTS, name) ? EARLY_LAYOUTS[name] : undefined;
    if (!early || version !== 0 || !(early.field in schema.properties)) continue;
    await changeRawRecords(getRawDatabaseName(name, version), early.convert);
    await writeSingle(
      store,
      { previous, document: { ...previous, _deleted: true } },
      "forget-early-layout",
    );
  }
}
