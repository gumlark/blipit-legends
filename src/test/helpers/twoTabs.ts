import { createRxDatabase, overwritable, type RxCollection, type RxCollectionCreator } from "rxdb";
import { getRxStorageDexie } from "rxdb/plugins/storage-dexie";
import { getRxStorageMemory } from "rxdb/plugins/storage-memory";
import { onTestFinished } from "vitest";

import type { BallgameDb } from "@storage/db";

import { createTestDb } from "./db";

type Name = keyof BallgameDb & string;

/** What each tab has for itself. */
const OWN: Name[] = ["teams", "players", "seasons", "seasonTeams", "completedGames"];
/** Both tabs share these, because RxDB allows 16 collections in one page. */
const SHARED: Name[] = ["batterGameStats", "pitcherGameStats", "saves", "engineGames"];

let count = 0;

/**
 * The teams and what they played, as two tabs have them: one new IndexedDB, and neither hears of
 * the other's writes. Needs "fake-indexeddb/auto". They are closed when the test is over.
 */
export async function openTwoTabs(): Promise<[BallgameDb, BallgameDb]> {
  const model = await createTestDb(getRxStorageMemory());
  const schemasOf = (names: Name[]) =>
    Object.fromEntries(
      names.map((name) => {
        const { schema, migrationStrategies } = model[name] as RxCollection;
        return [name, { schema: schema.jsonSchema, migrationStrategies } as RxCollectionCreator];
      }),
    );
  const [own, all] = [schemasOf(OWN), schemasOf([...OWN, ...SHARED])];
  await model.close();

  const name = `two-tabs-${++count}`;
  const open = async (schemas: Record<string, RxCollectionCreator>) => {
    const { isDevMode } = overwritable;
    // RxDB only allows a second instance in one page in dev mode.
    overwritable.isDevMode = () => true;
    try {
      const tab = await createRxDatabase({
        ...{ name, storage: getRxStorageDexie() },
        ...{ multiInstance: false, ignoreDuplicate: true },
      });
      onTestFinished(() => tab.close().then(() => undefined));
      await tab.addCollections(schemas);
      return tab as unknown as BallgameDb;
    } finally {
      overwritable.isDevMode = isDevMode;
    }
  };
  const first = await open(all);
  const second = await open(own);
  for (const shared of SHARED) Object.assign(second, { [shared]: first[shared] });
  return [first, second];
}
