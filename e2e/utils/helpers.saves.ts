import { expect, type Page } from "@playwright/test";
import { readFileSync } from "fs";
import path from "path";

import { dispatchClickUntil } from "./helpers.core";
import { seedRxdbDocuments } from "./helpers.flows";

/**
 * Opens the Saves modal by clicking the Saves button.
 */
export async function openSavesModal(page: Page): Promise<void> {
  const savesBtn = page.getByTestId("saves-button");
  const savesModal = page.getByTestId("saves-modal");
  await savesBtn.waitFor({ state: "visible", timeout: 15_000 });
  await dispatchClickUntil(
    savesBtn,
    async () => {
      await expect(savesModal).toBeVisible({ timeout: 2_000 });
    },
    { guard: async () => !(await savesModal.isVisible()) },
  );
}

/**
 * Waits for an explicit save and its load control, even when an autosave already exists.
 */
export async function saveCurrentGame(page: Page): Promise<void> {
  await openSavesModal(page);
  const save = page.getByTestId("save-game-button");
  await save.click();
  // A pre-existing autosave already has a Load button. Wait for the explicit save too.
  // The app itself waits up to 30 seconds for a busy device.
  await expect(save).toHaveText("Update save", { timeout: 35_000 });
  await expect(page.getByTestId("load-save-button").first()).toBeVisible({ timeout: 10_000 });
}

/**
 * Loads the first save slot visible in the Saves modal.
 */
export async function loadFirstSave(page: Page): Promise<void> {
  await openSavesModal(page);
  await page.getByTestId("load-save-button").first().click();
  await expect(page.getByTestId("saves-modal")).not.toBeVisible({ timeout: 10_000 });
}

/**
 * Loads the save slot whose row contains `name`.
 */
export async function loadSaveByName(page: Page, name: string): Promise<void> {
  await openSavesModal(page);
  const modal = page.getByTestId("saves-modal");
  const row = modal.locator("li").filter({ hasText: name });
  await row.getByTestId("load-save-button").click();
  await expect(page.getByTestId("saves-modal")).not.toBeVisible({ timeout: 10_000 });
}

/**
 * Seeds a game-history fixture directly into local IndexedDB for E2E setup.
 * This is intentionally separate from the removed user-facing JSON transfer UI.
 */
export async function importHistoryFixture(page: Page, fixtureName: string): Promise<void> {
  const fixturePath = path.resolve(__dirname, "../fixtures", fixtureName);
  const { payload } = JSON.parse(readFileSync(fixturePath, "utf8")) as {
    payload: {
      games: Record<string, unknown>[];
      playerGameStats: Record<string, unknown>[];
      pitcherGameStats: Record<string, unknown>[];
    };
  };
  await seedRxdbDocuments(page, "completedGames", payload.games);
  await seedRxdbDocuments(page, "batterGameStats", payload.playerGameStats);
  await seedRxdbDocuments(page, "pitcherGameStats", payload.pitcherGameStats);
}

/** Pitches thrown in the exhibition game on screen, as the page keeps it when it goes away. */
export const pitchNow = (page: Page): Promise<number> =>
  page.evaluate(() => {
    window.dispatchEvent(new Event("pagehide"));
    const left = JSON.parse(sessionStorage.getItem("gameLeft") ?? "null");
    return Number(left?.stateSnapshot.state.pitchKey ?? -1);
  });
