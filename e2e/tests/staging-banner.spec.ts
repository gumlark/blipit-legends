import { expect, type Locator } from "@playwright/test";
import { statSync } from "node:fs";
import { resolve, sep } from "node:path";

import { pageTest as test } from "../utils/helpers.pages";
import { introSeenAt } from "../utils/studioIntro";

const staging = "https://staging.blipit.net";
const legends = "https://staging.legends.blipit.net";
const next = "https://next.blipit.net";
const other = ["https://blipit.net", "https://legends.blipit.net", "https://preview.vercel.app"];
const origins = [staging, legends, next, ...other];
const root = resolve("dist");

test.use({
  storageState: { cookies: [], origins: origins.flatMap((url) => introSeenAt(url).origins) },
});

// Serve the game and recovery page from the same build. An expired session makes the notice wrap.
test.beforeEach(async ({ context }) => {
  await context.route("**/*", (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (!origins.includes(origin)) return route.abort();
    if (pathname === "/version.json") return route.fulfill({ status: 403 });
    const file = resolve(root, "." + pathname.replace(/\/$/, "/index.html"));
    if (!file.startsWith(root + sep) || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
      return route.abort();
    }
    return route.fulfill({ path: file });
  });
});

for (const [host, width, height] of [
  [staging, 1280, 800],
  [staging, 640, 400], // The same desktop at 200% zoom.
  [legends, 320, 568],
  [next, 320, 568],
] as const) {
  test(`${host} leaves room for the header and recovery at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const notice = page.getByRole("complementary", { name: "Environment" });
    const above = async (content: Locator) => {
      await expect(content).toBeVisible();
      await expect(notice).toContainText(
        host === next
          ? "Next · Work in progress. Test saves stay on this site."
          : "Staging · Test saves stay on this site",
      );
      await expect(notice.getByRole("link")).toBeVisible();
      await expect(notice).toBeInViewport({ ratio: 1 });
      expect(await notice.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      const bottom = await notice.evaluate((el) => el.getBoundingClientRect().bottom);
      const top = await content.evaluate((el) => el.getBoundingClientRect().top);
      expect(top).toBeGreaterThanOrEqual(bottom);
    };

    await page.goto(host + "/");
    await expect(page.getByTestId("home-manage-teams-button")).toBeVisible();
    const header = page.getByRole("banner");
    await above(header);
    await expect(page.locator("body")).not.toHaveCSS("overflow-y", /hidden|clip/);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect
      .poll(() => header.evaluate((el) => Math.abs(el.getBoundingClientRect().top)))
      .toBeLessThanOrEqual(1);

    await page.goto(host + "/recover/");
    await above(page.getByRole("main"));
  });
}

test(
  "production and previews omit the staging notice",
  { tag: "@desktop-only" },
  async ({ page }) => {
    for (const host of other) {
      await page.goto(host + "/");
      await expect(page.getByTestId("home-manage-teams-button")).toBeVisible();
      await expect(page.locator(".staging-label")).toHaveCount(0);
      await page.goto(host + "/recover/");
      await expect(page.getByRole("heading", { name: "Move your progress" })).toBeVisible();
      await expect(page.locator(".staging-label")).toHaveCount(0);
    }
  },
);
