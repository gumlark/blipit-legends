import { PrecacheController } from "workbox-precaching";

export const isAppChunk = (url: URL) =>
  /^\/assets\/[^/]+-[\w-]{8}\.(js|css)$/.test(url.pathname) && !url.search;

type Install = PrecacheController["install"];

/** Enough to make up for slow answers on a phone, and few enough to leave room for the game. */
export const AT_ONCE = 6;

/**
 * Workbox adds its own check for bad answers only once the first file has been asked for, so of
 * several at once the first ones would go without. An error page must never be kept as the game.
 */
const goodAnswersOnly = {
  cacheWillUpdate: async ({ response }: { response: Response }) =>
    response.status === 200 ? response : null,
};

/**
 * Saves a new version of the game with several files at a time. Workbox's own controller fetches
 * them one after the other, so an update of 146 small files took as many round trips, up to a
 * minute on a phone.
 *
 * As before, the new version is only installed once every file is saved. When one fails, the
 * version in use stays, and the files that did arrive are not fetched again the next time.
 */
export class QuickPrecacheController extends PrecacheController {
  constructor() {
    super({ plugins: [goodAnswersOnly] });
  }

  // Workbox would evict every retired file when another tab accepts an update.
  // A tab that chose Later still imports its original hashed modules offline.
  override activate(event: ExtendableEvent) {
    const done = this.clean();
    event.waitUntil(done);
    return done;
  }

  private async clean() {
    const cache = await caches.open(this.strategy.cacheName);
    const current = new Set(this.getURLsToCacheKeys().values());
    const windows = await (self as unknown as ServiceWorkerGlobalScope).clients.matchAll({
      type: "window",
      includeUncontrolled: true,
    });
    const live = new Set(windows.map(({ id }) => id));
    const index = new URL("/__retired_chunks", self.location.origin).href;
    const saved = await cache.match(index);
    const previous: Record<string, string[]> = saved ? await saved.json() : {};
    const retained: Record<string, string[]> = {};
    const deletedURLs: string[] = [];
    for (const { url } of await cache.keys()) {
      if (url === index || current.has(url)) continue;
      if (isAppChunk(new URL(url))) {
        // Only clients present at retirement can still need this file. New tabs
        // must not keep every preceding release alive across future updates.
        const owners = previous[url]?.filter((id) => live.has(id)) ?? [...live];
        if (owners.length) {
          retained[url] = owners;
          continue;
        }
      }
      await cache.delete(url);
      deletedURLs.push(url);
    }
    if (Object.keys(retained).length)
      await cache.put(index, new Response(JSON.stringify(retained)));
    else if (saved) await cache.delete(index);
    // Workbox returns deletedURLs at runtime but declares deletedCacheRequests.
    return { deletedURLs, deletedCacheRequests: deletedURLs };
  }

  override install(event: Parameters<Install>[0]): ReturnType<Install> {
    const done = this.save(event);
    event.waitUntil(done);
    return done;
  }

  private async save(event: Parameters<Install>[0]): ReturnType<Install> {
    const files = [...this.getURLsToCacheKeys()];
    const errors: unknown[] = [];
    const saveOne = async ([url, cacheKey]: [string, string]) => {
      const request = new Request(url, {
        integrity: this.getIntegrityForCacheKey(cacheKey),
        // A file without a hash in its name has its revision in the key instead, and the browser
        // may still hold the old one.
        cache: cacheKey === url ? "default" : "reload",
        credentials: "same-origin",
      });
      await Promise.all(this.strategy.handleAll({ params: { cacheKey }, request, event }));
    };
    const saveMany = async () => {
      while (errors.length === 0 && files.length > 0)
        await saveOne(files.shift()!).catch((error: unknown) => errors.push(error));
    };
    // Those under way may finish after another has failed, so that they count the next time.
    await Promise.all(Array.from({ length: AT_ONCE }, saveMany));
    if (errors.length > 0) throw errors[0];
    return { updatedURLs: [], notUpdatedURLs: [] };
  }
}
