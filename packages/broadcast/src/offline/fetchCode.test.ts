import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  failureCause,
  failureReason,
  GraphicsLost,
  NeverCame,
  whyFailed,
} from "../downloadProblem";
import { CODE_CACHE, MEDIA_CACHE } from "./cacheNames";
import { fetchCode } from "./fetchCode";

const at = (path: string) => new URL(`/${path}`, location.href).href;
const CODE = "assets/broadcast/index-A.js";
const PICTURE = "assets/broadcast/stadium-A.js";
const SWINGS = "assets/broadcast/swings-A.js";
const LIST = at("broadcast/offline.json");
const list = JSON.stringify({
  files: [CODE, "broadcast/ballpark/crowd.bin"].map((path) => ({ path, bytes: 1, hash: "a" })),
});

let saved: Map<string, Map<string, string>>;
let site: Map<string, Response>;
let fetched: string[];

beforeEach(() => {
  saved = new Map();
  site = new Map([
    [LIST, new Response(list)],
    [at(CODE), new Response("code")],
  ]);
  fetched = [];
  vi.stubGlobal("caches", {
    has: async (name: string) => saved.has(name),
    open: async (name: string) => ({
      keys: async () => [...saved.get(name)!.keys()].map((url) => ({ url })),
      match: async (url: string) => {
        const body = saved.get(name)!.get(url);
        return body === undefined ? undefined : new Response(body);
      },
    }),
  });
  vi.stubGlobal("fetch", async (url: string) => {
    fetched.push(url);
    const response = site.get(url);
    if (!response) throw new TypeError("offline");
    return response;
  });
  return () => vi.unstubAllGlobals();
});

describe("getting the 3D code before importing it", () => {
  it("downloads the code, and nothing else 3D needs", async () => {
    await fetchCode({ picture: true });
    expect(fetched).toEqual([LIST, at(CODE)]);
  });

  it("skips optional swings and WebGPU for TV and skips the stadium too for radio", async () => {
    const files = [CODE, PICTURE, SWINGS, "assets/broadcast/previewTV-abc.js"].map((path) => ({
      path,
      bytes: 1,
      hash: "a",
    }));
    site.set(LIST, new Response(JSON.stringify({ files })));
    site.set(at(PICTURE), new Response("code"));
    await fetchCode({ picture: false });
    expect(fetched).toEqual([LIST, at(CODE)]);
    fetched = [];
    site.set(LIST, new Response(JSON.stringify({ files })));
    site.set(at(CODE), new Response("code"));
    await fetchCode({ picture: true });
    expect(fetched).toEqual([LIST, at(CODE), at(PICTURE)]);
  });

  it("still requires the stadium even if the optional swing table is available", async () => {
    const files = [CODE, PICTURE, SWINGS].map((path) => ({ path, bytes: 1, hash: "a" }));
    site.set(LIST, new Response(JSON.stringify({ files })));
    site.set(at(SWINGS), new Response("swings"));
    site.set(at(PICTURE), new Response("", { status: 404 }));
    await expect(fetchCode({ picture: true })).rejects.toThrow(PICTURE);
    expect(fetched).toEqual([LIST, at(CODE), at(PICTURE)]);
  });

  it.each(["assets/ticker.worker-A.js", "assets/broadcast/characters-A.js"])(
    "does not start the picture import with only %s cached, then retries online",
    async (path) => {
      saved.set(CODE_CACHE, new Map([[at(path), "shared"]]));
      site.clear();
      await expect(fetchCode({ picture: true })).rejects.toThrow(TypeError);
      expect(fetched).toEqual([LIST]);

      const files = [CODE, PICTURE, SWINGS, "assets/broadcast/previewTV-abc.js"].map((file) => ({
        path: file,
        bytes: 1,
        hash: "a",
      }));
      site.set(LIST, new Response(JSON.stringify({ files })));
      for (const file of files) site.set(at(file.path), new Response("code"));
      await fetchCode({ picture: true });
      expect(fetched).toEqual([LIST, LIST, at(CODE), at(PICTURE)]);
    },
  );

  it("requires the stadium for offline TV but leaves swings and WebGPU optional", async () => {
    const files = [CODE, PICTURE, SWINGS, "assets/broadcast/previewTV-abc.js"].map((path) => ({
      path,
      bytes: 1,
      hash: "a",
    }));
    saved.set(MEDIA_CACHE, new Map([[LIST, JSON.stringify({ files })]]));
    const scripts = new Map([[at(CODE), "radio"]]);
    saved.set(CODE_CACHE, scripts);
    site.clear();
    await fetchCode({ picture: false });
    expect(fetched).toEqual([]);
    await expect(fetchCode({ picture: true })).rejects.toThrow(TypeError);
    scripts.set(at(PICTURE), "picture");
    await fetchCode({ picture: true });
    expect(fetched).toEqual([LIST]);
  });

  it("tries a saved stadium entry offline even without a saved list", async () => {
    saved.set(CODE_CACHE, new Map([[at(PICTURE), "picture"]]));
    site.clear();
    await fetchCode({ picture: true });
    expect(fetched).toEqual([LIST]);
  });

  it("fails without a connection, and works on the next try", async () => {
    const online = site;
    site = new Map();
    await expect(fetchCode({ picture: true })).rejects.toThrow(TypeError);
    site = online;
    await expect(fetchCode({ picture: true })).resolves.toBeUndefined();
  });

  it("fails when only the code is cut off or gone from the server", async () => {
    site.delete(at(CODE));
    await expect(fetchCode({ picture: true })).rejects.toThrow(TypeError);
    site = new Map([
      [LIST, new Response(list)],
      [at(CODE), new Response("", { status: 404 })],
    ]);
    const error = await fetchCode({ picture: true }).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(TypeError);
    // Counted as a failed download, not as a crash.
    expect(failureReason(error)).toBe("download");
    expect(failureCause(error)).toBe("missing");
  });

  it("tells the usage reports what kept a file away", () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    expect(failureCause(new Error("Crowd file unavailable (404)"))).toBe("missing");
    expect(failureCause(new Error("people-near.glb (503)"))).toBe("server");
    expect(failureCause(new TypeError("Load failed"))).toBe("connection");
    expect(failureCause(new TypeError("x.load is not a function"))).toBeUndefined();
    online.mockReturnValue(false);
    expect(failureCause(new TypeError("Failed to fetch"))).toBe("offline");
    online.mockRestore();
    expect(failureCause(new NeverCame("drawing"))).toBe("drawing");
  });

  it("never takes the app's own page for code", async () => {
    site.set(at(CODE), new Response("<html>", { headers: { "Content-Type": "text/html" } }));
    await expect(fetchCode({ picture: true })).rejects.toThrow(TypeError);
  });

  it("uses a complete copy on the device without asking the network", async () => {
    saved.set(CODE_CACHE, new Map([[at(CODE), "code"]]));
    saved.set(MEDIA_CACHE, new Map([[LIST, list]]));
    await fetchCode({ picture: true });
    expect(fetched).toEqual([]);
  });

  it("tries code on the device when the list was never saved", async () => {
    saved.set(CODE_CACHE, new Map([[at(CODE), "code"]]));
    site = new Map();
    await expect(fetchCode({ picture: true })).resolves.toBeUndefined();
  });

  it("does not try an older build's code, which this page cannot use", async () => {
    const script = document.createElement("script");
    script.type = "module";
    Object.defineProperty(script, "src", { value: at("assets/index-new.js") });
    vi.spyOn(document, "querySelector").mockReturnValue(script);
    saved.set(CODE_CACHE, new Map([[at("assets/broadcast/index-old.js"), "code"]]));
    const old = { page: "assets/index-old.js", files: [{ path: CODE, bytes: 1, hash: "a" }] };
    saved.set(MEDIA_CACHE, new Map([[LIST, JSON.stringify(old)]]));
    site = new Map();
    await expect(fetchCode({ picture: true })).rejects.toThrow(TypeError);
    vi.restoreAllMocks();
  });

  it("tells a player with an older version that 3D needs the new one", async () => {
    const script = document.createElement("script");
    script.type = "module";
    Object.defineProperty(script, "src", { value: at("assets/index-old.js") });
    vi.spyOn(document, "querySelector").mockReturnValue(script);
    const newer = { page: "assets/index-new.js", files: [{ path: CODE, bytes: 1, hash: "b" }] };
    site.set(LIST, new Response(JSON.stringify(newer)));
    // Its own code may still be in the browser's cache, so the import gets its chance.
    await fetchCode({ picture: true });
    const gone = new TypeError("Failed to fetch dynamically imported module");
    expect(failureReason(gone)).toBe("old_version");
    expect(whyFailed(gone)).toContain("Choose Update now");
    expect(failureReason(new Error("people-near.glb (404)"))).toBe("old_version");
    // These have other causes, and the old 3D code may still work.
    expect(failureReason(new TypeError("x.load is not a function"))).toBe("crash");
    expect(failureReason(new GraphicsLost())).toBe("graphics_lost");
    expect(failureReason(new Error("people-near.glb (503)"))).toBe("download");
    vi.restoreAllMocks();

    // The page of the new version is up to date again.
    site.set(LIST, new Response(list));
    await fetchCode({ picture: true });
    expect(failureReason(gone)).toBe("download");
  });

  it("leaves a build without a list, as in development, to the import", async () => {
    site.set(LIST, new Response("<html>", { headers: { "Content-Type": "text/html" } }));
    await expect(fetchCode({ picture: true })).resolves.toBeUndefined();
  });
});
