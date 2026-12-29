import { canCarryOver, canFillIn } from "@feat/gameplay/utils/canCarryOver";
import { leagueGameIdOfSave } from "@feat/leagues/utils/leagueSave";
import { saveToReplace } from "@feat/saves/storage/saveLimit";

import type { SaveRecord } from "@storage/types";

import type { TeamIds } from "./teamIds";

/** An unfinished old game whose save doesn't say who plays, as before February 25, 2026. */
const lacksPlayers = ({ onEngine, stateSnapshot }: SaveRecord): boolean =>
  !onEngine &&
  (!stateSnapshot || (!stateSnapshot.state.gameOver && !canCarryOver(stateSnapshot.state)));

/**
 * True for an old game that can't be converted. One that lacks its players can still be opened
 * while both of its teams are on this device, except for a league game. One left in its first half
 * inning can be empty. A finished one can still be looked at.
 *
 * @param teamIds Without them the save gets the benefit of the doubt: trying to open it is safe.
 */
export const isTooOldToPlay = (save: SaveRecord, teamIds: TeamIds): boolean =>
  lacksPlayers(save) &&
  (!save.stateSnapshot ||
    leagueGameIdOfSave(save) !== null ||
    (teamIds !== null && !canFillIn(save.stateSnapshot.state, teamIds)));

/** The saves that count toward the limit. One that lacks its players takes no room. */
export const savesThatCount = (saves: readonly SaveRecord[]): SaveRecord[] =>
  saves.filter((save) => !lacksPlayers(save));

/**
 * The save that a new one would push out, or null while there is room. One that lacks its players
 * would always be the first to go, so it stays until it is opened or deleted.
 */
export const saveToPushOut = (saves: readonly SaveRecord[]): SaveRecord | null =>
  saveToReplace(savesThatCount(saves));
