import { expect, type Page, test } from "@playwright/test";

import { enter3D, SOFTWARE_3D, startGameIn3D } from "../utils/helpers";

/** A phone does not go to sleep in the middle of a game that somebody is looking at. */
test.use({ launchOptions: SOFTWARE_3D });
test.describe.configure({ timeout: 240_000 });

/** Counts the locks the page holds. An iPhone refuses them until a tap that comes at the right time. */
const watchLocks = (page: Page, refuses = false) =>
  page.addInitScript((isRefusing) => {
    let grants = !isRefusing;
    let held = 0;
    Object.assign(window, { heldLocks: () => held, grantLocks: () => (grants = true) });
    Object.defineProperty(navigator, "wakeLock", {
      value: {
        request: async () => {
          if (!grants) throw new DOMException("Permission was denied", "NotAllowedError");
          held++;
          const lock = Object.assign(new EventTarget(), {
            released: false,
            release: async () => {
              if (lock.released) return;
              lock.released = true;
              held--;
              lock.dispatchEvent(new Event("release"));
            },
          });
          return lock;
        },
      },
    });
  }, refuses);
const expectHeld = (page: Page, count: number) =>
  expect
    .poll(() => page.evaluate(() => (window as unknown as { heldLocks(): number }).heldLocks()))
    .toBe(count);

test(
  "the screen stays on for a picture, and may go dark on pause and on radio without one",
  { tag: "@desktop-only" },
  async ({ page }) => {
    await watchLocks(page);
    await enter3D(page);
    await startGameIn3D(page);
    await expectHeld(page, 1);
    await page.getByRole("button", { name: "Pause", exact: true }).press("Enter");
    await expectHeld(page, 0);
    await page.getByRole("button", { name: "Resume", exact: true }).press("Enter");
    await expectHeld(page, 1);
    await page.getByRole("radio", { name: "Radio" }).check({ force: true });
    await expect(page.getByTestId("field-view")).toBeVisible();
    await expectHeld(page, 1);
    await page.getByRole("checkbox", { name: "Show field" }).uncheck({ force: true });
    await expect(page.getByTestId("radio-screen")).toBeVisible();
    await expectHeld(page, 0);
  },
);

test(
  "a phone that refuses at first is asked again at the next tap",
  { tag: "@desktop-only" },
  async ({ page }) => {
    await watchLocks(page, true);
    await enter3D(page);
    await startGameIn3D(page);
    await expectHeld(page, 0);
    await page.evaluate(() => (window as unknown as { grantLocks(): void }).grantLocks());
    await page.getByTestId("broadcast-scorebug").dispatchEvent("click");
    await expectHeld(page, 1);
  },
);
