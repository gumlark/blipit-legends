import { expect, it, vi } from "vitest";

import { readChoice } from "./choice";
import { site } from "./eligibility";
import { filterPages, publicRoute } from "./routes";

it.each([
  ["legends.blipit.net", "production"],
  ["blipit.net", "production"],
  ["staging.legends.blipit.net", "staging"],
  ["staging.blipit.net", "staging"],
  ["blipit.net.example", "preview"],
  ["localhost", "preview"],
])("classifies %s exactly", (host, environment) => expect(site(host)).toBe(environment));

it("strips ids and link parameters and rechecks eligibility for each page", () => {
  const origin = "https://legends.blipit.net";
  let allowed = true;
  const filter = filterPages({ origin } as Location, publicRoute, () => allowed);
  const event = { type: "pageview", url: origin + "/teams/private/edit?name=local#fragment" };
  expect(filter(event)).toEqual({ type: "pageview", url: origin + "/teams/:teamId/edit" });
  expect(filter({ ...event, type: "event" })).toBeNull();
  expect(filter({ ...event, url: "https://elsewhere.example/teams" })).toBeNull();
  expect(filter({ ...event, url: origin + "/unknown" })).toBeNull();
  expect(filter({ ...event, url: origin + "/practice/pitching?name=private" })).toEqual({
    type: "pageview",
    url: origin + "/practice/pitching",
  });
  expect(publicRoute("/practice/pitching/private")).toBeUndefined();
  allowed = false;
  expect(filter(event)).toBeNull();
});

it("defaults only intact OKs to offline counts and respects explicit changes", () => {
  const at = Date.UTC(2026, 11, 31);
  const clock = vi.spyOn(Date, "now").mockReturnValue(at + 86400000);
  try {
    const answer = (a: string, offline?: number, revision?: number, day = at) =>
      readChoice({
        document: {
          cookie:
            "blipit_player=" +
            encodeURIComponent(JSON.stringify({ a, at: day, offline, revision })),
        },
      } as Window);
    expect(answer("yes", undefined, undefined, at - 86400000)?.offline).toBeUndefined();
    expect(answer("yes", 1, 1, at - 86400000)?.offline).toBe(true);
    expect(answer("yes", undefined, undefined, at + 86400000)?.offline).toBe(true);
    expect(answer("yes")?.offline).toBe(true);
    expect(answer("yes", undefined, 2)?.offline).toBeUndefined();
    expect(answer("yes", 1, -1)?.offline).toBeUndefined();
    expect(answer("no", 1)?.offline).toBeUndefined();
    expect(answer("yes", 1, 3)?.offline).toBe(true);
  } finally {
    clock.mockRestore();
  }
});
