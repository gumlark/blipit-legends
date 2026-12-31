import { expect, type Page } from "@playwright/test";

import { importTeamsFixture, preferClassic, pressPlayBall, resetAppState } from "../utils/helpers";
import { pageTest as test } from "../utils/helpers.pages";

// Not tagged @league: those run in Chrome only, and it was Safari that shrank this window.
test("the season setup shows its choices, and doesn't shrink to a strip", async ({ page }) => {
  await resetAppState(page);
  await page.goto("/leagues/new?mode=allAutogen");
  await page.getByRole("radio", { name: "16 teams" }).check();
  for (let i = 0; i < 2; i++) await page.getByTestId("wizard-next-button").click();

  await expect(page.getByTestId("league-setup-wizard").locator("button[aria-pressed]")).toHaveCount(
    16,
  );
  await expect(page.getByTestId("global-header")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const wizard = await page.getByTestId("league-setup-wizard").boundingBox();
  const screen = page.viewportSize();
  expect(wizard?.height).toBeGreaterThan(Math.min(screen?.height ?? 0, 820) * 0.7);
});

const openSetup = async (page: Page) => {
  await resetAppState(page);
  await preferClassic(page);
  await importTeamsFixture(page, "fixture-teams.json", { minTeams: 2 });
  await page.getByTestId("home-new-game-button").click();
  await expect(page.getByTestId("new-game-custom-away-team-select")).not.toHaveValue("");
};

/** Opens the game's own settings with the keyboard. A phone shows the speed only there. */
const expectSpeed = async (page: Page, speed: string) => {
  const gear = page.getByRole("button", { name: "Broadcast settings" });
  await gear.press("Enter", { timeout: 30_000 });
  await expect(
    page.getByTestId("broadcast-settings").getByRole("combobox", { name: "Speed" }),
  ).toHaveValue(speed);
};

for (const { role, half, speed } of [
  { role: "Watch only", half: null, speed: "Instant" },
  { role: /^Away \(/, half: "Top", speed: "Fast" },
  { role: /^Home \(/, half: "Bottom", speed: "Instant" },
] as const)
  test(
    `${half ? `managing in the ${half}` : "watching"} at ${speed}: the game keeps the speed and asks only the chosen side`,
    { tag: half === "Bottom" ? "@desktop-only" : [] },
    async ({ page }) => {
      test.setTimeout(150_000);
      await openSetup(page);
      await page.getByTestId("seed-input").fill("roleandspeed");
      await page.getByRole("radio", { name: role }).check();
      await page.getByRole("radio", { name: speed }).check();
      await pressPlayBall(page);
      const panel = page.getByTestId("manager-decision-panel");
      const situation = page
        .getByRole("region", { name: "Scoreboard" })
        .getByText(/^(Top|Bottom) of the/);
      if (!half) {
        // The same game asks the home side four questions before this point.
        const asked = page.waitForFunction(() =>
          document.querySelector('[data-testid="manager-decision-panel"]'),
        );
        const late = situation.filter({ hasText: /of the [3-9]/ }).waitFor({ timeout: 60_000 });
        const first = await Promise.race([asked.then(() => "asked"), late.then(() => "third")]);
        expect(first).toBe("third");
      }
      // The first questions of this game are all for the side at bat.
      for (
        let question = 0;
        question < { Top: 1, Bottom: 3, none: 0 }[half ?? "none"];
        question++
      ) {
        await expect(panel).toBeVisible({ timeout: 75_000 });
        await expect(situation).toHaveText(new RegExp(`^${half} of the`));
        await panel.getByRole("button", { name: "Skip" }).click();
        // A question goes away by itself after 10 seconds, so a longer wait would prove nothing.
        await expect(panel).toBeHidden({ timeout: 5_000 });
      }
      await expectSpeed(page, speed.toLowerCase());
    },
  );

test("the setup keeps the speed and the dismissed tip, and the keyboard reaches both settings", async ({
  page,
}) => {
  await openSetup(page);
  await expect(page.getByRole("radio", { name: "Realistic" })).toBeChecked();
  await page.getByRole("radio", { name: "Realistic" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Brisk" })).toBeChecked();
  await expect(page.getByTestId("speed-hint")).toContainText("Every play in full");
  await page.getByRole("radio", { name: /^Home \(/ }).check();
  await expect(page.getByTestId("role-hint")).toContainText("asks you to decide for");
  await page.getByRole("button", { name: "Dismiss tip" }).press("Enter");
  await expect(page.getByTestId("play-ball-button")).toBeFocused();

  await page.reload();
  await expect(page.getByRole("radio", { name: "Brisk" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Watch only" })).toBeChecked();
  await expect(page.getByTestId("count-tip")).toHaveCount(0);
  // The teams load after the page. Play Ball before that only says that two teams are needed.
  await expect(page.getByTestId("new-game-custom-home-team-select")).not.toHaveValue("");

  const more = page.getByTestId("header-more");
  const settings = page.getByTestId("header-settings");
  await expect(more.or(settings)).toBeVisible();
  if (await more.isVisible()) await more.press("Enter");
  await settings.press("Enter");
  await expect(page.getByRole("link", { name: "Back up or restore progress" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByTestId("play-ball-button").press("Enter");
  await expectSpeed(page, "brisk");
});
