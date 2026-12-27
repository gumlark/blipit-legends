import { expect, type Page, test } from "@playwright/test";

import {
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

    test("a failed Rapier download waits for Retry before starting a game", async ({ page }) => {
      await chooseClassic(page);
      await page.route(RAPIER, (route) => route.abort("connectionreset"));
      await importTeamsFixture(page, "fixture-teams.json", { minTeams: 2 });
      await page.goto("/exhibition/new");
      await expect(page.getByTestId("new-game-custom-home-team-select")).not.toHaveValue("");
      await page.getByTestId("seed-input").fill("retry-physics");
      await page.getByTestId("play-ball-button").click();
      await expect(page.getByRole("alert")).toContainText("Your progress is unchanged");
      await expect(page.locator("[data-engine]")).toHaveCount(0);
      await page.unroute(RAPIER);
      await page.getByRole("button", { name: "Retry", exact: true }).click();
      await expect(page.locator('[data-engine="new"]')).toBeVisible({ timeout: 15_000 });
      await waitForLogLines(page, 3);
    });
  });
});
