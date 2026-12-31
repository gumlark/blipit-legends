import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

import { installIdentity, LEGENDS_STAGING, pageTitle } from "./installation";
const original = document.title;
afterEach(() => {
  document.querySelector("link[rel=manifest]")?.remove();
  document.querySelector("meta[name=apple-mobile-web-app-title]")?.remove();
  document.title = original;
});
function setup() {
  document.head.insertAdjacentHTML(
    "beforeend",
    '<link rel="manifest" href="/manifest.webmanifest" />',
  );
  document.title = "BlipIt Baseball Legends";
}
describe("the staging installation", () => {
  it("keeps the existing id and launch path on a separate origin", () => {
    const read = (name: string) =>
      JSON.parse(
        readFileSync(`${import.meta.dirname}/../../../public/${name}.webmanifest`, "utf8"),
      );
    const live = read("manifest"),
      stage = read("staging");
    expect(stage).toEqual({
      ...live,
      name: "Staging · BlipIt Baseball Legends",
      short_name: "Staging Legends",
      description: expect.stringContaining("staging"),
      related_applications: ["staging.blipit.net", LEGENDS_STAGING].map((host) => ({
        platform: "webapp",
        url: `https://${host}/staging.webmanifest`,
      })),
    });
    expect(new URL(stage.id, "https://" + LEGENDS_STAGING).href).toBe(
      "https://staging.legends.blipit.net/",
    );
    expect(stage.start_url).toBe("/");
    expect(stage.display).toBe("standalone");
    setup();
    installIdentity(LEGENDS_STAGING);
    installIdentity(LEGENDS_STAGING);
    expect(document.title).toBe("Staging · BlipIt Baseball Legends");
    expect(pageTitle("Leagues", LEGENDS_STAGING)).toBe("Staging · Leagues");
    expect(document.querySelector("link[rel=manifest]")?.getAttribute("href")).toBe(
      "/staging.webmanifest",
    );
    expect(
      document.querySelector("meta[name=apple-mobile-web-app-title]")?.getAttribute("content"),
    ).toBe("Staging Legends");
  });
  it.each([
    "blipit.net",
    "www.blipit.net",
    "staging.blipit.net",
    "legends.blipit.net",
    "staging.legends.blipit.net.example.org",
    "localhost",
  ])("leaves %s alone", (host) => {
    setup();
    installIdentity(host);
    expect(document.title).toBe("BlipIt Baseball Legends");
    expect(document.querySelector("link[rel=manifest]")?.getAttribute("href")).toBe(
      "/manifest.webmanifest",
    );
    expect(document.querySelector("meta[name=apple-mobile-web-app-title]")).toBeNull();
  });
});

it.each([
  ["next.blipit.net", "next", "Next Original"],
  ["next.legends.blipit.net", "next-legends", "Next Legends"],
])("isolates the rehearsal install on %s", (host, file, label) => {
  setup();
  installIdentity(host);
  installIdentity(host);
  const path = "/" + file + ".webmanifest";
  const manifest = JSON.parse(
    readFileSync(import.meta.dirname + "/../../../public" + path, "utf8"),
  );
  expect(document.querySelector("link[rel=manifest]")?.getAttribute("href")).toBe(path);
  expect(
    document.querySelector("meta[name=apple-mobile-web-app-title]")?.getAttribute("content"),
  ).toBe(label);
  expect(document.title).toBe(host + " · BlipIt Baseball Legends");
  expect(manifest.name).toContain(host);
  expect(manifest.short_name).toBe(label);
  for (const field of ["start_url", "id", "scope"])
    expect(new URL(manifest[field], "https://" + host + path).href).toBe("https://" + host + "/");
  expect(manifest.related_applications).toEqual([
    { platform: "webapp", url: "https://" + host + path },
  ]);
});
