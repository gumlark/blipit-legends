import { expect, test } from "@playwright/test";

import { resetAppState, startGameViaPlayBall, waitForLogLines } from "../utils/helpers";

test.describe("Offline — service worker navigation fallback", { tag: "@desktop-only" }, () => {
  test.afterEach(async ({ context }) => {
    await context.setOffline(false);
  });

  test("navigates offline to a client-side route and renders app shell", async ({
    page,
    context,
  }) => {
    test.setTimeout(60_000);

    // Step 1: Load the app while online so the SW installs, activates, and precaches all assets
    await resetAppState(page);

    // Step 2: Wait for the SW to be active (ready resolves once SW is activated).
    // Use .then(() => true) so Playwright receives a JSON-serializable boolean
    // instead of a non-serializable ServiceWorkerRegistration object.
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));

    // Step 3: Reload so the SW claims the page and navigator.serviceWorker.controller
    // is set; then wait until controller is non-null before proceeding.
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

    // Step 4: Switch to offline mode
    await context.setOffline(true);

    // Both home illustrations must be available even if the phone turns while offline.
    await page.reload({ waitUntil: "domcontentloaded" });
    const art = page.getByTestId("home-art");
    const sources = new Set<string>();
    for (const [width, height, expected] of [
      [1360, 900, 1],
      [390, 844, 2],
    ]) {
      await page.setViewportSize({ width, height });
      await expect(art).toBeVisible();
      await expect
        .poll(async () => {
          const source = await art.evaluate(async (image: HTMLImageElement) => {
            if (!image.complete || !image.naturalWidth) return null;
            const stored = await caches.match(image.currentSrc, { ignoreSearch: true });
            return stored?.ok ? image.currentSrc : null;
          });
          if (source) sources.add(source);
          return sources.size;
        })
        .toBe(expected);
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    // Recovery has a separate HTML entry. Both directions must work on a fresh install.
    await page.getByRole("button", { name: "Settings", exact: true }).first().click();
    await page.getByRole("link", { name: "Back up or restore progress" }).press("Enter");
    await page.getByRole("button", { name: "Prepare backup" }).click();
    await expect(page.getByText("Download backup", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Back to home" }).click();
    await expect(page.getByTestId("home-screen")).toBeVisible();

    // Step 5: Navigate directly to a client-side route while offline
    await page.goto("/exhibition/new", { waitUntil: "domcontentloaded" });

    // Step 6: Assert the app shell rendered (not a network error page)
    await expect(page.getByTestId("exhibition-setup-page")).toBeVisible({ timeout: 15_000 });

    // Step 7: Verify that the separately cached engine starts a game offline.
    await startGameViaPlayBall(page, { seed: "offline", pacing: "fast" });
    await waitForLogLines(page, 3);

    // Step 8: The help is a separate static site, saved by the same service worker,
    // including its search index.
    await page.goto("/help/saves/?ref=shared");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Saves");
    await page.getByRole("button", { name: "Search" }).click();
    await page.getByRole("textbox", { name: "Search" }).fill("shortstop");
    await expect(page.getByRole("dialog").getByRole("link").first()).toBeVisible();
  });

  test(
    "Update now requests a single reload when the worker takes over",
    { tag: "@chromium-only" },
    async ({ page, context }) => {
      await resetAppState(page);
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      // Open under an existing controller, as an installed app does on a return visit.
      await page.reload();
      await expect(page.getByTestId("home-screen")).toBeVisible();
      const other = await context.newPage();
      await other.goto("/");
      await expect(other.getByTestId("home-screen")).toBeVisible();
      // Model a lazy module from the live page's build that the next manifest omits.
      const oldChunk = "/assets/SavesPage-oldBuild.js";
      await other.evaluate(async (url) => {
        const name = (await caches.keys()).find((key) => key.includes("precache"));
        if (!name) throw new Error("Missing installed app");
        const installed = await caches.open(name);
        await installed.put(
          url,
          new Response("export default 'old saves'", {
            headers: { "Content-Type": "text/javascript" },
          }),
        );
      }, oldChunk);
      const opened = await other.evaluate(() => performance.timeOrigin);
      await page.evaluate(async () => void (await navigator.serviceWorker.register("/sw.js?next")));
      await other.getByRole("button", { name: "Later", exact: true }).click();
      // A second reload can cancel the first before it commits. Count the browser's
      // navigation requests, not just load events.
      const session = await context.newCDPSession(page);
      await session.send("Page.enable");
      const { frameTree } = await session.send("Page.getFrameTree");
      const reloads: string[] = [];
      session.on("Page.frameRequestedNavigation", ({ frameId, reason, url }) => {
        if (frameId === frameTree.frame.id) reloads.push(`${reason} ${url}`);
      });
      let commits = 0;
      session.on("Page.frameNavigated", ({ frame }) => {
        if (!frame.parentId) commits++;
      });
      const reloaded = page.waitForEvent("load", { timeout: 30_000 });
      await page.getByRole("button", { name: "Update now" }).click();
      await reloaded;
      await expect(page.getByTestId("home-screen")).toBeVisible();
      // Watch through the four-second recovery window, including the new page's startup.
      await page.waitForFunction(
        (start) => performance.now() - start > 4500,
        await page.evaluate(() => performance.now()),
      );
      expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(
        new URL("/sw.js?next", page.url()).href,
      );
      expect(reloads).toEqual([`reload ${page.url()}`]);
      expect(commits).toBe(1);
      expect(await other.evaluate(() => performance.timeOrigin)).toBe(opened);
      await context.setOffline(true);
      expect(await other.evaluate(async (url) => (await import(url)).default, oldChunk)).toBe(
        "old saves",
      );
      expect(await other.evaluate(() => performance.timeOrigin)).toBe(opened);
      await other.close();
      await session.detach();
    },
  );

  test("Update now gets the new version when the old one doesn't let go", async ({ page }) => {
    // The old version goes on as if it had a download that hangs.
    await page.addInitScript(() => {
      const { postMessage } = ServiceWorker.prototype;
      ServiceWorker.prototype.postMessage = function (message: { type?: string }) {
        if (message.type !== "SKIP_WAITING") postMessage.call(this, message);
      };
    });
    await resetAppState(page);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    const addresses = () =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return [registration?.active, registration?.waiting].map((worker) =>
          worker ? new URL(worker.scriptURL).search : null,
        );
      });
    // Another address counts as another version, without a second build.
    await page.evaluate(async () => void (await navigator.serviceWorker.register("/sw.js?next")));
    await expect.poll(addresses, { timeout: 30_000 }).toEqual(["", "?next"]);

    const reloaded = page.waitForEvent("load", { timeout: 20_000 });
    await page.getByRole("button", { name: "Update now" }).click();
    await expect(page.getByTestId("update-banner")).toContainText("Updating…");
    await reloaded;
    await expect.poll(addresses, { timeout: 30_000 }).toEqual(["", null]);
    await expect(page.getByTestId("update-banner")).toBeHidden();
  });
});
