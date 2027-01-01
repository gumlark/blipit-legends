import { expect, type Page, test } from "@playwright/test";

import {
  createAutogenSeason,
  importTeamsFixture,
  resetAppState,
  startGameViaPlayBall,
  waitForLogLines,
} from "../utils/helpers";
import { test as withCable } from "../utils/helpers.network";

const RAPIER = /\/assets\/physics\/rapier-[\w-]+\.js$/;

const chooseClassic = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem("gameView", JSON.stringify("classic"));
    localStorage.setItem("speed", "150");
  });

withCable(
  "Classic plays its first game offline without downloading TV",
  { tag: "@desktop-only" },
  async ({ page, context, cable }) => {
    // Disable the browser's HTTP cache so it cannot cover for a missing precache entry.
    await context.route("**/no-such-file", (route) => route.continue());
    await chooseClassic(page);
    await resetAppState(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    const saved = await page.evaluate(async () => {
      const names = await caches.keys();
      const lists = await Promise.all(
        names
          .filter((name) => name.includes("precache"))
          .map(async (name) =>
            (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname),
          ),
      );
      return lists.flat();
    });
    expect(saved.filter((url) => RAPIER.test(url))).toHaveLength(1);
    // A dependency back to each worker would put four different solvers in the precache.
    expect(saved.filter((url) => /^\/assets\/physicsBindings-[\w-]+\.js$/.test(url))).toHaveLength(
      1,
    );
    expect(saved.some((url) => url.startsWith("/assets/broadcast/"))).toBe(false);

    // Chromium can leave a worker online even after setOffline, so stop the actual server relay.
    const responses: boolean[] = [];
    page.on("response", (response) => {
      if (RAPIER.test(response.url())) responses.push(response.fromServiceWorker());
    });
    await cable.unplug();
    await context.setOffline(true);
    await startGameViaPlayBall(page, { seed: "offline-physics" });
    await waitForLogLines(page, 3);
    expect(responses).toContain(true);
  },
);

withCable(
  "skipped league games are played in their worker offline, the first time too",
  { tag: "@desktop-only" },
  async ({ page, context, cable }) => {
    // Disable the browser's HTTP cache so it cannot cover for a missing precache entry.
    await context.route("**/no-such-file", (route) => route.continue());
    const warnings: string[] = [];
    page.on("console", (message) => {
      if (/played on the page/.test(message.text())) warnings.push(message.text());
    });
    await resetAppState(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await createAutogenSeason(page);
    expect(page.workers().map((worker) => worker.url())).not.toContainEqual(
      expect.stringContaining("playSkippedGames"),
    );

    await cable.unplug();
    await context.setOffline(true);
    const started = page.waitForEvent("worker", (worker) => /playSkippedGames/.test(worker.url()));
    await page.getByTestId("simulate-day-button").click();
    await started;
    await expect(page.getByText("Day 2 / 14")).toBeVisible({ timeout: 30_000 });
    expect(warnings).toEqual([]);
  },
);

test.describe("Required game physics", { tag: "@desktop-only" }, () => {
  test("a missing module served as HTML cannot activate a broken offline copy", async ({
    page,
    context,
  }) => {
    let intercepted = false;
    await context.route(RAPIER, async (route) => {
      if (!route.request().serviceWorker()) return route.continue();
      intercepted = true;
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<html>Missing file</html>",
      });
    });
    await resetAppState(page);
    await expect.poll(() => intercepted, { timeout: 30_000 }).toBe(true);
    await expect
      .poll(() => page.evaluate(async () => !(await navigator.serviceWorker.getRegistration())))
      .toBe(true);

    await context.unroute(RAPIER);
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  });

  test.describe("before an offline copy is installed", () => {
    test.use({ serviceWorkers: "block" });

    for (const interrupted of [false, true]) {
      const start = interrupted ? "after reconnecting and pressing Retry" : "on the first try";
      test(`the chosen game starts ${start}`, async ({ page, context }) => {
        await chooseClassic(page);
        if (interrupted) {
          await page.route(RAPIER, async (route) => {
            await context.setOffline(true);
            await route.abort("connectionreset");
          });
        }
        await importTeamsFixture(page, "fixture-teams.json", { minTeams: 2 });
        await page.goto("/exhibition/new");
        const home = page.getByTestId("new-game-custom-home-team-select");
        const away = page.getByTestId("new-game-custom-away-team-select");
        await expect(home).not.toHaveValue("");
        await expect(away).not.toHaveValue("");
        const homeTeam = await home.inputValue();
        const awayTeam = await away.inputValue();
        await page.getByTestId("seed-input").fill("nodrop");
        await page.getByRole("radio", { name: /^Home \(/ }).check();
        await page.getByRole("radio", { name: "Night" }).check();
        await page.getByTestId("play-ball-button").click();
        if (interrupted) {
          await expect(page.getByRole("alert")).toContainText("Your progress is unchanged");
          await expect(page.locator("[data-engine]")).toHaveCount(0);
          await page.keyboard.press("Tab");
          await expect(page.getByRole("button", { name: "Retry", exact: true })).toBeFocused();
          await page.unroute(RAPIER);
          await context.setOffline(false);
          await page.keyboard.press("Enter");
        }
        await expect(page.locator('[data-engine="new"]')).toBeVisible({ timeout: 15_000 });
        await waitForLogLines(page, 3);
        const kept = await page.evaluate(() => {
          window.dispatchEvent(new Event("pagehide"));
          return JSON.parse(sessionStorage.getItem("gameLeft") ?? "null");
        });
        expect(kept).toMatchObject({
          seed: "nodrop",
          setup: { homeTeam, awayTeam, managerMode: true, managedTeam: 1 },
          stateSnapshot: { state: { timeOfDay: "night" } },
        });
      });
    }
  });
});
