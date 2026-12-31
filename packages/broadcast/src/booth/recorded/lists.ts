import type { RecordedManifest } from "./library";

/** A list that takes longer than this is no use to a game already under way. */
const LIST_MS = 6000;
/** How long a game waits for the full list once it could begin with the small one. */
const PATIENCE_MS = 3000;
/** A game that has begun can still learn the rest. */
const LATE_MS = 30_000;

const isManifest = (value: unknown): value is RecordedManifest => {
  const m = value as RecordedManifest | null;
  return Array.isArray(m?.styles) && !!m.clips?.play_by_play && !!m.clips.color;
};

const fetchList = (url: string, signal: AbortSignal): Promise<RecordedManifest | null> =>
  fetch(url, { signal })
    .then((response) => response.json())
    .then((value: unknown) => (isManifest(value) ? value : null))
    // Not part of this build, or offline before it was ever fetched.
    .catch(() => null);

/** Resolves when the work is done, or after `ms`. */
const within = (work: Promise<unknown>, ms: number): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    void work.then(() => {
      clearTimeout(timer);
      resolve();
    });
  });

export interface ListSource {
  /** The common lines only, small enough to belong to the starter. */
  starterList: string;
  /** Every recording there is. */
  list: string;
  /** A game that began with the small list only asks for the full one. */
  begun: boolean;
  onStarter: (lines: RecordedManifest) => void;
  /** May come long after the game began. */
  onList: (lines: RecordedManifest) => Promise<void>;
}

/**
 * Asks for both lists at once and waits for the full one, which has the names. The small one is
 * for when that is not to be had, such as offline with only the starter on the device, or slow.
 * Resolves when a game can begin. `whole` tells later whether the full list came.
 */
export const loadLists = async (source: ListSource): Promise<{ whole: Promise<boolean> }> => {
  const starter = source.begun ? null : fetchList(source.starterList, AbortSignal.timeout(LIST_MS));
  const stop = new AbortController();
  const tooLate = setTimeout(() => stop.abort(), LATE_MS);
  let arrived = false;
  const whole = fetchList(source.list, stop.signal).then(async (lines) => {
    clearTimeout(tooLate);
    arrived = !!lines;
    if (lines) await source.onList(lines);
    return arrived;
  });
  await within(whole, PATIENCE_MS);
  if (arrived || !starter) return { whole };
  const lines = await starter;
  if (arrived) return { whole };
  if (lines) source.onStarter(lines);
  else {
    await within(whole, LIST_MS - PATIENCE_MS);
    if (!arrived) stop.abort();
  }
  return { whole };
};
