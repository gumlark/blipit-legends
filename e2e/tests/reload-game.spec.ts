import { expect, type Page, test } from "@playwright/test";

import { decisionPanel, loadScenario, openIn, type View } from "../utils/broadcastManager";
import {
  createMixedManagedSeason,
  dismissUnseenPitch,
  gameScore,
  openClassicPanel,
  playbackButton,
  resetAppState,
  setFixturePacing,
  startGameViaPlayBall,
} from "../utils/helpers";

/** Where the page keeps the game when it goes away: a league game in one place, others in another. */
const KEPT = `(() => {
  const kept = JSON.parse(
    sessionStorage.getItem("gameLeft") ?? localStorage.getItem("seasonGameInProgress:" + localStorage.getItem("seasonGameWasLast")) ?? "null",
  );
  return kept && { snapshot: kept.stateSnapshot, setup: kept.setup };
})()`;

type Kept = {
  snapshot: { state: { pitchKey: number; inning: number; atBat: 0 | 1 } };
  setup: { strategy: string };
} | null;

/** The game as it stands, after asking the page to keep it now. */
const gameNow = (page: Page): Promise<Kept> =>
  page.evaluate(`window.dispatchEvent(new Event("pagehide")); ${KEPT}`);

const pitchNow = async (page: Page) => (await gameNow(page))?.snapshot.state.pitchKey ?? -1;

/** Scheduler delays for old recordings and for both current broadcast views. */
const SLOW = 1200;
const BROADCAST_DELAY = 60;

/** After the first page, the next pitch is never thrown, so that the game stands still. */
const standStillAfterReload = (page: Page) =>
  page.addInitScript(`
    window.keptByLastPage = ${KEPT};
    if (window.keptByLastPage) {
      localStorage.setItem("speed", "${SLOW}");
      const { setTimeout } = window;
      window.setTimeout = (run, delay, ...rest) =>
        delay === ${SLOW} || delay === ${BROADCAST_DELAY} ? 0 : setTimeout(run, delay, ...rest);
    }
  `);

/** Reloads, and expects the very same game: count, runners, lineups, stats, luck and settings. */
const expectSameGameAfterReload = async (
  page: Page,
  reload: () => Promise<unknown> = () => page.reload(),
) => {
  await Promise.all([page.waitForEvent("load"), reload()]);
  const before = await page.evaluate<Kept>("window.keptByLastPage");
  expect(before).not.toBeNull();
  await expect(gameScore(page)).toBeVisible({ timeout: 90_000 });
  await expect.poll(() => gameNow(page), { timeout: 30_000 }).toEqual(before);
  return before!;
};

/** Reloading, as the notice of a new version asks for, never sends a game back. */
test.describe("Reloading a game", { tag: "@once-per-engine" }, () => {
  test("an exhibition game goes on from the same pitch, with the strategy just chosen", async ({
    page,
  }) => {
    await standStillAfterReload(page);
    await resetAppState(page);
    await startGameViaPlayBall(page, { seed: "reload1", managedTeam: "0", pacing: "fast" });
    await openClassicPanel(page);
    await page.getByTestId("manager-mode-toggle").uncheck();
    await expect.poll(() => pitchNow(page), { timeout: 60_000 }).toBeGreaterThan(3);

    const { setup } = await expectSameGameAfterReload(page);
    expect(setup).toMatchObject({ managerMode: false });
  });

  test("a league game goes on from the same pitch", async ({ page }) => {
    await standStillAfterReload(page);
    await resetAppState(page);
    await setFixturePacing(page, "fast");
    await createMixedManagedSeason(page);
    await page.getByTestId("simulate-day-button").click();
    await page.getByTestId("watch-next-game-button").click();
    await expect.poll(() => pitchNow(page), { timeout: 60_000 }).toBeGreaterThan(3);

    await expectSameGameAfterReload(page);
  });

  for (const view of ["classic", "broadcast"] satisfies View[]) {
    test(
      `an answered decision stays answered (${view})`,
      { tag: view === "broadcast" ? "@desktop-only" : [] },
      async ({ page }) => {
        if (view === "broadcast") test.setTimeout(300_000);
        await openIn(page, view);
        await standStillAfterReload(page);
        await loadScenario(page);
        await expect(decisionPanel(page)).toBeVisible({ timeout: 30_000 });
        const asked = await pitchNow(page);
        await decisionPanel(page).getByRole("button", { name: /skip$/i }).click();
        await expect.poll(() => pitchNow(page), { timeout: 60_000 }).toBeGreaterThan(asked);

        await expectSameGameAfterReload(page);
      },
    );

    test(`a waiting decision is asked again (${view})`, async ({ page }) => {
      if (view === "broadcast") test.setTimeout(300_000);
      await openIn(page, view);
      await standStillAfterReload(page);
      await loadScenario(page);
      await expect(decisionPanel(page)).toBeVisible({ timeout: 30_000 });

      await expectSameGameAfterReload(page);
      await expect(decisionPanel(page)).toBeVisible({ timeout: 30_000 });
    });
  }

  test("the notice of a new version waits for the end of the half-inning", async ({ page }) => {
    await resetAppState(page);
    // This seed's first half-inning is 9 pitches long.
    await startGameViaPlayBall(page, { seed: "reload8", pacing: "fast" });
    await expect.poll(() => pitchNow(page), { timeout: 30_000 }).toBeGreaterThan(1);
    const half = async () => {
      const { inning, atBat } = (await gameNow(page))!.snapshot.state;
      return `${inning}:${atBat}`;
    };
    const opened = await half();

    // The rest of the half-inning needs no watching.
    await setFixturePacing(page, "instant");
    await page.goto("/game?_sw_update=1");
    await expect(gameScore(page)).toBeVisible({ timeout: 20_000 });
    // A saved pitch ahead of the picture holds play until the viewer returns.
    await dismissUnseenPitch(page);
    await expect(page.getByTestId("update-banner")).toBeVisible({ timeout: 30_000 });
    expect(await half()).not.toBe(opened);
    await expect(page.getByTestId("update-banner")).toContainText("goes on from the same pitch");
  });

  test("Update now goes on from the same pitch", async ({ page }) => {
    await standStillAfterReload(page);
    await resetAppState(page);
    // The player put it off, and comes back to it with the button in the game's controls.
    await page.goto("/?_sw_update=1");
    await page.getByRole("button", { name: "Later" }).click();
    await startGameViaPlayBall(page, { seed: "reload3", pacing: "fast" });
    await expect.poll(() => pitchNow(page), { timeout: 60_000 }).toBeGreaterThan(3);
    await page.evaluate(() => history.replaceState(history.state, "", "/game?_sw_update=1"));
    await expectSameGameAfterReload(page);
    await dismissUnseenPitch(page);
    await page.getByTestId("update-button").click();
    await expectSameGameAfterReload(page, () =>
      page.getByRole("button", { name: "Update now" }).click(),
    );
  });

  test.describe("in an older version", () => {
    // In Safari a request the service worker makes can't be answered by the test.
    test.use({ serviceWorkers: "block" });

    // Found on 2026-12-29: after each release, returning players start the version saved on their
    // device, whose 3D files are gone from the site.
    test(
      "3D of an older version offers the update instead of a dead end",
      { tag: "@desktop-only" },
      async ({ page, context }) => {
        await context.route("**/broadcast/offline.json", async (route) => {
          const files = [{ path: "assets/broadcast/index-newer.js", bytes: 1, hash: "a" }];
          await route.fulfill({ json: { page: "assets/index-newer.js", files } });
        });
        await context.route(/\/assets\/broadcast\/stadium-/, (route) =>
          route.fulfill({ status: 404 }),
        );
        await startGameViaPlayBall(page, { seed: "old3d", pacing: "fast" });
        await page.getByRole("radio", { name: "TV (3D)" }).check({ force: true });
        const why = page.getByTestId("broadcast-unavailable");
        await expect(why).toContainText("BlipIt has a new version, and 3D needs it");
        await expect.poll(() => pitchNow(page), { timeout: 60_000 }).toBeGreaterThan(1);

        // The new version has been downloaded. The notice doesn't wait for the half-inning's end.
        await page.goto("/game?_sw_update=1");
        await expect(why).toContainText("Choose Update now", { timeout: 30_000 });
        await dismissUnseenPitch(page);
        await page.getByRole("button", { name: "Update now" }).click({ trial: true });
      },
    );
  });

  test("a closed notice leaves an Update button on every page", async ({ page }) => {
    await resetAppState(page);
    await page.goto("/?_sw_update=1");
    const notice = page.getByTestId("update-banner");
    const button = page.getByTestId("update-button");
    await expect(notice).toBeVisible({ timeout: 30_000 });
    await expect(button).toHaveCount(0);

    // The bottom of the page can still be reached while the notice is there.
    await page.getByTestId("home-version").scrollIntoViewIfNeeded();
    await page.getByRole("button", { name: "Later" }).click();
    await expect(notice).toHaveCount(0);
    await expect(button).toBeFocused();

    for (const path of ["/", "/teams", "/saves", "/leagues", "/exhibition/new"]) {
      await page.goto(`${path}?_sw_update=1`);
      await expect(button).toBeVisible({ timeout: 30_000 });
      await expect(button).toHaveCount(1);
      await button.click({ trial: true });
      await expect(notice).toHaveCount(0);
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await button.click();
    await expect(notice).toBeVisible();
    await expect(page.getByRole("button", { name: "Update now" })).toBeFocused();
  });

  test("the notice of a new version steps aside for a decision", async ({ page }) => {
    await openIn(page, "classic");
    await loadScenario(page);
    await expect(decisionPanel(page)).toBeVisible({ timeout: 30_000 });
    await gameNow(page);
    await page.goto("/game?_sw_update=1");
    const skip = decisionPanel(page).getByRole("button", { name: /skip$/i });
    await expect(skip).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("update-banner")).toHaveCount(0);
    await skip.click();
  });
});

test(
  "a paused game is still paused after a reload, and the next game is not",
  { tag: "@once-per-engine" },
  async ({ page }) => {
    test.setTimeout(150_000);
    await openIn(page, "classic");
    await resetAppState(page);
    await startGameViaPlayBall(page, { seed: "paused-reload" });
    await playbackButton(page).click();
    await expect(playbackButton(page)).toHaveAccessibleName(/^(Resume|Play)/);
    const pitch = await pitchNow(page);
    await page.reload();
    await expect(gameScore(page)).toBeVisible({ timeout: 90_000 });
    await expect(playbackButton(page)).toHaveAccessibleName(/^(Resume|Play)/);
    await page.waitForTimeout(3_000);
    expect(await pitchNow(page)).toBe(pitch);

    await playbackButton(page).click();
    await expect.poll(() => pitchNow(page), { timeout: 60_000 }).toBeGreaterThan(pitch);
    await playbackButton(page).click();
    await startGameViaPlayBall(page, { seed: "after-a-pause" });
    await expect(playbackButton(page)).toHaveAccessibleName(/^Pause/);
  },
);

test(
  "Help pauses a game only while it is open, also through a reload",
  { tag: "@once-per-engine" },
  async ({ page }) => {
    await resetAppState(page);
    await startGameViaPlayBall(page, { seed: "help-reload" });
    await page
      .getByRole("button", { name: /How to play/ })
      .first()
      .click();
    await expect(page.getByTestId("instructions-modal")).toBeVisible();
    await page.reload();
    await expect(gameScore(page)).toBeVisible({ timeout: 90_000 });
    await expect(playbackButton(page)).toHaveAccessibleName(/^Pause/);
  },
);

for (const [name, file] of [
  ["first file", /\/assets\/index-[^/]*\.js/],
  ["later file", /\/assets\/startGame-[^/]*\.js/],
  ["stylesheet", /\/assets\/startGame-[^/]*\.css/],
] as const)
  test(
    `a ${name} that can't load leaves a message and a way to try again`,
    { tag: "@once-per-engine" },
    async ({ page }) => {
      await page.route(file, (route) => route.abort());
      await page.goto("/");
      await expect(page.getByRole("alert")).toContainText("Legends could not open.");
      await page.unroute(file);
      await page.getByRole("button", { name: "Reload" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText("could not open")).toHaveCount(0);
    },
  );

for (const [name, file] of [
  ["first file", /\/assets\/index-[^/]*\.js/],
  ["later file", /\/assets\/startGame-[^/]*\.js/],
] as const) {
  test(
    `a ${name} that is cut off once doesn't stop the game from opening`,
    { tag: "@once-per-engine" },
    async ({ page }) => {
      let said = false;
      await page.exposeFunction("saidItCouldNotOpen", () => (said = true));
      await page.addInitScript(() => {
        new MutationObserver(() => {
          if (document.querySelector('#game [role="alert"]'))
            (window as unknown as { saidItCouldNotOpen: () => void }).saidItCouldNotOpen();
        }).observe(document, { childList: true, subtree: true });
      });
      let cut = 0;
      await page.route("**/visits.js", (route) => route.abort());
      await page.route(file, (route) => (cut++ ? route.continue() : route.abort()));
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });
      expect(cut).toBeGreaterThan(1);
      expect(said).toBe(false);
      // The next time counts as a first time again.
      expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
    },
  );

  test(
    `a ${name} that arrives broken every time leaves the message`,
    { tag: "@once-per-engine" },
    async ({ page }) => {
      let pages = 0;
      page.on("request", (request) => {
        if (request.isNavigationRequest()) pages++;
      });
      // It can be fetched, so the page tries again, but it never runs.
      await page.route(file, (route) => route.fulfill({ status: 404, body: "" }));
      await page.goto("/");
      await expect(page.getByRole("alert")).toContainText("Legends could not open.");
      await page.waitForTimeout(1_500);
      expect(pages).toBe(2);
    },
  );
}

test(
  "somebody else's broken module says nothing about the game",
  { tag: "@once-per-engine" },
  async ({ page }) => {
    await page.route("https://extension.example/**", (route) => route.abort());
    await page.route("**/", async (route) => {
      const response = await route.fetch();
      const html = await response.text();
      const theirs = '<script type="module" src="https://extension.example/a.js"></script>';
      await route.fulfill({ response, body: html.replace("</body>", `${theirs}</body>`) });
    });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("could not open")).toHaveCount(0);
  },
);
