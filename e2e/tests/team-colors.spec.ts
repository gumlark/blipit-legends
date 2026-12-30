/**
 * Team colors: pick them in the editor, see them in the team list, and keep them after a reload.
 */
import { expect, type Locator, test } from "@playwright/test";

import {
  editTeam,
  openNewTeam,
  openWholeNewTeam,
  pressSave,
  resetAppState,
  saveTeam,
} from "../utils/helpers";

/** The drawing itself. The numbers of its clip paths count up with every drawing. */
const drawingIn = async (logo: Locator) =>
  (await logo.getAttribute("src"))?.replace(/mascot-clip-\d+/g, "mascot-clip");

test.describe("Team colors", () => {
  test("a saved team's new name and primary color reach the header, tile and editor", async ({
    page,
  }) => {
    await resetAppState(page);
    await openWholeNewTeam(page, "QA Comets");
    await page.getByTestId("custom-team-city-input").fill("Testville");
    const title = page.getByTestId("team-editor-title");
    const look = page.getByTestId("team-step-look");
    const main = page.getByTestId("ct-color-main");
    const blue = main.getByRole("radio", { name: "Blue", exact: true });
    const red = main.getByRole("radio", { name: "Red", exact: true });
    await look.click();
    await blue.check();
    await saveTeam(page);

    const teams = page.getByTestId("custom-team-list-item");
    const comets = teams.filter({ hasText: "Testville QA Comets" });
    const blueLogo = await drawingIn(comets.getByTestId("team-logo").locator("img"));
    expect(blueLogo).toContain("svg");
    await editTeam(page, "QA Comets");
    await expect(title).toHaveText("Testville QA Comets");
    await page.getByTestId("team-step-name").click();
    await page.getByTestId("custom-team-name-input").fill("QA Meteors");
    await expect(title).toHaveText("Testville QA Meteors");
    await look.click();
    await expect(blue).toBeChecked();
    await red.check();
    await expect(red).toBeChecked();
    await page.getByTestId("look-tab-mascot").click();
    const preview = page.getByTestId("team-logo-section").getByTestId("team-logo");
    const redLogo = await drawingIn(preview.locator("img"));
    expect(redLogo).toContain("svg");
    expect(redLogo).not.toBe(blueLogo);
    await saveTeam(page);
    await page.reload();

    const meteors = teams.filter({ hasText: "Testville QA Meteors" });
    const savedLogo = meteors.getByTestId("team-logo").locator("img");
    await expect.poll(() => drawingIn(savedLogo)).toBe(redLogo);
    await expect(comets).toHaveCount(0);
    await editTeam(page, "QA Meteors");
    await expect(title).toHaveText("Testville QA Meteors");
    await look.click();
    await expect(red).toBeChecked();
  });

  test("picked colors, mascot, jersey and plain caps are saved and survive a reload", async ({
    page,
  }) => {
    await resetAppState(page);
    await page.getByTestId("home-manage-teams-button").click();
    await page.getByTestId("manage-teams-create-button").click();
    await page.getByTestId("custom-team-regenerate-defaults-button").click();
    await page.getByTestId("custom-team-name-input").fill("Color Testers");
    await page.getByTestId("team-step-look").click();

    await page.getByTestId("ct-color-main").getByRole("radio", { name: "Purple" }).check();
    await page.getByTestId("ct-color-accent").getByRole("radio", { name: "Yellow" }).check();
    await page.getByTestId("look-tab-mascot").click();
    await page.getByTestId("mascot-picker-toggle").click();
    await page
      .getByTestId("mascot-picker")
      .getByRole("radio", { name: "Fox", exact: true })
      .check();
    const preview = page.getByTestId("team-logo-section").getByTestId("team-logo").first();
    const purpleFox = await drawingIn(preview.locator("img"));
    expect(purpleFox).toContain("svg");
    await page.getByLabel("Wear the logo on caps and sleeves in 3D").uncheck();
    await page.getByTestId("look-tab-jersey").click();
    const front = page.getByTestId("ct-jersey-front");
    const stripes = page.getByTestId("ct-jersey-stripes");
    await expect(front.getByRole("radio", { name: "Short name" })).toBeChecked();
    await front.getByRole("radio", { name: "Big mascot" }).check();
    await stripes.getByRole("radio", { name: "Pinstripes" }).check();
    await pressSave(page);

    const row = page.getByTestId("custom-team-list-item").filter({ hasText: "Color Testers" });
    const logo = row.getByTestId("team-logo").locator("img");
    await expect.poll(() => drawingIn(logo), { timeout: 15_000 }).toBe(purpleFox);

    await page.reload();
    await expect.poll(() => drawingIn(logo), { timeout: 15_000 }).toBe(purpleFox);
    await row.getByTestId("custom-team-edit-button").click();
    const look = page.getByTestId("team-step-look");
    await look.click();
    await expect(look).toHaveAttribute("aria-current", "page", { timeout: 15_000 });
    await expect(page.getByRole("tabpanel", { name: "Colors" })).toBeVisible();
    const main = page.getByTestId("ct-color-main");
    await expect(main.getByRole("radio", { name: "Purple" })).toBeChecked();
    await page.getByTestId("look-tab-mascot").click();
    await page.getByTestId("mascot-picker-toggle").click();
    await expect(
      page.getByTestId("mascot-picker").getByRole("radio", { name: "Fox", exact: true }),
    ).toBeChecked();
    await expect(page.getByTestId("logo-on-uniforms")).not.toBeChecked();
    await page.getByTestId("look-tab-jersey").click();
    await expect(front.getByRole("radio", { name: "Big mascot" })).toBeChecked();
    await expect(stripes.getByRole("radio", { name: "Pinstripes" })).toBeChecked();

    // Every swatch stays inside the screen, on phones too.
    const { overflow } = await page
      .getByTestId("manage-teams-editor-shell")
      .evaluate((el) => ({ overflow: el.scrollWidth - el.clientWidth }));
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("explains an unreadable accent and keeps focus on the reset button", async ({ page }) => {
    await resetAppState(page);
    await openNewTeam(page);
    await page.getByTestId("team-step-look").click();

    const accent = page.getByTestId("ct-color-accent");
    await page.getByTestId("ct-color-main").getByRole("radio", { name: "Crimson" }).check();
    await accent.getByRole("radio", { name: "Crimson" }).check();
    await expect(accent.getByRole("status")).toContainText("hard to read");
    await accent.getByRole("radio", { name: "White" }).check();
    await expect(accent.getByRole("status")).toBeEmpty();

    const main = page.getByTestId("ct-color-main");
    await main.getByRole("radio", { name: "Yellow" }).check();
    await expect(main.getByRole("status")).toContainText("On the road it wears gray");

    const reset = page.getByTestId("custom-team-colors-reset");
    await reset.press("Enter");
    await expect(reset).toHaveAttribute("aria-disabled", "true");
    await expect(reset).toBeFocused();
  });

  test(
    "shows the uniform beside the swatches on a sideways phone",
    { tag: "@once-per-engine" },
    async ({ page }) => {
      await page.setViewportSize({ width: 852, height: 393 });
      await resetAppState(page);
      await openNewTeam(page);
      await page.getByTestId("team-step-look").click();
      await page.getByTestId("custom-team-colors-reset").scrollIntoViewIfNeeded();
      await expect(page.getByTestId("team-stage")).toBeInViewport({ ratio: 1 });
    },
  );
});
