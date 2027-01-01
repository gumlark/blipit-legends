import { isEraseUnfinished, markEraseFinished, markEraseStarted } from "./eraseMark";
import { exclusive, isProfileKey, PROFILE_KEY, releaseFailedGame } from "./progressProfile";
import { CAPTURED_AT, REMIND_AFTER, SHORTCUT_COPY, VERIFIED_DESTINATION } from "./progressReminder";
import { deleteRawDatabases } from "./rawIndexedDb";

// These belong to this installation or tab, so a portable backup doesn't include them.
// Keep privacy choices, device safety limits, and offline downloads.
const local = new Set([
  "ballgame:hasDatabase",
  "ballgame:import-in-progress:v1",
  "battingPractice",
  "pitchingLessonDone",
  "battingProgress",
  "practiceButton",
  "homePicture",
  "decisionHelpOpen",
  "countTipDismissed",
  "blipit:pitch-notes",
  "_newEngineTrial",
  CAPTURED_AT,
  REMIND_AFTER,
  SHORTCUT_COPY,
  VERIFIED_DESTINATION,
]);
const session = new Set([
  "ballgame:dataUpgradeRetried",
  "ballgame:leagueOpenedFrom",
  "broadcast.unseenPitch.v1",
  "pausedAt",
  "resumeAfterHelp",
  "mainTheme",
]);

function progressKeys(storage: Storage, tab: boolean) {
  const keys: string[] = [];
  const extra = tab ? session : local;
  const prefix = tab ? "returnToSpot:" : "ballgame:import-started-at:";
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key && (isProfileKey(key, tab) || extra.has(key) || key.startsWith(prefix))) keys.push(key);
  }
  return keys;
}

/**
 * Only the confirmation on the failed-upgrade screen may call this. If it fails after it started
 * to delete, `isEraseUnfinished` stays true, on this device and after a reload, until it works.
 *
 * @param finishing To finish an erase that stopped halfway. If another tab has finished it since,
 *   this deletes nothing: what is there now is new.
 */
export async function eraseProgress(finishing = false): Promise<boolean> {
  if (!navigator.locks || typeof globalThis.indexedDB?.databases !== "function") return false;
  await releaseFailedGame();
  return exclusive(async () => {
    if (finishing && !isEraseUnfinished()) return true;
    // Check both storage areas before deleting anything. Keep the directory, which
    // also contains earlier drafts, until the databases have actually gone.
    const settings = progressKeys(localStorage, false);
    const drafts = progressKeys(sessionStorage, true);
    markEraseStarted(settings);
    await deleteRawDatabases();
    for (const key of settings) localStorage.removeItem(key);
    for (const key of drafts) sessionStorage.removeItem(key);
    localStorage.removeItem(PROFILE_KEY);
    if (
      localStorage.getItem(PROFILE_KEY) !== null ||
      progressKeys(localStorage, false).length ||
      progressKeys(sessionStorage, true).length
    )
      throw new Error("Some settings or drafts remain.");
    markEraseFinished();
    return true;
  });
}
