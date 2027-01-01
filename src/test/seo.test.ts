import { NOT_PAGES } from "@shared/utils/notPages";
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const read = (file: string) => readFileSync(path.resolve(__dirname, "../..", file), "utf8");
const page = new DOMParser().parseFromString(read("src/index.html"), "text/html");
const meta = (name: string) =>
  page.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.getAttribute("content");

it("says that the page is in English", () => {
  expect(page.documentElement.getAttribute("lang")).toBe("en");
});

it("stamps the loaded document and keeps the hosted version lookup fresh", () => {
  for (const key of ["commit", "channel", "deployment", "branch"])
    expect(meta(`blipit-${key}`)).toBe(`%VITE_BUILD_${key.toUpperCase()}%`);
  expect(JSON.parse(read("vercel.json")).headers).toContainEqual({
    source: "/version.json",
    headers: [{ key: "Cache-Control", value: "no-store" }],
  });
});

it("describes the game in the same words everywhere on the home page", () => {
  const facts = JSON.parse(page.querySelector('script[type="application/ld+json"]')!.textContent!);
  const game = facts["@graph"].find(({ url, genre }: { url: string; genre?: string[] }) =>
    Boolean(url === "https://blipit.net/" && genre),
  );
  const description = meta("description")!;
  expect(description.length).toBeLessThanOrEqual(160);
  expect(meta("og:description")).toBe(description);
  expect(meta("twitter:description")).toBe(description);
  expect(game.description).toBe(description);
  const forNoScripts = /<noscript>\s*<h1>[^<]*<\/h1>\s*<p>([^<]*)/.exec(read("src/index.html"))![1];
  expect(forNoScripts.replace(/\s+/g, " ").trim()).toBe(description);
});

it("names Gumlark as the publisher of the game and the site", () => {
  const graph: Record<string, unknown>[] = JSON.parse(
    page.querySelector('script[type="application/ld+json"]')!.textContent!,
  )["@graph"];
  const studio = graph.find((part) => part["@type"] === "Organization")!;
  expect(studio.name).toBe("Gumlark");
  for (const type of ["WebSite", "VideoGame"])
    expect(graph.find((part) => part["@type"] === type)!.publisher).toEqual({
      "@id": studio["@id"],
    });
});

it("sends an address of the app to the game, but not a missing file", () => {
  const rules: { source: string; destination: string }[] = JSON.parse(read("vercel.json")).rewrites;
  const destination = (url: string) =>
    rules.find((rule) => new RegExp("^" + rule.source + "$").test(url))?.destination;
  for (const address of ["/recover", "/recover/"])
    expect(destination(address)).toBe("/recover/index.html");
  for (const address of ["/teams/ct_abc123/edit", "/leagues/new", "/help/nope/", "/"])
    expect(destination(address)).toBe("/index.html");
  for (const address of [
    "/favicon.ico",
    "/llms.txt",
    "/help/nope.xml",
    "/assets/old.js",
    "/staging-sign-in.html",
  ])
    expect(destination(address)).toBeUndefined();
});

it("has the service worker leave the same files alone, with or without a query", () => {
  const isLeftAlone = (address: string) => NOT_PAGES.some((sign) => sign.test(address));
  for (const address of [
    "/sitemap.xml",
    "/sitemap.xml?x=1",
    "/llms.txt",
    "/broadcast/a.html",
    "/version.json",
    "/version.json?x",
    "/staging-sign-in.html",
    "/staging-sign-in.html?at=1",
  ])
    expect(isLeftAlone(address), address).toBe(true);
  for (const address of ["/", "/teams/ct_abc123/edit", "/teams?file=a.json"])
    expect(isLeftAlone(address), address).toBe(false);
});
