import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  handOn,
  KEEP,
  keepOldCode,
  type OldRelease,
  type Read,
  readFolder,
  readFrom,
  siteFor,
  STAGING,
} from "../../scripts/broadcast/keepOldCode";

const LIST = "broadcast/offline.json";
const OLDER = "broadcast/older.json";
type Files = Record<string, string>;

const entry = (file: string, content: string) => ({
  path: file,
  bytes: Buffer.byteLength(content),
  hash: createHash("sha256").update(content).digest("hex").slice(0, 16),
});

/** A build whose 3D code is its own, with a model that keeps its name. */
const build = (name: string): Files => {
  const code: Files = {
    [`assets/broadcast/stadium-${name}.js`]: `stadium of ${name}`,
    [`assets/ticker.worker-${name}.js`]: `ticker of ${name}`,
    "broadcast/characters/people.glb": `model of ${name}`,
  };
  const files = Object.entries(code).map(([file, content]) => entry(file, content));
  return { ...code, [LIST]: JSON.stringify({ page: `assets/index-${name}.js`, files }) };
};

let folder: string;
const write = (name: string, files: Files): string => {
  const out = path.join(folder, name);
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
    writeFileSync(path.join(out, file), content);
  }
  return out;
};
const from =
  (site: Files): Read =>
  async (file) =>
    file in site ? Buffer.from(site[file]) : null;
const older = (out: string): OldRelease[] =>
  JSON.parse(readFileSync(path.join(out, OLDER), "utf8"));
const pages = (out: string) => older(out).map(({ page }) => page);
const has = (out: string, file: string) => existsSync(path.join(out, file));

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), "old-code-"));
});
afterEach(() => rmSync(folder, { recursive: true }));

describe("keeping the 3D code of earlier releases", () => {
  it("adds the live site's code, and leaves its models and the offline list alone", async () => {
    const out = write("b", build("b"));
    await keepOldCode(out, from(build("a")));
    expect(readFileSync(path.join(out, "assets/broadcast/stadium-a.js"), "utf8")).toBe(
      "stadium of a",
    );
    expect(has(out, "assets/ticker.worker-a.js")).toBe(true);
    expect(readFileSync(path.join(out, "broadcast/characters/people.glb"), "utf8")).toBe(
      "model of b",
    );
    expect(readFileSync(path.join(out, LIST), "utf8")).toBe(build("b")[LIST]);
    expect(pages(out)).toEqual(["assets/index-a.js"]);
  });

  it("keeps a set number of releases and drops the oldest", async () => {
    let site = build("r0");
    for (let n = 1; n <= KEEP + 2; n++) {
      const out = write(`r${n}`, build(`r${n}`));
      await keepOldCode(out, from(site));
      const names = older(out).flatMap(({ files }) => files.map((file) => file.path));
      site = { ...build(`r${n}`), [OLDER]: readFileSync(path.join(out, OLDER), "utf8") };
      for (const name of names) site[name] = readFileSync(path.join(out, name), "utf8");
    }
    const last = path.join(folder, `r${KEEP + 2}`);
    expect(pages(last)).toEqual(
      Array.from({ length: KEEP }, (_, i) => `assets/index-r${KEEP + 1 - i}.js`),
    );
    expect(has(last, "assets/broadcast/stadium-r2.js")).toBe(true);
    expect(has(last, "assets/broadcast/stadium-r1.js")).toBe(false);
  });

  it("goes from build to build in a folder where the site can't be read, as for staging", async () => {
    const between = path.join(folder, "between");
    const next = async (name: string) => {
      const out = write(name, build(name));
      const said = await keepOldCode(out, readFolder(between)).catch((error: Error) => error);
      handOn(out, between);
      return { out, said };
    };
    // There is nothing for the first one, which must not stop the second from getting its code.
    expect((await next("a")).said).toBeInstanceOf(Error);
    await next("b");
    const { out } = await next("c");
    expect(pages(out)).toEqual(["assets/index-b.js", "assets/index-a.js"]);
    expect(readFileSync(path.join(out, "assets/broadcast/stadium-a.js"), "utf8")).toBe(
      "stadium of a",
    );
    // Models keep their names and are large, so they aren't handed on.
    expect(has(between, "broadcast/characters/people.glb")).toBe(false);
  });

  it("does not list a build as older than itself when it is built again", async () => {
    const out = write("b", build("b"));
    const past = JSON.stringify([JSON.parse(build("b")[LIST]), JSON.parse(build("a")[LIST])]);
    await keepOldCode(out, from({ ...build("a"), ...build("b"), [OLDER]: past }));
    expect(pages(out)).toEqual(["assets/index-a.js"]);
  });

  it("leaves a release out completely if one of its files is missing or changed", async () => {
    const past = JSON.stringify([JSON.parse(build("a")[LIST])]);
    for (const content of [undefined, "<!doctype html>"]) {
      const site: Files = { ...build("a"), ...build("b"), [OLDER]: past };
      if (content) site["assets/broadcast/stadium-b.js"] = content;
      else delete site["assets/broadcast/stadium-b.js"];
      const out = write(`c${content?.length ?? 0}`, build("c"));
      const said = await keepOldCode(out, from(site));
      expect(pages(out)).toEqual(["assets/index-a.js"]);
      expect(has(out, "assets/ticker.worker-b.js")).toBe(false);
      expect(said.join()).toContain("Left out assets/index-b.js");
    }
  });

  it("still keeps the newest release if the list of older ones can't be read", async () => {
    const out = write("b", build("b"));
    const read = from(build("a"));
    await keepOldCode(out, (file) =>
      file === OLDER ? Promise.reject(new Error("503")) : read(file),
    );
    expect(pages(out)).toEqual(["assets/index-a.js"]);
  });

  it("changes nothing if the site can't be read or answers with its page", async () => {
    const out = write("b", build("b"));
    await expect(keepOldCode(out, () => Promise.reject(new Error("down")))).rejects.toThrow("down");
    await expect(keepOldCode(out, async () => Buffer.from("<!doctype html>"))).rejects.toThrow(
      "has no broadcast/offline.json",
    );
    expect(has(out, OLDER)).toBe(false);
  });

  it("refuses a release with a file it doesn't know, instead of keeping the rest", async () => {
    const withUnknown = (name: string) => {
      const { page, files } = JSON.parse(build(name)[LIST]);
      return { page, files: [...files, entry("assets/broadcast/solver.wasm", "x")] };
    };
    const out = write("c", build("c"));
    const past = JSON.stringify([withUnknown("a")]);
    await keepOldCode(out, from({ ...build("a"), ...build("b"), [OLDER]: past }));
    expect(pages(out)).toEqual(["assets/index-b.js"]);

    const other = write("d", build("d"));
    const site = { ...build("b"), [LIST]: JSON.stringify(withUnknown("b")) };
    await expect(keepOldCode(other, from(site))).rejects.toThrow("understands");
    expect(has(other, "assets/broadcast/stadium-b.js")).toBe(false);
  });

  it("takes no path that isn't 3D code", async () => {
    const list = {
      page: "assets/index-a.js",
      files: ["../evil.js", "assets/broadcast/../../evil.js", "index.html", "sw.js"].map((file) =>
        entry(file, "x"),
      ),
    };
    const out = write("b", build("b"));
    const read = async (file: string) => Buffer.from(file === LIST ? JSON.stringify(list) : "x");
    await expect(keepOldCode(out, read)).rejects.toThrow("has no");
    expect(existsSync(path.join(folder, "evil.js"))).toBe(false);
  });
});

describe("reading from the site", () => {
  it("tries again, tells a missing file from a site in trouble, and gives up", async () => {
    const answers = [503, 200, 404, 503, 503, 503];
    const asked = vi.fn(async (_: URL) => {
      const status = answers.shift()!;
      return {
        status,
        ok: status === 200,
        arrayBuffer: async () => new TextEncoder().encode("ok"),
      };
    });
    vi.stubGlobal("fetch", asked);
    const read = readFrom("https://blipit.net/", { pause: 1 });
    expect((await read("file"))?.toString()).toBe("ok");
    expect(asked.mock.calls.map(([url]) => url.href)).toEqual(
      Array(2).fill("https://blipit.net/file"),
    );
    expect(await read("gone")).toBeNull();
    await expect(read("down")).rejects.toThrow("503");
    expect(asked).toHaveBeenCalledTimes(6);

    answers.push(503, 200);
    const late = readFrom("https://blipit.net/", { pause: 1, limit: -1 });
    await expect(late("file")).rejects.toThrow("503");
    expect(asked).toHaveBeenCalledTimes(7);
    vi.unstubAllGlobals();
  });
});

describe("the site a build replaces", () => {
  const vercel = { VERCEL: "1" };
  const preview = `Preview of PR 1024 at ${"a".repeat(40)}\n`;
  it.each([
    [vercel, preview, null],
    [{ ...vercel, VERCEL_GIT_COMMIT_REF: "master" }, preview, STAGING],
    [{ ...vercel, VERCEL_GIT_COMMIT_REF: "production" }, "Live: 2d9b96f", "https://blipit.net/"],
    [vercel, "Live: 2d9b96f", "https://blipit.net/"],
    [{ ...vercel, VERCEL_GIT_COMMIT_REF: "master" }, "A change", "https://staging.blipit.net/"],
    [{ ...vercel, VERCEL_GIT_COMMIT_REF: "preview/pr-1" }, "Live: 2d9b96f", null],
    [vercel, "Merge pull request #1", "https://staging.blipit.net/"],
    [{ ...vercel, VERCEL_GIT_COMMIT_REF: "preview/pr-1" }, "A change", null],
    [{ ...vercel, VERCEL_GIT_REPO_OWNER: "someone" }, "Live: 2d9b96f", null],
    [{}, "Live: 2d9b96f", null],
    [{}, "Merge pull request #1", null],
  ])("%j, %s", (env, subject, site) => expect(siteFor(env, subject)).toBe(site));
});
