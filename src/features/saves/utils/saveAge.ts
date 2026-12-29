import { canCarryOver } from "@feat/gameplay/utils/canCarryOver";
import { saveToReplace } from "@feat/saves/storage/saveLimit";

import type { SaveRecord } from "@storage/types";

/**
 * True for an old game that can't be converted: saves from before February 25, 2026 don't say who
 * plays, and those left in their first half inning can be empty. A finished one can still be looked
 * at.
 */
export const isTooOldToPlay = ({ onEngine, stateSnapshot }: SaveRecord): boolean =>
  !onEngine &&
  (!stateSnapshot || (!stateSnapshot.state.gameOver && !canCarryOver(stateSnapshot.state)));

/**
 * The save that a new one would push out, or null while there is room. One that is too old to play
 * can't be played last, so it would always be the first to go. It stays until it is deleted.
 */
export const saveToPushOut = (saves: readonly SaveRecord[]): SaveRecord | null =>
  saveToReplace(saves.filter((save) => !isTooOldToPlay(save)));
