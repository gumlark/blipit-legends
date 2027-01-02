import { CODE_CACHE } from "./cacheNames";
import { isPage } from "./isPage";
import type { OfflineList } from "./offlineCopy";
import { isNewerThanPage, LIST, listIn, savedList, url } from "./offlineCopy";
import { setPageOutdated } from "./pageVersion";

/** The picture's own code, which radio never needs. */
const PICTURE = /^assets\/broadcast\/stadium-[^/]*\.js$/;

// Only the 3D scene requests this table. Missing it leaves the recorded swing available.
const OPTIONAL_SWINGS = /^assets\/broadcast\/swings-[^/]+\.js$/;

const codeIn = ({ files }: OfflineList, picture: boolean): string[] =>
  files
    .map((file) => file.path)
    .filter((path) => /^assets\/broadcast\/.*\.js$/.test(path))
    .filter((path) => !OPTIONAL_SWINGS.test(path))
    // The optional renderer loads on selection. A missing GPU chunk must never
    // block WebGL 2 or Radio. The explicit offline download still saves every file.
    .filter((path) => !/^assets\/broadcast\/previewTV-[^/]+\.js$/.test(path))
    .filter((path) => picture || !PICTURE.test(path));

const savedCode = async (): Promise<Set<string>> => {
  if (typeof caches === "undefined" || !(await caches.has(CODE_CACHE))) return new Set();
  const requests = await (await caches.open(CODE_CACHE)).keys();
  return new Set(requests.map((request) => request.url));
};

/**
 * Makes sure the 3D view's code can be reached before it is imported. Some browsers (Chrome 145
 * for one) remember a failed `import()` until the page is reloaded, so trying again could never
 * work; a failed `fetch` is forgotten at once. Rejects with a TypeError when the code cannot be
 * had, like `fetch` itself. Without `picture` it leaves out what only the picture needs.
 */
export const fetchCode = async ({ picture }: { picture: boolean }): Promise<void> => {
  const saved = await savedCode().catch(() => new Set<string>());
  const copy = saved.size > 0 ? await savedList().catch(() => null) : null;
  const complete = copy && codeIn(copy, picture).every((path) => saved.has(url(path)));
  if (complete && !isNewerThanPage(copy)) return;

  let list: OfflineList | null;
  try {
    list = await listIn(await fetch(url(LIST), { cache: "no-cache" }));
  } catch (error) {
    // A saved list that failed the check above is incomplete or belongs to another build.
    // Without a list, only try a cached entry point. The ticker worker and the team
    // preview also use this cache, even when nobody has opened the stadium.
    if (!copy) {
      const root = url("");
      for (const file of saved) {
        if (!file.startsWith(root)) continue;
        const path = file.slice(root.length);
        if (/^assets\/broadcast\/index-[^/]+\.js$/.test(path) || (picture && PICTURE.test(path)))
          return;
      }
    }
    throw error;
  }
  setPageOutdated(list !== null && isNewerThanPage(list));
  // A development server has no list, and a newer build's list does not name this page's files.
  if (!list || isNewerThanPage(list)) return;
  await Promise.all(
    codeIn(list, picture).map(async (path) => {
      const response = await fetch(url(path));
      // A server may answer for a missing file with the app's page. The status goes last, where
      // the usage reports look for it.
      const status = isPage(response) ? 404 : response.status;
      if (status >= 400) throw new TypeError(`${path}: not on the server (${status})`);
      await response.arrayBuffer();
    }),
  );
};
