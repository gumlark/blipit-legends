// Origin-only UI state. These keys do not belong to the portable preferences.
export const VERIFIED_DESTINATION = "blipit:verified-destination";
export const CAPTURED_AT = "blipit:progress-copy-at";
export const REMIND_AFTER = "blipit:progress-remind-after";
// Only for deciding where an existing shortcut opens. Never grants removal.
export const SHORTCUT_COPY = "blipit:shortcut-copy";
/** On the new address: when to ask the old one again whether there are games to bring over. */
export const ASK_OLD_AFTER = "blipit:ask-old-address-after";
const DAY = 24 * 60 * 60 * 1000;
const MONTH = 30 * DAY;

/** Set once the new address has tried to copy the games by itself. */
const TRIED_BY_ITSELF = "blipit:copied-on-first-visit";

/** True only the first time, so that a copy which fails never sends the player there again. */
export function mayCopyByItself(): boolean {
  try {
    if (localStorage.getItem(TRIED_BY_ITSELF)) return false;
    localStorage.setItem(TRIED_BY_ITSELF, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

/** The games were brought over, or a file of them was opened. Asking again would only confuse. */
export const NEVER_AGAIN = Number.MAX_SAFE_INTEGER;

export function askOldAddressAgainIn(days: number) {
  try {
    const at = days === NEVER_AGAIN ? NEVER_AGAIN : Date.now() + days * DAY;
    localStorage.setItem(ASK_OLD_AFTER, String(at));
  } catch {
    // Without storage it asks at every visit.
  }
}

export function mayAskOldAddress(): boolean {
  try {
    return !(Number(localStorage.getItem(ASK_OLD_AFTER)) > Date.now());
  } catch {
    return false;
  }
}

/** Only the matching receiving window can confirm a transfer. Opening recovery, downloading
 * a file, or pressing Send is insufficient. Use the start of the snapshot, not the reply. */
export function noteVerifiedCopy(
  destination: string,
  capturedAt: number,
  copy?: { name: string; fingerprint: string },
) {
  try {
    localStorage.removeItem(SHORTCUT_COPY);
    localStorage.removeItem(CAPTURED_AT);
    localStorage.setItem(VERIFIED_DESTINATION, destination);
    localStorage.setItem(CAPTURED_AT, String(capturedAt));
    // A settings-only profile can be verified even though removal is unavailable.
    if (copy) localStorage.setItem(SHORTCUT_COPY, JSON.stringify([copy.name, copy.fingerprint]));
  } catch {
    // A blocked reminder marker cannot undo a verified transfer.
  }
}

/** A switch to another local profile invalidates the previous profile's receipt. */
export function resetVerifiedCopy() {
  try {
    localStorage.removeItem(CAPTURED_AT);
    localStorage.removeItem(SHORTCUT_COPY);
    localStorage.removeItem(VERIFIED_DESTINATION);
  } catch {
    // Storage can be unavailable.
  }
}

/** A legacy hostname alone tells us nothing about which progress was copied. */
export function copiedThrough(destination: string): number {
  if (localStorage.getItem(VERIFIED_DESTINATION) !== destination) return 0;
  const at = Number(localStorage.getItem(CAPTURED_AT));
  return Number.isSafeInteger(at) && at > 0 && at <= Date.now() ? at : 0;
}

export function remindLater() {
  try {
    localStorage.setItem(REMIND_AFTER, String(Date.now() + MONTH));
  } catch {
    // The current Home screen can always dismiss the reminder.
  }
}
