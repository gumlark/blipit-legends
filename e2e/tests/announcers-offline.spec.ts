import { expect, type Page } from "@playwright/test";

import {
  importTeamsFixture,
  openClassicPanel,
  openSettingsPage,
  resetAppState,
  setFixturePacing,
} from "../utils/helpers";
import { test } from "../utils/helpers.network";
import { installVoices, spokenLines } from "../utils/helpers.voices";

const BOOTH = "ballgame-broadcast-booth";

/** Leaves on the device what a game saves of the announcers before it gets to the names. */
const saveStarter = (page: Page, lists: string[]): Promise<number> =>
  page.evaluate(
    async ({ cache, lists }) => {
      const { clips, names } = (await (await fetch("/broadcast/booth/manifest.json")).json()) as {
        clips: Record<string, Record<string, string>>;
        names: string[];
      };
      const rare = new Set(names);
      const common = Object.values(clips)
        .flatMap((calls) => Object.values(calls))
        .filter((stem) => !rare.has(stem))
        .map((stem) => `${stem}.mp3`);
      // The worker keeps a list as soon as it was asked for.
      await caches.delete(cache);
      const store = await caches.open(cache);
      await store.addAll([...common, ...lists].map((file) => `/broadcast/booth/${file}`));
      for (const { url } of await store.keys())
        if (url.endsWith(".json") && !lists.some((list) => url.endsWith(list)))
          await store.delete(url);
      return (await store.keys()).length;
    },
    { cache: BOOTH, lists },
  );

const kept = (page: Page): Promise<string[]> =>
  page.evaluate(
    async (cache) =>
      (await (await caches.open(cache)).keys()).map(({ url }) => url.split("/").pop()!),
    BOOTH,
  );

const turnOn = async (page: Page) => {
  await openClassicPanel(page, "Broadcast settings");
  await openSettingsPage(page, "All volumes");
  await page
    .getByTestId("broadcast-settings")
    .getByRole("button", { name: "Unmute announcements and PA" })
    .click();
  await page.getByRole("button", { name: "Close broadcast settings" }).click();
};

test.describe("Recorded announcers offline", { tag: "@desktop-only" }, () => {
  test.describe.configure({ timeout: 180_000 });
  for (const { from, lists } of [
    { from: "with the starter and its own small list", lists: ["starter.json"] },
    { from: "with what version 4.0.0 saved", lists: ["manifest.json"] },
  ])
    test(`call a game ${from}`, async ({ page, context, cable }) => {
      await installVoices(page, 60, { recordings: true });
      await resetAppState(page);
      await setFixturePacing(page, "fast");
      await importTeamsFixture(page, "fixture-teams.json", { minTeams: 2 });
      await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      expect(await saveStarter(page, lists)).toBeGreaterThan(400);

      const before = (await kept(page)).filter((file) => file.endsWith(".mp3"));
      await cable.unplug();
      await context.setOffline(true);
      await page.goto("/");
      await page.getByTestId("home-new-game-button").click();
      await expect(page.getByTestId("new-game-custom-home-team-select")).not.toHaveValue("");
      await page.getByTestId("play-ball-button").click();
      await turnOn(page);
      const voices = async () => (await spokenLines(page)).map(({ by }) => by);
      await expect
        .poll(async () => (await voices()).length, { timeout: 60_000 })
        .toBeGreaterThan(5);
      expect(new Set(await voices())).toEqual(new Set(["recorded"]));
      expect((await kept(page)).filter((file) => file.endsWith(".json"))).toEqual(lists);

      // Get the other list through the worker after reconnecting, keeping every saved call.
      await cable.plugIn();
      await context.setOffline(false);
      await expect
        .poll(async () => (await kept(page)).filter((file) => file.endsWith(".json")).sort(), {
          timeout: 90_000,
        })
        .toEqual(["manifest.json", "starter.json"]);
      const after = new Set(await kept(page));
      expect(before.filter((file) => !after.has(file))).toEqual([]);
      expect(new Set(await voices())).toEqual(new Set(["recorded"]));
    });
});
