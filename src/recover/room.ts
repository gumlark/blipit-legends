import { isOutOfSpace } from "@storage/deviceSpace";

const MB = 1024 * 1024;
/** The database keeps its own indexes and notes beside the records. */
const OVERHEAD = 2;
/**
 * A copy of more characters than this is saved as a file first. On a really full disk Chromium can
 * erase every site's storage, the original with it, and only a file outside the browser survives.
 */
export const LARGE_COPY = 4 * MB;

/**
 * What to tell the player when a copy of `size` characters surely doesn't fit, or null. Browsers
 * only say what a site may use, not what the device has left, so a copy can still run out of room.
 */
export async function noRoomFor(size: number): Promise<string | null> {
  const { quota, usage } = (await navigator.storage?.estimate?.().catch(() => null)) ?? {};
  if (quota === undefined || usage === undefined) return null;
  const needed = size * OVERHEAD;
  const free = quota - usage;
  if (free >= needed) return null;
  const missing = Math.ceil((needed - free) / MB);
  return `There isn't enough room for a second copy. Free about ${missing} MB on this device, then try again. Nothing has changed.`;
}

/** What to tell the player when a copy ran out of room halfway, or null when something else failed. */
export const ranOutOfRoom = (error: unknown): Error | null =>
  isOutOfSpace(error)
    ? new Error(
        "This device ran out of room for a second copy. Free some space, then check that your games still open before you try again.",
        { cause: error },
      )
    : null;
