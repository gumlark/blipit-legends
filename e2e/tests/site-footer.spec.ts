import { expect } from "@playwright/test";

import { resetAppState, startGameViaPlayBall } from "../utils/helpers";
import { formTest as test } from "../utils/helpers.pages";

const PAGES = [
  "/",
  "/exhibition/new",
  "/leagues",
  "/leagues/new",
  "/saves",
  "/teams",
  "/teams/new",
  "/stats",
  "/contact",
  "/credits",
  "/game",
];

test.beforeEach(async ({ page }) => resetAppState(page));

test("every page ends with the footer, at the bottom of the window when the page is short", async ({
  page,
}) => {
  test.slow();
  const { width, height } = page.viewportSize()!;
  // These keep their buttons at the bottom where there is no room for more, as on a phone or a
  // low window, and nothing comes after them. The next test looks at that.
  const withoutFooter = [
    ...(width < 1024 ? ["/teams/new"] : []),
    ...(height < 800 ? ["/leagues/new"] : []),
  ];
  for (const path of PAGES) {
    if (withoutFooter.includes(path)) continue;
    await page.goto(path);
    const footer = page.locator("footer");
    const report = footer.getByRole("link", { name: /^Report a bug or idea/ });
    await expect(footer, path).toHaveCount(1, { timeout: 15_000 });
    // What a page loads can still replace it.
    await expect(async () => {
      await report.scrollIntoViewIfNeeded({ timeout: 2_000 });
      await expect(report, path).toBeInViewport({ ratio: 0.9 });
    }).toPass();
    await expect
      .poll(
        () =>
          footer.evaluate((element) => {
            // The page may scroll as a whole or inside itself: go to the end of either.
            for (let at: Element | null = element; at; at = at.parentElement)
              at.scrollTop = at.scrollHeight;
            const end = element.getBoundingClientRect().bottom;
            // The steps of a team or a league can keep their buttons below all that scrolls.
            const next = [...document.querySelectorAll("main button, section button")]
              .filter((button) => /^Next/.test(button.textContent ?? ""))
              .map((button) => button.getBoundingClientRect().top)
              .find((top) => top >= end);
            return Math.round((next ?? window.innerHeight) - end);
          }),
        { message: path },
      )
      .toBeLessThanOrEqual(40);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      path,
    ).toBeLessThanOrEqual(0);
  }
});

test(
  "where the buttons stay at the bottom, no footer stands above them",
  { tag: "@once-per-engine" },
  async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 700 });
    for (const path of ["/leagues/new", "/teams/new"]) {
      await page.goto(path);
      await expect(page.getByRole("button", { name: /^Next/ }), path).toBeInViewport({
        timeout: 15_000,
      });
      await expect(page.locator("footer"), path).toHaveCount(0);
      expect(
        await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
        path,
      ).toBeLessThanOrEqual(0);
    }
  },
);

test(
  "in a game the footer comes after the stats, and its links leave the game open",
  { tag: "@every-screen" },
  async ({ page }) => {
    await startGameViaPlayBall(page, { seed: "footer1" });
    const footer = page.locator("footer");
    await expect(footer).toHaveCount(1);
    const [stats, controls, end] = await Promise.all(
      [page.getByTestId("game-details"), page.getByTestId("broadcast-transport"), footer].map(
        async (part) => (await part.boundingBox())!,
      ),
    );
    expect(end.y).toBeGreaterThanOrEqual(stats.y + stats.height - 1);
    expect(end.y).toBeGreaterThanOrEqual(controls.y + controls.height);
    for (const link of await footer.getByRole("link").all())
      await expect(link).toHaveAttribute("target", "_blank");
    await expect(footer.getByRole("link", { name: /^Report a bug or idea/ })).toHaveAccessibleName(
      /opens in a new tab/,
    );
  },
);
