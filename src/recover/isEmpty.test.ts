import "fake-indexeddb/auto";

import { CustomTeamStore } from "@feat/customTeams/storage/customTeamStore";
import { Dexie } from "dexie";
import { afterEach, beforeEach, expect, it } from "vitest";

import { _resetDbSingletonForTests } from "@storage/db";
import { PROFILE_KEY } from "@storage/progressProfile";
import { makePlayer } from "@test/helpers/customTeams";

import { isEmpty } from "./portable";

/** jsdom has no locks. The browser tests cover a second tab that holds this one. */
Object.defineProperty(navigator, "locks", {
  configurable: true,
  value: {
    request: async (_: string, ...rest: unknown[]) =>
      (rest.at(-1) as (lock: object) => unknown)({}),
  },
});

const clear = async () => {
  await _resetDbSingletonForTests();
  for (const { name } of await indexedDB.databases()) await Dexie.delete(name!);
  localStorage.clear();
  sessionStorage.clear();
};
const addTeam = async (id: string, name: string) => {
  // Reading for a copy closes the database, as it would on the page that does it.
  await _resetDbSingletonForTests();
  await CustomTeamStore.createCustomTeam(
    { name, roster: { lineup: [makePlayer()], bench: [], pitchers: [] } },
    { id },
  );
};

beforeEach(clear);
afterEach(clear);

it("counts the two teams that the game adds by itself as nothing", async () => {
  expect(await isEmpty()).toBe(true);
  await addTeam("ct_demo_lak", "Lakewood");
  expect(await isEmpty()).toBe(true);
  await addTeam("ct_own", "Mine");
  expect(await isEmpty()).toBe(false);
});

it("is never empty where an earlier copy is kept", async () => {
  localStorage.setItem(
    PROFILE_KEY,
    JSON.stringify({
      active: { name: "ballgame" },
      previous: [{ name: `ballgameimport${"a".repeat(32)}`, prefs: {} }],
    }),
  );
  expect(await isEmpty()).toBe(false);
});

it("counts a team of the game's that the player changed", async () => {
  await addTeam("ct_demo_lak", "Lakewood");
  await _resetDbSingletonForTests();
  await new Promise((later) => setTimeout(later, 5));
  await CustomTeamStore.updateCustomTeam("ct_demo_lak", { name: "My Own Nine" });
  await _resetDbSingletonForTests();
  expect(await isEmpty()).toBe(false);
});

it.each(["teamDraft:new", "seasonGameInProgress", "seasonGameInProgress:s1"])(
  "counts what was begun and not saved: %s",
  async (key) => {
    localStorage.setItem(key, "{}");
    expect(await isEmpty()).toBe(false);
  },
);

it.each(["gameBeingSaved", "gameLeft", "teamDraft:new"])(
  "counts it in the tab too: %s",
  async (key) => {
    sessionStorage.setItem(key, "{}");
    expect(await isEmpty()).toBe(false);
  },
);
