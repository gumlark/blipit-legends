import { expect, test } from "@playwright/test";

import { resetAppState, startGameViaPlayBall, waitForLogLines } from "../utils/helpers";

/** Safari and Firefox don't tell a page how much memory the device has, and that isn't a no. */
test("every device works out the next pitch beside the page", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "deviceMemory", { get: () => undefined }),
  );
  await resetAppState(page);
  const worker = page.waitForEvent("worker", (started) => started.url().includes("playAhead"));
  await startGameViaPlayBall(page, { seed: "smoke-final4", pacing: "fast" });
  await worker;
  await waitForLogLines(page, 3);
});
