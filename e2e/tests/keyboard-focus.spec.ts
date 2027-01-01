import { expect, type Locator } from "@playwright/test";

import { loadFixture, resetAppState } from "../utils/helpers";
import { pageTest as test } from "../utils/helpers.pages";

async function expectRing(control: Locator) {
  await expect(control).toBeFocused();
  await expect
    .poll(() =>
      control.evaluate((element) => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return {
          visible:
            element.matches(":focus-visible") &&
            style.outlineStyle === "solid" &&
            style.outlineColor !== "rgba(0, 0, 0, 0)" &&
            parseFloat(style.outlineWidth) >= 2 &&
            Math.abs(parseFloat(style.outlineOffset)) >= 2,
          unobscured: element.contains(top),
        };
      }),
    )
    .toEqual({ visible: true, unobscured: true });
}

test(
  "Keyboard focus across Home, a season and game stats",
  { tag: "@desktop-only" },
  async ({ page }) => {
    const press = (key: string) => page.keyboard.press(key);
    // Allow optional header and install actions without fixing their number or using focus().
    async function tabTo(id: string) {
      const target = page.getByTestId(id);
      await expect(target).toBeVisible();
      for (let i = 0; i < 30; i++) {
        await press("Tab");
        if (await target.evaluate((element) => element === document.activeElement)) break;
      }
      await expectRing(target);
    }

    await resetAppState(page);
    await tabTo("home-new-game-button");
    await tabTo("home-manage-teams-button");
    await press("Tab");
    await expectRing(page.getByTestId("home-load-saves-button"));

    await page.goto("/leagues/new?mode=allAutogen");
    for (let i = 0; i < 2; i++) await page.getByTestId("wizard-next-button").click();
    await page.getByTestId("managed-team-options").selectOption({ index: 1 });
    await page.getByTestId("create-season-button").click();
    await tabTo("rename-season-button");
    await tabTo("play-next-game-button");
    await tabTo("home-studio-link");

    await loadFixture(page, "mid-game-with-rbi.json");
    await tabTo("team-tab-away");
    await press("Tab");
    await expectRing(page.getByTestId("team-tab-home"));
    await press("Shift+Tab");
    await expectRing(page.getByTestId("team-tab-away"));
    await tabTo("stats-mode-career");
    await tabTo("batter-row-1");

    // Loading a save leaves the tab sequence in the game, past the header.
    await tabTo("home-report-link");
    await tabTo("saves-button");
    await press("Enter");
    await expectRing(page.getByTestId("save-game-button"));
    await press("Tab");
    await expectRing(page.getByTestId("saves-modal").getByTestId("load-save-button").first());
    await press("Shift+Tab");
    await expectRing(page.getByTestId("save-game-button"));
    await tabTo("saves-modal-close-button");
    await press("Escape");
    await expectRing(page.getByTestId("saves-button"));
    await tabTo("instructions-help-button");
    await press("Enter");
    await expectRing(page.getByTestId("instructions-close-button"));
    await press("Escape");
    await expectRing(page.getByTestId("instructions-help-button"));
  },
);
