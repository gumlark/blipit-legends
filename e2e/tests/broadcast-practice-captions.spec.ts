import { expect, type Page, test } from "@playwright/test";

import { enter3D, SOFTWARE_3D } from "../utils/helpers";

/** What Walt says in batting practice, for people who play without sound or can't hear it. */
test.use({ launchOptions: SOFTWARE_3D });
test.describe.configure({ timeout: 180_000 });

/** Everything else that is to be read or pressed, and lies under the words or outside the picture. */
const covered = (page: Page) =>
  page.evaluate(() => {
    const stage = document.querySelector('[data-testid="batting-stage"]')!;
    const caption = stage.querySelector('[data-testid="practice-caption"]');
    if (!caption) return null;
    const mine = caption.getBoundingClientRect();
    const around = stage.getBoundingClientRect();
    const others = stage.querySelectorAll("button, p, small, [data-testid$=meter]");
    const wrong = [...others].filter((other) => {
      if (other === caption || !other.textContent) return false;
      const { left, right, top, bottom, width, height } = other.getBoundingClientRect();
      // Screen readers have a button for swinging that nobody sees.
      if (width <= 30 && other.matches('[data-testid="swing-button"]')) return false;
      const wide = Math.min(mine.right, right) - Math.max(mine.left, left);
      const high = Math.min(mine.bottom, bottom) - Math.max(mine.top, top);
      return width > 1 && height > 1 && wide > 1 && high > 1;
    });
    const isOutside = mine.top < around.top || mine.bottom > around.bottom || mine.left < 0;
    return [...wrong.map(({ textContent }) => textContent), ...(isOutside ? ["outside"] : [])];
  });

for (const [screen, width, height, button] of [
  ["a phone", 390, 844, "off"],
  ["a small phone with the Swing button", 320, 568, "right"],
  ["a phone on its side", 740, 360, "left"],
  ["a laptop", 1280, 800, "off"],
] as const) {
  test(`Walt can be read without sound and covers nothing on ${screen}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await enter3D(page, { soundOff: true, captionSize: "larger" });
    await page.addInitScript(
      (side) => localStorage.setItem("practiceButton", JSON.stringify(side)),
      button,
    );
    await page.goto("/practice/batting");
    await page.getByTestId("start-practice").click();
    const caption = page.getByTestId("practice-caption");
    await expect(caption).toContainText(/^Walt\w/, { timeout: 60_000 });
    // He says hello while the picture loads, and what covers it mustn't cover him.
    const isOnTop = await caption.evaluate((words) => {
      const after = [...words.parentElement!.children].slice(
        [...words.parentElement!.children].indexOf(words) + 1,
      );
      return after.every((other) => other.getBoundingClientRect().height < 100);
    });
    expect(isOnTop).toBe(true);
    await expect(page.getByTestId("batting-stage")).toHaveAttribute("data-ready", "true", {
      timeout: 120_000,
    });
    // Three misses in a row always get a remark.
    const said = new Set<string>();
    const wrong = new Set<string>();
    await expect
      .poll(
        async () => {
          await page.keyboard.press("Space");
          const words = await covered(page);
          if (words === null) return said.size;
          for (const word of words) wrong.add(word);
          const text = await caption.textContent({ timeout: 1000 }).catch(() => null);
          if (text) said.add(text);
          return said.size;
        },
        { timeout: 120_000, intervals: [100] },
      )
      .toBeGreaterThan(1);
    expect([...wrong]).toEqual([]);
  });
}
