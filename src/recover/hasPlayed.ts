import { listRawDatabases, readRawRecords } from "@storage/rawIndexedDb";

/** The same collections that the old address's own offer of a copy goes by. */
const PLAYED = /--\d+--(seasons|saves|engineGames)$/;

/**
 * Whether there is a game or a season in the profile in use. It reads what is stored as it is, so
 * that a database from an old version is neither upgraded nor created by a mere question.
 */
export async function hasPlayed(): Promise<boolean> {
  for (const name of await listRawDatabases()) {
    if (!PLAYED.test(name)) continue;
    const rows = (await readRawRecords(name, "docs")) as { _deleted?: unknown }[];
    if (rows.some(({ _deleted }) => _deleted !== "1" && _deleted !== true)) return true;
  }
  return false;
}
