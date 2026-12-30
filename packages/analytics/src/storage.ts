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

// PostHog groups events by a UUID version 7: the time, then random digits.
export const newId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const now = Date.now();
  new DataView(bytes.buffer).setUint32(0, Math.floor(now / 2 ** 16));
  new DataView(bytes.buffer).setUint16(4, now % 2 ** 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
};
