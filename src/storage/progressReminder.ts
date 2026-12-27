// Origin-only UI state. These keys do not belong to the portable preferences.
export const VERIFIED_DESTINATION = "blipit:verified-destination";
export const CAPTURED_AT = "blipit:progress-copy-at";
export const REMIND_AFTER = "blipit:progress-remind-after";
// Only for deciding where an existing shortcut opens. Never grants removal.
export const SHORTCUT_COPY = "blipit:shortcut-copy";
const MONTH = 30 * 24 * 60 * 60 * 1000;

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
