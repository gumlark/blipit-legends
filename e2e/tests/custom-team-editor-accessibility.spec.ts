import { expect, type Locator, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { openPlayer, openRoster, openWholeNewTeam, resetAppState } from "../utils/helpers";

const AXE = readFileSync(createRequire(__filename).resolve("axe-core/axe.min.js"), "utf8");

async function audit(region: Locator, screen: string) {
  const issues = await region.evaluate(async (element) => {
    await document.fonts.ready;
    const { axe } = window as unknown as { axe: typeof import("axe-core") };
    const { violations } = await axe.run(element, {
      runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
    });
    return violations.map(({ id, nodes }) => [
      id,
      ...nodes.map(({ html, failureSummary }) => [html, failureSummary]),
    ]);
  });
  expect.soft(issues, screen).toEqual([]);
}

test.describe("Team editor accessibility", { tag: "@desktop-only" }, () => {
  // Start in the layout under test so a late desktop-to-phone resize cannot
  // remount the editor controls during the focus check.
  test.use({ viewport: { width: 320, height: 568 } });

  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
    await openWholeNewTeam(page, "Bay Owls");
    await page.evaluate(AXE);
  });

  test("the uniform fallback and batting order stay readable", async ({ page }) => {
    const look = page.getByTestId("team-step-look");
    await look.click();
    await expect(look).toHaveAttribute("aria-current", "step");
    await expect(page.getByTestId("team-editor-title")).toBeFocused();
    const stage = page.getByTestId("team-stage");
    const model = stage.getByTestId("uniform-model");
    // Lose the existing WebGL context so the 2D drawing appears against the field.
    if (await model.isVisible()) {
      await expect(model).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
      await model.locator("canvas").dispatchEvent("webglcontextlost");
    }
    const captions = stage.locator("figcaption");
    await expect(captions).toHaveText(["Home", "Road"]);
    for (const caption of await captions.all()) {
      await expect(caption).toBeInViewport({ ratio: 1 });
      // The retry callout must leave the caption unobscured.
      await caption.click({ trial: true, timeout: 5000 });
    }
    await audit(stage, "2D uniforms");

    await page.getByTestId("look-tab-colors").press("ArrowRight");
    const jersey = page.getByRole("tabpanel", { name: "Jersey" });
    const stripes = jersey.getByRole("radio", { name: "Pinstripes" });
    await stripes.press("Space");
    await page.getByTestId("look-tab-jersey").press("End");
    await expect(page.getByRole("tabpanel", { name: "Mascot" })).toBeVisible();
    await page.getByTestId("look-tab-mascot").press("ArrowLeft");
    await expect(page.getByTestId("look-tab-jersey")).toBeFocused();
    await expect(stripes).toBeChecked();

    const lineup = await openRoster(page);
    const handles = lineup.getByRole("button", { name: /^Move / });
    await expect(handles).toHaveCount(9);
    for (let index = 0; index < 9; index++) {
      await expect(handles.nth(index)).toHaveAccessibleName(
        new RegExp(`batting order ${index + 1}$`),
      );
    }
    await audit(lineup, "Lineup");
  });

  test("Info and Ratings keep unsaved edits while changing players at 320px", async ({ page }) => {
    const player = await openPlayer(page);
    const name = player.getByTestId("custom-team-player-name-input");
    const next = page.getByTestId("next-player");
    const editor = page.getByTestId("manage-teams-editor-shell");
    await name.fill("Morgan River");
    await expect(next).toHaveAccessibleName(/^Next .+/);
    const textColor = await next.evaluate((button) => getComputedStyle(button).color);
    await expect(next.locator("small")).toHaveCSS("color", textColor);
    await expect(next).toBeInViewport({ ratio: 1 });
    await audit(editor, "Player info and Next");

    await page.getByTestId("player-tab-info").press("End");
    const ratings = page.getByTestId("player-tab-ratings");
    await expect(ratings).toBeFocused();
    await expect(player).toHaveAccessibleName("Ratings");
    const contact = player.getByRole("slider", { name: "Contact" });
    await contact.press("Home");
    await contact.press("ArrowRight");
    await expect(contact).toHaveValue("1");
    await expect(next).toBeInViewport({ ratio: 1 });
    await audit(editor, "Player ratings and Next");

    await next.press("Enter");
    await expect(page.getByTestId("previous-player")).toBeEnabled();
    await expect(ratings).toHaveAttribute("aria-selected", "true");
    await page.getByTestId("previous-player").press("Enter");
    await expect(contact).toHaveValue("1");
    await ratings.press("Home");
    await expect(player).toHaveAccessibleName("Info");
    await expect(name).toHaveValue("Morgan River");
    await page.getByTestId("custom-team-player-done").click();
    await expect(page.getByTestId("custom-team-open-player").first()).toBeFocused();
    await page.getByTestId("team-step-name").click();
    await page.getByTestId("custom-team-cancel-button").click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Keep editing" }).click();
    await openPlayer(page);
    await expect(name).toHaveValue("Morgan River");
  });
});
