import { type BrowserContext, expect, type Page, test } from "@playwright/test";

import {
  createMixedManagedSeason,
  expectGameOnScreen,
  gameScore,
  pauseGame,
  playbackButton,
  resetAppState,
  resumeGame,
  setFixturePacing,
  startGameViaPlayBall,
} from "../utils/helpers";

const MOVED = "This game moved to another tab";
const movedNote = (page: Page) => page.getByText(MOVED);

interface StoredGame {
  id: string;
  status: string;
  body: { app: { view?: { pitchKey: number } } };
}

/** What a collection holds on the disk, whatever the page itself has read of it. */
const readStored = <T>(page: Page, collection: string): Promise<T[]> =>
  page.evaluate(async (wanted) => {
    const done = <R>(request: IDBRequest<R>) =>
      new Promise<R>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const found: unknown[] = [];
    for (const { name } of await indexedDB.databases()) {
      if (!name?.includes(wanted)) continue;
      const db = await done(indexedDB.open(name));
      if (db.objectStoreNames.contains("docs"))
        found.push(...(await done(db.transaction("docs").objectStore("docs").getAll())));
      db.close();
    }
    return found as T[];
  }, collection);

const storedGames = async (page: Page) =>
  (await readStored<StoredGame>(page, "engineGames")).filter(({ body }) => body?.app?.view);
const pitchOf = (game?: StoredGame) => game?.body.app.view?.pitchKey ?? -1;
const pitchStored = async (page: Page) => pitchOf((await storedGames(page))[0]);

const openInNewTab = async (context: BrowserContext, address: string): Promise<Page> => {
  const tab = await context.newPage();
  await tab.goto(address);
  return tab;
};

/** The newest tab gets the game, and the one that had it stops. */
test.describe("A game in two tabs", { tag: "@once-per-engine" }, () => {
  test("goes on in the new tab, and can be brought back", async ({ page, context }) => {
    await startGameViaPlayBall(page, { pacing: "fast" });
    await expect.poll(() => pitchStored(page), { timeout: 30_000 }).toBeGreaterThan(2);
    const before = await pitchStored(page);

    const other = await openInNewTab(context, "/game");
    await expectGameOnScreen(other);
    await expect(movedNote(other)).toHaveCount(0);
    await expect.poll(() => pitchStored(other), { timeout: 30_000 }).toBeGreaterThan(before);

    await page.bringToFront();
    await expect(movedNote(page)).toBeVisible();
    expect(await page.title()).toContain(MOVED);
    const there = await pitchStored(page);
    await page.getByRole("button", { name: "Bring it back here" }).click();
    await expect(movedNote(page)).toHaveCount(0, { timeout: 15_000 });
    await expectGameOnScreen(page);
    expect(await pitchStored(page)).toBeGreaterThanOrEqual(there);
    await expect.poll(() => pitchStored(page), { timeout: 30_000 }).toBeGreaterThan(there);
    expect(await page.title()).not.toContain(MOVED);

    await other.bringToFront();
    await expect(movedNote(other)).toBeVisible();
    await expect(other.getByRole("button", { name: "Back to Home" })).toHaveCount(0);
    await expect(
      other.getByRole("link", { name: "BlipIt Baseball Legends Home", exact: true }),
    ).toBeVisible();
    expect(await storedGames(other)).toHaveLength(1);
  });

  test(
    "is taken from a tab that never answers",
    { tag: "@desktop-only" },
    async ({ page, context }) => {
      // Like a tab that the browser put to sleep: it hears nothing of the others.
      await page.addInitScript(() => {
        class Asleep extends EventTarget {
          postMessage() {}
          close() {}
        }
        Object.assign(window, { BroadcastChannel: Asleep });
      });
      await startGameViaPlayBall(page, { pacing: "fast" });
      await expect.poll(() => pitchStored(page), { timeout: 30_000 }).toBeGreaterThan(2);
      const before = await pitchStored(page);

      const other = await openInNewTab(context, "/game");
      await expectGameOnScreen(other);
      await expect.poll(() => pitchStored(other), { timeout: 30_000 }).toBeGreaterThan(before);

      // It may not write to the game any more, and says so.
      await pauseGame(other);
      // Whatever was still being stored is stored then.
      await other.waitForTimeout(1_500);
      const there = await pitchStored(other);
      await page.bringToFront();
      await expect(movedNote(page)).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(2_000);
      expect(await pitchStored(page)).toBe(there);
      expect(await storedGames(page)).toHaveLength(1);
    },
  );

  test(
    "a different game in another tab pauses this one",
    { tag: "@desktop-only" },
    async ({ page, context }) => {
      await startGameViaPlayBall(page, { pacing: "realistic" });
      await expect(playbackButton(page)).toHaveAttribute("aria-label", /^Pause/);

      const other = await openInNewTab(context, "/exhibition/new");
      // The screen picks two teams once they are loaded.
      for (const side of ["away", "home"])
        await expect(other.getByTestId(`new-game-custom-${side}-team-select`)).not.toHaveValue("", {
          timeout: 15_000,
        });
      await other.getByTestId("play-ball-button").click();
      await expectGameOnScreen(other);
      await expect(playbackButton(other)).toHaveAttribute("aria-label", /^Pause/);

      await page.bringToFront();
      await expect(playbackButton(page)).toHaveAttribute("aria-label", /^Resume/);
      await expect(movedNote(page)).toHaveCount(0);

      // Going on here stops the other one in its turn.
      await resumeGame(page);
      await other.bringToFront();
      await expect(playbackButton(other)).toHaveAttribute("aria-label", /^Resume/);
    },
  );
});

test.describe("A league game in two tabs", { tag: "@league" }, () => {
  test("counts once, where it ended", { tag: "@desktop-only" }, async ({ page, context }) => {
    test.setTimeout(240_000);
    await resetAppState(page);
    await setFixturePacing(page, "fast");
    await createMixedManagedSeason(page, { name: "Harbor Summer" });
    await page.getByTestId("simulate-day-button").click();
    await page.getByTestId("watch-next-game-button").click();
    await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });
    const id = decodeURIComponent(new URL(page.url()).pathname.split("/").pop()!);
    const stored = async (tab: Page) => (await storedGames(tab)).find((game) => game.id === id);
    await expect
      .poll(async () => pitchOf(await stored(page)), { timeout: 30_000 })
      .toBeGreaterThan(2);

    await setFixturePacing(page, "instant");
    const other = await openInNewTab(context, page.url());
    await expect(gameScore(other)).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(async () => (await stored(other))?.status, { timeout: 180_000 })
      .toBe("settled");

    await page.bringToFront();
    await expect(movedNote(page)).toBeVisible();
    // There is a result now, so there is no game to bring back.
    await page.getByRole("button", { name: "Bring it back here" }).click();
    await expect(movedNote(page)).toHaveCount(0, { timeout: 15_000 });
    expect((await stored(page))?.status).toBe("settled");
    const results = await readStored<{ id: string }>(page, "completedGames");
    expect(results.filter((result) => result.id === id)).toHaveLength(1);
  });
});
