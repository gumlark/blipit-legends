import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

import middleware from "../../../middleware";

import { legends, manifestEntries, migrationManifests, original } from "./migrationManifest";
import { NOT_PAGES } from "./notPages";

const base = JSON.parse(
  readFileSync(import.meta.dirname + "/../../../public/manifest.webmanifest", "utf8"),
);
const manifests = migrationManifests(base);
const association = "/.well-known/web-app-origin-association";
const request = (site: string, path: string) => middleware(new Request(site + path));

it("suggests a move between the real IDs and keeps both install pages in scope", async () => {
  expect(manifests["original.webmanifest"]).toEqual({
    ...base,
    migrate_to: { id: new URL(base.id, legends).href, install_url: legends + "/installwebapp" },
  });
  expect(manifests["legends.webmanifest"]).toEqual({
    ...base,
    migrate_from: [
      {
        id: new URL(base.id, original).href,
        install_url: original + "/installwebapp",
        behavior: "suggest",
      },
    ],
  });
  expect(await request(original, association).json()).toEqual({
    [legends + "/"]: { allow_migration: true },
  });
  expect(request(legends, association).status).toBe(404);
  for (const site of [original, legends]) {
    const html = await request(site, "/installwebapp").text();
    expect(html).toContain('href="/manifest.webmanifest"');
    expect(html).not.toContain("<script");
    expect(request(site, "/").headers.get("x-middleware-next")).toBe("1");
  }
  for (const path of [association, "/installwebapp?test"])
    expect(NOT_PAGES.some((r) => r.test(path))).toBe(true);
});

it("uses the right manifest revision offline and leaves all other hosts alone", () => {
  const entries = [
    "manifest.webmanifest",
    "original.webmanifest",
    "legends.webmanifest",
    "index.html",
  ].map((url, revision) => ({ url, revision }));
  for (const [site, index] of [
    [original, 1],
    [legends, 2],
    ["https://staging.blipit.net", 0],
    ["https://next.blipit.net", 0],
    ["https://blipit.net.example", 0],
  ] as const) {
    expect(manifestEntries(site, entries)).toEqual([
      { url: "manifest.webmanifest", revision: index },
      entries[3],
    ]);
    const response = request(site, "/manifest.webmanifest");
    if (index)
      expect(response.headers.get("x-middleware-rewrite")).toBe(site + "/" + entries[index].url);
    else
      for (const path of [association, "/installwebapp", "/manifest.webmanifest"])
        expect(request(site, path).headers.get("x-middleware-next")).toBe("1");
  }
});
