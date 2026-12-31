import { isDeviceFull, keepInCache } from "@storage/deviceSpace";

import { BOOTH_CACHE } from "../../offline/cacheNames";
import { isPage } from "../../offline/isPage";

/** The device's own copy of the recordings, which the service worker answers from. */
const open = async (): Promise<Cache | null> =>
  typeof caches === "undefined" ? null : caches.open(BOOTH_CACHE).catch(() => null);

const absolute = (url: string): string => new URL(url, location.href).href;

/** Those of these files that are on the device. */
export const savedClips = async (urls: readonly string[]): Promise<Set<string>> => {
  const keys = (await (await open())?.keys()) ?? [];
  const have = new Set(keys.map((request) => request.url));
  return new Set(urls.filter((url) => have.has(absolute(url))));
};

/** Unknown addresses answer with the app's own page. */
export const isAudio = (response: Response): boolean =>
  response.ok && (response.headers.get("content-type")?.startsWith("audio/") ?? false);

/** Keep a take as soon as it plays. Before the first worker controls the
 * page we already have the bytes. On later visits CacheFirst may have stored it. */
export const saveHeard = async (url: string, bytes: ArrayBuffer): Promise<void> => {
  if (isDeviceFull()) return;
  const cache = await open();
  if (!cache) return;
  const key = absolute(url);
  const existing = await cache.match(key, { ignoreVary: true });
  if (existing && isAudio(existing)) return;
  if (!(await hasRoom())) return;
  const response = new Response(bytes, { headers: { "content-type": "audio/mpeg" } });
  await keepInCache(cache, key, response, "announcers");
};

export const savingData = (): boolean =>
  (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;

export const canDownload = (): boolean => navigator.onLine && !isDeviceFull() && !savingData();

// Leave space for games and saves. Check periodically, even on a long broadcast.
const RESERVE = 8_000_000;
const hasRoom = async (): Promise<boolean> => {
  if (!navigator.storage?.estimate) return true;
  const { quota, usage } = await navigator.storage.estimate();
  return quota === undefined || usage === undefined || quota - usage > RESERVE;
};

interface Queue {
  /** Goes with the starter: a game offline can begin with these two alone. */
  starterList: string;
  list: string;
  /** Whether `known` holds all of the full list. */
  complete: boolean;
  starter: readonly string[];
  known: readonly string[];
  /** The active roster and other occasional lines. New ones can join while the game goes on. */
  names: Set<string>;
}

// Classic and the 3D booth can overlap when changing views. Only one may fill this cache.
const filling = new Set<string>();

/** Save common calls and their list first so offline games can start. Then the
 * full list, and the rest between calls. Files kept by a previous game or the worker are skipped. */
export const saveClips = async (
  { starter, starterList, list, complete, known, names }: Queue,
  quiet: () => Promise<boolean>,
): Promise<boolean> => {
  if (filling.has(list) || !canDownload() || !known.length) return false;
  filling.add(list);
  try {
    const cache = await open();
    if (!cache || !(await hasRoom())) return false;
    const have = await savedClips(known);
    let writes = 0;
    let retry = false;
    const ready = async () =>
      (await quiet()) && canDownload() && (writes % 32 !== 0 || (await hasRoom()));
    const save = async (url: string): Promise<boolean> => {
      if (have.has(url)) return true;
      if (!(await ready())) return false;
      have.add(url);
      const key = absolute(url);
      // A line may have been heard since the first look at the cache.
      if (await cache.match(key, { ignoreVary: true })) return true;
      const response = await fetch(url, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
      if (!response || !canDownload()) return false;
      // Continue this pass, but allow a later call to retry temporary failures.
      if (
        response.status === 408 ||
        response.status === 429 ||
        (response.status >= 500 && response.status < 600)
      )
        retry = true;
      if (isAudio(response)) {
        await keepInCache(cache, key, response, "announcers");
        writes++;
      }
      return true;
    };
    const saveList = async (url: string): Promise<boolean> => {
      if (!(await ready())) return false;
      const lines = await fetch(url, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
      if (!lines?.ok || isPage(lines) || !canDownload()) return false;
      await keepInCache(cache, absolute(url), lines, "announcers");
      return true;
    };
    for (const url of starter) if (!(await save(url))) return false;
    if (!(await saveList(starterList))) return false;
    // Without the full list nobody knows which of the other files are old.
    if (!complete || !(await saveList(list))) return false;
    const wanted = new Set(known.map(absolute));
    const old = (await cache.keys()).filter(({ url }) => url.endsWith(".mp3") && !wanted.has(url));
    await Promise.all(old.map((request) => cache.delete(request)));

    for (const url of known) {
      if (have.has(url)) continue;
      for (const priority of names) {
        if (!(await save(priority))) return false;
        names.delete(priority);
      }
      if (!(await save(url))) return false;
    }
    return !retry;
  } finally {
    filling.delete(list);
  }
};
