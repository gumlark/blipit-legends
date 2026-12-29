import { expect, it } from "vitest";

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
  allowed = false;
  expect(filter(event)).toBeNull();
});
