export const DAY_MS = 24 * 60 * 60 * 1000;
export const VISITOR = /^[\da-f]{8}-[\da-f]{4}-7[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

export const TAB = "blipit:visit";
export const DATES = "blipit:visitDates";

export function forgetVisits(win: Window, mayRemember: boolean) {
  if (!mayRemember) return;
  try {
    win.localStorage.removeItem(DATES);
  } catch {
    /* Storage may be blocked. */
  }
  try {
    win.sessionStorage.removeItem(TAB);
  } catch {
    /* Storage may be blocked. */
  }
}
