import { directory, validName } from "@storage/progressProfile";
import { deleteRawDatabase } from "@storage/rawIndexedDb";

/** The one database that a copy is being written to. Not part of the portable preferences. */
const UNFINISHED_COPY = "blipit:unfinished-copy";

/** Before the first write, so that a copy cut off by a closed app is found again. */
export const noteUnfinishedCopy = (name: string): void =>
  localStorage.setItem(UNFINISHED_COPY, name);

/**
 * Deletes what is left of a copy that never came into use. Only call it while recovery owns the
 * lock. It goes by the note alone, never by what looks unused: were the list of games lost, a
 * player's only game would look unused too.
 */
export async function dropUnfinishedCopy(): Promise<void> {
  const name = localStorage.getItem(UNFINISHED_COPY);
  if (!name) return;
  const { active, previous } = directory();
  const inUse = [active, ...previous].some((profile) => profile.name === name);
  if (!inUse && validName(name) && name !== "ballgame" && "databases" in indexedDB) {
    const prefix = `rxdb-dexie-${name}--`;
    for (const database of await indexedDB.databases())
      if (database.name?.startsWith(prefix)) await deleteRawDatabase(database.name);
  }
  localStorage.removeItem(UNFINISHED_COPY);
}
