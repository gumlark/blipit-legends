import { expect, test } from "@playwright/test";

import { canReach } from "../utils/helpers";

test.describe("Reachability helper", { tag: "@once-per-engine" }, () => {
  test("scrolls the document when its root has visible overflow", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 600 });
    await page.setContent(`
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>html, body { margin: 0; overflow-y: visible; } .space { height: 1400px; }</style>
      <div class="space"></div><button>Reach me</button>
    `);

    const button = page.getByRole("button", { name: "Reach me" });
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY)).toBe(
      "visible",
    );
    expect(await canReach(button)).toBe(true);
    await expect(button).toBeInViewport();
    expect(await page.evaluate(() => document.scrollingElement!.scrollTop)).toBeGreaterThan(0);
  });

  test("does not call clipped or covered controls reachable", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 600 });
    await page.setContent(`
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>
        .clip { position: relative; width: 200px; height: 40px; overflow: hidden; }
        .clipped { position: absolute; top: 80px; }
        .covered { position: relative; width: 200px; height: 50px; }
        .cover { position: absolute; inset: 0; background: black; }
      </style>
      <div class="clip"><button class="clipped">Clipped</button></div>
      <div class="covered"><button>Covered</button><div class="cover"></div></div>
    `);

    expect(await canReach(page.getByRole("button", { name: "Clipped" }))).toBe(false);
    expect(await canReach(page.getByRole("button", { name: "Covered" }))).toBe(false);
  });
});
