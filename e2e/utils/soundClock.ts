import type { Page } from "@playwright/test";

const kept = new WeakSet<Page>();

/**
 * Lets the clock of the page's sound run on when the game pauses it, in Playwright's WebKit on Linux.
 *
 * There a paused `AudioContext` blocks the whole page inside `resume()`, for as long as the clock had
 * run before: 2 s after 2 s of sound, minutes after minutes. A click then waits until the test times
 * out. A page with one oscillator does it too. That build plays sound with GStreamer. Safari
 * doesn't, so this is no fault that a player could meet. The game still fades its sound out when it
 * pauses, and every setting works as before. Only the clock behind it goes on.
 */
export const keepSoundClockRunning = async (page: Page): Promise<void> => {
  const browser = page.context().browser()?.browserType().name();
  if (process.platform !== "linux" || browser !== "webkit" || kept.has(page)) return;
  kept.add(page);
  await page.addInitScript(() => {
    AudioContext.prototype.suspend = () => Promise.resolve();
  });
};
