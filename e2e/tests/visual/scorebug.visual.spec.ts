import { expect, test } from "@playwright/test";

import { disableAnimations, parkGeometry, pauseGame, skipIntroductions } from "../../utils/helpers";

test("Radio scorebug keeps the same park when showing the first runner", async ({ page }) => {
  // Use the stock clubs, including their real first baserunner. Pause on
  // occupancy rather than guessing how far playback got after a timeout.
  await page.addInitScript(() => {
    localStorage.setItem("gameView", JSON.stringify("classic"));
    localStorage.setItem("announcementVolume", "0");
    localStorage.setItem("broadcastSettings", JSON.stringify({ pacing: "fast", captions: false }));
  });
  await page.goto("/");
  await disableAnimations(page);
  await page.getByTestId("home-new-game-button").click();
  await page.getByTestId("seed-input").fill("37");
  await page.getByTestId("play-ball-button").click();
  await skipIntroductions(page);
  const bug = page.getByTestId("broadcast-scorebug");
  const toggle = bug.getByRole("button", { name: "Show runner names" });
  await expect(toggle).toBeEnabled({ timeout: 60_000 });
  await pauseGame(page);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect(bug.getByTestId("bug-base-1")).toHaveAttribute("data-occupied", "true");
  const field = page.getByTestId("field-view");
  const parked = await parkGeometry(field);
  const names = bug.getByTestId("bug-runners");
  await expect(names).toBeHidden();
  await expect(bug).toHaveScreenshot("scorebug-compact.png");

  if (test.info().project.use.hasTouch) await toggle.tap();
  else await toggle.press("Enter");
  await expect(names).toContainText("Santos");
  await expect(names).toBeInViewport({ ratio: 1 });
  expect(await parkGeometry(field)).toEqual(parked);
  // The names extend outside the scoreboard's own bounding box.
  const a = (await bug.boundingBox())!,
    b = (await names.boundingBox())!;
  const x = Math.floor(a.x),
    y = Math.floor(a.y);
  await expect(page).toHaveScreenshot("scorebug-expanded.png", {
    clip: {
      x,
      y,
      width: Math.ceil(Math.max(a.x + a.width, b.x + b.width)) - x,
      height: Math.ceil(Math.max(a.y + a.height, b.y + b.height)) - y,
    },
  });
  await toggle.press("Escape");
  await expect(names).toBeHidden();
  await expect(toggle).toBeFocused();
  expect(await parkGeometry(field)).toEqual(parked);
});
