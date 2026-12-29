import { type BrowserContext, expect, type Page, test } from "@playwright/test";

import {
  createMixedManagedSeason,
  expectGameOnScreen,
  gameScore,
  playbackButton,
  resetAppState,
  setFixturePacing,
  startGameViaPlayBall,
} from "../utils/helpers";

const MOVED = "This game moved to another tab";
const movedNote = (page: Page) => page.getByText(MOVED);

/** Every stored game, by its id: how far it is and whether it is over. */
const storedGames = (page: Page) =>
  page.evaluate(async () => {
    const found: { id: string; pitch: number; status: string }[] = [];
    for (const { name } of await indexedDB.databases()) {
      if (!name?.includes("engineGames")) continue;
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      if (db.objectStoreNames.contains("docs")) {
        const rows = await new Promise<Record<string, never>[]>((resolve, reject) => {
          const request = db.transaction("docs").objectStore("docs").getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        for (const row of rows) {
          const { id, status, body } = row as unknown as {
            id: string;
            status: string;
            body: { app: { view?: { pitchKey: number } } };
          };
          if (body?.app?.view) found.push({ id, status, pitch: body.app.view.pitchKey });
        }
      }
      db.close();
    }
    return found;
  });
const pitchStored = async (page: Page) => (await storedGames(page))[0]?.pitch ?? -1;

const openInNewTab = async (context: BrowserContext, address: string): Promise<Page> => {
  const tab = await context.newPage();
  await tab.goto(address);
  return tab;
};

/** The newest tab gets the game, and the one that had it stops. */
test.describe("A game in two tabs", () => {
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
    const there = await pitchStored(page);
    await page.getByRole("button", { name: "Bring it back here" }).click();
    await expect(movedNote(page)).toHaveCount(0, { timeout: 15_000 });
    await expectGameOnScreen(page);
    expect(await pitchStored(page)).toBeGreaterThanOrEqual(there);
    await expect.poll(() => pitchStored(page), { timeout: 30_000 }).toBeGreaterThan(there);

    await other.bringToFront();
    await expect(movedNote(other)).toBeVisible();
    await expect(other.getByRole("button", { name: "Back to Home" })).toBeVisible();
    expect(await storedGames(other)).toHaveLength(1);
  });

  test("is taken from a tab that never answers", async ({ page, context }) => {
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
    await page.bringToFront();
    await expect(movedNote(page)).toBeVisible({ timeout: 15_000 });
    expect(await storedGames(page)).toHaveLength(1);
  });

  test("a different game in another tab pauses this one", async ({ page, context }) => {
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
  });
});

test.describe("A league game in two tabs", { tag: "@league" }, () => {
  test("counts once, where it ended", async ({ page, context }) => {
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
      .poll(async () => (await stored(page))?.pitch ?? -1, { timeout: 30_000 })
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
  });
});
