import {
  keptSeasonGameIds,
  readSeasonGameProgress,
} from "@feat/leagues/storage/seasonGameProgress";

import { getDb } from "@storage/db";

/** Load the adapter for conversion only when there are snapshot saves or league notes. */
export const moveOldGames = async (): Promise<void> => {
  const isOld = (id: string) => !readSeasonGameProgress(id)?.engineGame;
  const db = await getDb();
  if (!(await db.saves.findOne().exec()) && !keptSeasonGameIds().some(isOld)) return;
  const { carryOverAll } = await import("@feat/gameplay/engineAdapter");
  await carryOverAll();
};
