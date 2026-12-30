import { readLeftGame } from "@feat/saves/storage/leftGame";
import { readStartedGame } from "@feat/saves/storage/startedGame";
import { transferPair } from "@gumlark/blipit-core/progress";
import { normalizeMangoQuery, prepareQuery, type RxCollection } from "rxdb";

import { getDb } from "@storage/db";
import { copiedThrough, REMIND_AFTER } from "@storage/progressReminder";

// Check the live storage index instead of a possibly stale tab cache. Return no document data.
// Updating a game or advancing an existing season also counts, even if no new record was added.
async function changed<T>(collection: RxCollection<T>, since: number) {
  const schema = collection.schema.jsonSchema;
  const selector = since ? { _deleted: false, "_meta.lwt": { $gt: since } } : { _deleted: false };
  const query = normalizeMangoQuery(schema, { selector, limit: 1 } as Parameters<
    typeof normalizeMangoQuery<T>
  >[1]);
  return (await collection.storageInstance.count(prepareQuery(schema, query))).count > 0;
}

/** Home only. Look solely at this browser's current profile and the tab that can transfer it. */
export async function progressDestination(origin: string): Promise<string | null> {
  const pair = transferPair(origin);
  if (pair?.from !== origin) return null;
  try {
    if (Number(localStorage.getItem(REMIND_AFTER)) > Date.now()) return null;
    const since = copiedThrough(pair.to);
    // A first save can be interrupted. A tab-only game has no database write time, so an
    // older receipt cannot safely rule it out. A deleted checkpoint must stay deleted.
    if (readStartedGame() || readLeftGame()?.engineGame?.stored === false) return pair.to;
    const db = await getDb();
    if (
      (await changed(db.seasons, since)) ||
      (await changed(db.saves, since)) ||
      (await changed(db.engineGames, since))
    )
      return pair.to;
    if (
      since &&
      (await changed(db.seasons, 0)) &&
      ((await changed(db.seasonGames, since)) ||
        (await changed(db.seasonTeams, since)) ||
        (await changed(db.seasonPlayerState, since)))
    )
      return pair.to;
  } catch {
    // Home remains usable if the device cannot read its progress.
  }
  return null;
}
