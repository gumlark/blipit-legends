import { afterEach, describe, expect, it, vi } from "vitest";

import { AT_ONCE, QuickPrecacheController } from "./quickPrecache";

type Handled = { request: Request; params: { cacheKey: string } };

/** The worker with its files, where `answer` stands for fetching and saving one. */
const install = (
  files: { url: string; revision: string | null; integrity?: string }[],
  answer: (handled: Handled) => Promise<unknown>,
) => {
  const controller = new QuickPrecacheController();
  controller.addToCacheList(files);
  vi.spyOn(controller.strategy, "handleAll").mockImplementation(((handled: Handled) => {
    const done = answer(handled);
    return [done, done];
  }) as unknown as typeof controller.strategy.handleAll);
  const waitUntil = vi.fn();
  const done = controller.install({ waitUntil } as unknown as ExtendableEvent);
  return { done, waitUntil };
};
const many = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ url: `/assets/${i}.js`, revision: null }));
const soon = () => new Promise((resolve) => setTimeout(resolve, 1));

afterEach(() => vi.unstubAllGlobals());

describe("saving a new version", () => {
  it("fetches several files at a time, and each of them once", async () => {
    let under = 0;
    let most = 0;
    const seen: string[] = [];
    const { done, waitUntil } = install(many(20), async ({ request }) => {
      seen.push(new URL(request.url).pathname);
      most = Math.max(most, (under += 1));
      await soon();
      under -= 1;
    });
    expect(waitUntil).toHaveBeenCalledWith(done);
    await done;
    expect(most).toBe(AT_ONCE);
    expect(seen.sort()).toEqual(
      many(20)
        .map(({ url }) => url)
        .sort(),
    );
  });

  it("asks the server again for files that keep their name, and checks what has a checksum", async () => {
    // The one of the test browser forgets these options.
    const Kept = class {
      constructor(url: string, options: RequestInit) {
        Object.assign(this, { url, ...options });
      }
    };
    vi.stubGlobal("Request", Kept);
    const asked: Handled[] = [];
    await install(
      [
        { url: "/index.html", revision: "abc" },
        { url: "/assets/a.js", revision: null, integrity: "sha256-AAAA" },
      ],
      async (handled) => asked.push(handled),
    ).done;
    const [page, script] = asked;
    expect(page.request.cache).toBe("reload");
    expect(page.params.cacheKey).toContain("/index.html?__WB_REVISION__=abc");
    expect(script.request.cache).toBe("default");
    expect(script.request.integrity).toBe("sha256-AAAA");
  });

  it("fails when a file fails, once those under way are done, and asks for no more", async () => {
    let started = 0;
    let finished = 0;
    const { done } = install(many(20), async () => {
      const mine = (started += 1);
      if (mine === 2) throw new Error("offline");
      await soon();
      finished += 1;
    });
    await expect(done).rejects.toThrow("offline");
    expect(started).toBe(AT_ONCE);
    expect(finished).toBe(AT_ONCE - 1);
  });

  it.each([404, 500, 206])("keeps no answer with status %i, not even the first", async (status) => {
    const { plugins } = new QuickPrecacheController().strategy;
    const mine = plugins.find((plugin) => plugin.cacheWillUpdate);
    const response = { status } as Response;
    expect(await mine?.cacheWillUpdate?.({ response } as never)).toBeNull();
  });
});

describe("activating a new version", () => {
  it("keeps retired chunks only until the last original client leaves", async () => {
    const controller = new QuickPrecacheController();
    controller.addToCacheList([{ url: "/assets/current-01234567.js", revision: null }]);
    const url = (path: string) => new URL(path, location.origin).href;
    const retired = url("/assets/SavesPage-oldBuild.js");
    const style = url("/assets/page-oldBuild.css");
    const current = url("/assets/current-01234567.js");
    const shell = url("/index.html?__WB_REVISION__=old");
    const entries = new Map([retired, style, current, shell].map((key) => [key, new Response()]));
    vi.stubGlobal("caches", {
      open: async () => ({
        keys: async () => [...entries.keys()].map((key) => ({ url: key })),
        match: async (key: string) => entries.get(key)?.clone(),
        put: async (key: string, response: Response) => entries.set(key, response),
        delete: async (key: string) => entries.delete(key),
      }),
    });
    const activate = (...ids: string[]) => {
      vi.stubGlobal("clients", { matchAll: async () => ids.map((id) => ({ id })) });
      const waitUntil = vi.fn();
      const done = controller.activate({ waitUntil } as unknown as ExtendableEvent);
      expect(waitUntil).toHaveBeenCalledWith(done);
      return done;
    };
    expect((await activate("accept", "later")).deletedURLs).toEqual([shell]);
    expect((await activate("later", "new")).deletedURLs).toEqual([]);
    expect((await activate("new")).deletedURLs).toEqual([retired, style]);
    expect([...entries.keys()]).toEqual([current]);
  });
});
