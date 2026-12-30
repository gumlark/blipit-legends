import { isEraseUnfinished } from "./eraseMark";

// This file must stay independent of the game. Both entry points use it before opening RxDB.
export const PROFILE_LOCK = "blipit-legends-progress";
export const PROFILE_KEY = "blipit:legends:profiles";
// Backup files name these keys. Keep a key that the game stops using, or older files won't open.
const localKeys = new Set([
  "ballgame:demoSeedDone",
  "ballgame:demoRosters",
  "ballgame:studioIntroSeen",
  "seasonGameInProgress",
  "seasonGameWasLast",
  "broadcastSettings",
  "broadcastBanterHeard",
  "broadcastBetaNoteSeen",
  "broadcastIntroduced",
  "broadcastFinishOff",
  "gameView",
  "exhibitionTimeOfDay",
  "managerMode",
  "managedTeam",
  "strategy",
  "managerDecisionValues",
  "decisionSeconds",
  "gameDetailsOpen",
  "speed",
  "announcementVolume",
  "alertVolume",
  "musicVolume",
  "musicVolumeBeforeMute",
  "alertVolumeBeforeMute",
  "announcementVolumeBeforeMute",
  "playByPlayEveryPitch",
]);
const tabKeys = new Set([
  "gameLeft",
  "gameBeingSaved",
  "league_wizard_v1",
  "leagueGameChoicesFollowed",
]);
export const isProfileKey = (key: string, tab: boolean) =>
  // Unsaved teams are on the device, or in the tab when that is full.
  /^teamDraft:.+$/.test(key) ||
  (tab ? tabKeys.has(key) : localKeys.has(key) || /^seasonGameInProgress:.+$/.test(key));

type Values = Record<string, string>;
export type Preferences = { local: Values; tab: Values };
type Profile = { name: string; fingerprint?: string };
type Saved = Profile & { prefs: Preferences; left: string };
type Directory = { active: Profile; previous: Saved[]; rollback?: Preferences };

const read = (storage: Storage, tab: boolean): Values => {
  const values: Values = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key && isProfileKey(key, tab)) values[key] = storage.getItem(key)!;
  }
  return values;
};
export const preferences = (): Preferences => ({
  local: read(localStorage, false),
  tab: read(sessionStorage, true),
});

export function validatePreferences(prefs: Preferences): void {
  for (const [values, tab] of [
    [prefs?.local, false],
    [prefs?.tab, true],
  ] as const) {
    if (!values || typeof values !== "object" || Array.isArray(values))
      throw new Error("Invalid settings.");
    for (const [key, value] of Object.entries(values)) {
      if (!isProfileKey(key, tab) || typeof value !== "string")
        throw new Error(
          "This backup has a setting that this version of Legends doesn't know. Update the game, then try again.",
        );
    }
  }
}
const replace = (storage: Storage, tab: boolean, values: Values) => {
  for (const key of Object.keys(read(storage, tab))) storage.removeItem(key);
  for (const [key, value] of Object.entries(values)) {
    storage.setItem(key, value);
    if (storage.getItem(key) !== value) throw new Error("Could not verify the settings.");
  }
};
const apply = (prefs: Preferences) => {
  validatePreferences(prefs);
  replace(localStorage, false, prefs.local);
  replace(sessionStorage, true, prefs.tab);
};
const legacy: Directory = { active: { name: "ballgame" }, previous: [] };
export const validName = (name: string) => /^ballgame(?:import[a-f0-9]{32})?$/.test(name);
export function directory(): Directory {
  const stored = localStorage.getItem(PROFILE_KEY);
  if (!stored) return legacy;
  const result: Directory = JSON.parse(stored);
  if (
    !Array.isArray(result.previous) ||
    ![result.active, ...result.previous].every((p) => p && validName(p.name))
  )
    throw new Error("The saved games list is unreadable.");
  return result;
}
export function databaseName(): string {
  // A browser that blocks local storage can still open the original IndexedDB.
  try {
    return directory().active.name;
  } catch (error) {
    if (error instanceof DOMException && error.name === "SecurityError") return "ballgame";
    throw error;
  }
}
function write(record: Directory) {
  const serialized = JSON.stringify(record);
  localStorage.setItem(PROFILE_KEY, serialized);
  if (localStorage.getItem(PROFILE_KEY) !== serialized)
    throw new Error("Could not select the saved games.");
}

/** Only call while the game is starting or recovery owns the lock. A stopped
 * switch always returns to the database and preferences that were in use. */
export function undoInterruptedSwitch() {
  let record: Directory;
  try {
    record = directory();
  } catch (error) {
    if (error instanceof DOMException && error.name === "SecurityError") return;
    throw error;
  }
  if (!record.rollback) return;
  apply(record.rollback);
  write({ active: record.active, previous: record.previous });
}

export function selectProfile(next: Profile, prefs: Preferences) {
  // Finishing it would erase the newly selected games too.
  if (isEraseUnfinished())
    throw new Error("Erasing your data isn't finished. Open the game and finish that first.");
  const before = directory();
  if (!validName(next.name) || next.name === before.active.name || before.rollback)
    throw new Error("Reload this page before switching.");
  validatePreferences(prefs);
  const old = preferences();
  const previous = [
    { ...before.active, prefs: old, left: new Date().toISOString() },
    ...before.previous.filter((p) => p.name !== next.name),
  ];
  // The original database stays in place. Commit the pointer last in one storage operation.
  write({ ...before, rollback: old });
  try {
    apply(prefs);
    write({ active: { name: next.name, fingerprint: next.fingerprint }, previous });
  } catch (error) {
    undoInterruptedSwitch();
    throw error;
  }
}

/** Each game holds a shared lock until it leaves. A failed upgrade cannot write
 * again without reloading, so it can give up its own lock before asking to erase. */
let leave: (() => Promise<unknown>) | undefined;
export class ProgressInUse extends Error {}

export async function releaseFailedGame() {
  if (!leave) return;
  // Keep this tab's lock if another game is already open. The exclusive
  // request below also checks for tabs that open during the handoff.
  const { held } = await navigator.locks.query();
  if (held?.filter(({ name }) => name === PROFILE_LOCK).length !== 1) throw new ProgressInUse();
  await leave();
  leave = undefined;
}

export async function holdProfile(start: () => Promise<void>) {
  if (!navigator.locks) return start();
  const held = navigator.locks.request(PROFILE_LOCK, { mode: "shared" }, async () => {
    let release: () => void;
    const closed = new Promise<void>((resolve) => {
      release = resolve;
    });
    leave = () => {
      release();
      return held;
    };
    window.addEventListener("pagehide", () => release(), { once: true });
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) window.location.reload();
    });
    await start();
    await closed;
  });
  await held;
}

export async function exclusive<T>(run: () => Promise<T>): Promise<T> {
  if (!navigator.locks)
    throw new Error("This browser cannot safely switch progress. Use a browser with Web Locks.");
  return navigator.locks.request(
    PROFILE_LOCK,
    { mode: "exclusive", ifAvailable: true },
    async (lock) => {
      if (!lock)
        throw new ProgressInUse(
          "Close the other Legends tabs or app windows on this site, then try again.",
        );
      undoInterruptedSwitch();
      return run();
    },
  );
}

/** Recovery alone owns the origin lock here. Never delete a database while it is
 * active. The profile switch journals the old settings, and keeps the original
 * selectable until RxDB finishes removing precisely that profile. */
export async function retireOriginal(name: string, remove: () => Promise<void>) {
  const current = directory();
  if (current.active.name !== name || current.previous.some((row) => row.name === name))
    throw new Error("Progress changed. The original is still here.");
  const fresh = "ballgameimport" + crypto.randomUUID().replaceAll("-", "");
  selectProfile({ name: fresh }, { local: {}, tab: {} });
  try {
    await remove();
    write({ active: { name: fresh }, previous: current.previous });
  } catch {
    throw new Error(
      "Could not finish removing the original. Check your verified copy before continuing.",
    );
  }
}
