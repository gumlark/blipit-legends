import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

import middleware from "../../../middleware";
import { manifestEntries, migrationManifests } from "./migrationManifest";
import { NOT_PAGES } from "./notPages";

const read = (name: string) =>
  JSON.parse(readFileSync(import.meta.dirname + "/../../../public/" + name, "utf8"));
const base = read("manifest.webmanifest");
const stage = read("staging.webmanifest");
const files = migrationManifests(base, stage);
const association = "/.well-known/web-app-origin-association";
const request = (site: string, path: string) => middleware(new Request(site + path));
const entries = [
  "manifest.webmanifest",
  "staging.webmanifest",
  "index.html",
  ...Object.keys(files),
].map((url) => ({ url, revision: url }));

it.each([
  ["https://blipit.net", "https://legends.blipit.net", false],
  ["https://staging.blipit.net", "https://staging.legends.blipit.net", true],
] as const)("isolates optional migration from %s to %s", async (from, to, staging) => {
  const target = staging ? "staging.webmanifest" : "manifest.webmanifest";
  const related = [
    { platform: "webapp", url: from + "/manifest.webmanifest" },
    { platform: "webapp", url: to + "/" + target },
  ];
  expect(await request(from, association).json()).toEqual({
    [to + "/"]: { allow_migration: true },
  });
  expect(request(to, association).status).toBe(404);
  for (const site of [from, to]) {
    const html = await request(site, "/installwebapp").text();
    expect(html).toContain('href="/' + (site === from ? "manifest.webmanifest" : target) + '"');
    expect(html).not.toContain("<script");
    expect(request(site, "/").headers.get("x-middleware-next")).toBe("1");
    const cached = manifestEntries(site, entries);
    expect(cached.map((e) => e.url).sort()).toEqual([
      "index.html",
      "manifest.webmanifest",
      "staging.webmanifest",
    ]);
    for (const name of staging
      ? ["manifest.webmanifest", "staging.webmanifest"]
      : ["manifest.webmanifest"]) {
      const rewrite = request(site, "/" + name).headers.get("x-middleware-rewrite")!;
      expect(new URL(rewrite).origin).toBe(site);
      const file = new URL(rewrite).pathname.slice(1);
      expect(cached.find((e) => e.url === name)?.revision).toBe(file);
      expect(files[file]).toEqual(
        site === from
          ? {
              ...base,
              related_applications: related,
              migrate_to: { id: to + "/", install_url: to + "/installwebapp" },
            }
          : {
              ...(staging ? stage : base),
              related_applications: related,
              migrate_from: [
                { id: from + "/", install_url: from + "/installwebapp", behavior: "suggest" },
              ],
            },
      );
    }
  }
});

it("excludes discovery from game navigation and leaves unrelated hosts alone", () => {
  for (const path of [association, "/installwebapp?test"])
    expect(NOT_PAGES.some((r) => r.test(path))).toBe(true);
  for (const site of [
    "https://next.blipit.net",
    "https://next.legends.blipit.net",
    "https://staging.blipit.net.example",
    "http://blipit.net",
  ]) {
    expect(manifestEntries(site, entries)).toEqual(entries.slice(0, 3));
    for (const path of [
      association,
      "/installwebapp",
      "/manifest.webmanifest",
      "/staging.webmanifest",
    ])
      expect(request(site, path).headers.get("x-middleware-next")).toBe("1");
  }
});
