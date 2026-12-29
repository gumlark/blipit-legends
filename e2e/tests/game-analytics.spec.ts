import { expect, test } from "@playwright/test";

import { resetAppState, startGameViaPlayBall } from "../utils/helpers";

type Sent = [name: string, params: Record<string, unknown>, page: string];

for (const path of ["/", "/help/saves/"]) {
  test(`protects sensitive referrers before loading analytics on ${path}`, async ({ page }) => {
    const request = page.waitForRequest((req) => new URL(req.url()).pathname === "/visits.js");
    await page.goto(path + "?private=must-stay-local");
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "strict-origin");
    const referer = (await request).headers().referer;
    expect([undefined, new URL(page.url()).origin + "/"]).toContain(referer);
  });
}

test("a new game is reported once, without names", { tag: "@desktop-only" }, async ({ page }) => {
  // The live site tells PostHog; here a stand-in writes down what it would be sent.
  await page.addInitScript(() => {
    const sent: Sent[] = [];
    Object.assign(window, { sent, blipitReport: (...event: Sent) => void sent.push(event) });
  });
  const started = () =>
    page.evaluate(() =>
      (window as unknown as { sent: Sent[] }).sent.filter(([name]) => name.startsWith("game_")),
    );
  await resetAppState(page);
  await startGameViaPlayBall(page);
  await expect
    .poll(started)
    .toEqual([["game_started", { manager: "off", view: "classic", engine: "new" }, "/game"]]);
  await page.waitForTimeout(3000);
  expect(await started()).toHaveLength(1);
  const [played] = await page.evaluate(() => {
    window.dispatchEvent(new Event("pagehide"));
    const { sent } = window as unknown as { sent: Sent[] };
    return new Promise<Sent[]>((done) =>
      setTimeout(() => done(sent.filter(([name]) => name === "session_end")), 2500),
    );
  });
  expect(played).toEqual(["session_end", { seconds: expect.any(Number), final: true }, "/game"]);
  expect(played[1].seconds).toBeGreaterThan(1);
});

test("the recording question is asked once and leaves the menu usable", async ({ page }) => {
  await page.addInitScript(() => {
    const answer = localStorage.getItem("standInAnswer") ?? undefined;
    const setAnswer = (given: string) => {
      reporter.answer = given;
      localStorage.setItem("standInAnswer", given);
    };
    const reporter = Object.assign(() => {}, { answer, setAnswer });
    Object.assign(window, { blipitReport: reporter });
  });
  await page.goto("/");
  const question = page.getByRole("region", { name: /May we record/ });
  await expect(question).toBeInViewport();
  await page.getByTestId("home-help-button").click({ trial: true });
  await question.getByRole("button", { name: "No thanks" }).click();
  await expect(question).toBeHidden();
  await page.reload();
  await expect(page.getByRole("button", { name: "Privacy", exact: true })).toBeVisible();
  await expect(question).toBeHidden();
});

test("the question leaves the whole menu within reach on small screens", async ({ page }) => {
  await page.addInitScript(() => Object.assign(window, { blipitReport: () => {} }));
  const question = page.getByRole("region", { name: /May we record/ });
  const choices = question.getByRole("button", { name: /thanks|recording|count/ });
  for (const [width, height] of [
    [360, 640],
    [640, 360],
    [320, 568],
    [568, 320],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(question).toBeInViewport();
    await page.getByTestId("home-report-link").click({ trial: true });
    if (Math.min(width, height) !== 320) continue;

    for (const size of ["100%", "200%"]) {
      await test.step(`${width}×${height} at ${size} text`, async () => {
        await page.evaluate(async (fontSize) => {
          document.documentElement.style.fontSize = fontSize;
          await document.fonts.ready;
        }, size);
        // Centered overflow can put the heading above the first scrollable pixel.
        await question.evaluate((banner) => {
          banner.scrollTop = 0;
        });
        await expect(question.getByRole("heading")).toBeInViewport({ ratio: 0.99 });
        expect(
          await question.evaluate((banner) => banner.scrollWidth - banner.clientWidth),
        ).toBeLessThanOrEqual(1);

        await expect(choices).toHaveCount(3);
        await question.getByRole("button", { name: "Privacy" }).focus();
        for (const choice of await choices.all()) {
          await page.keyboard.press("Tab");
          await expect(choice).toBeFocused();
          await expect(choice).toBeInViewport();
          await choice.click({ trial: true });
          await expect(choice).toBeInViewport({ ratio: 0.99 });
          expect(
            await choice.evaluate((button) =>
              Math.max(
                button.scrollWidth - button.clientWidth,
                button.scrollHeight - button.clientHeight,
              ),
            ),
          ).toBeLessThanOrEqual(1);
        }
      });
    }
  }
});

test("the Privacy window keeps every choice in view on small screens", async ({ page }) => {
  await page.addInitScript(() => {
    const answered = Object.assign(() => {}, { answer: "no", setAnswer: () => {} });
    Object.assign(window, { blipitReport: Object.assign(answered, { readAnswer: () => {} }) });
  });
  await page.goto("/#privacy");
  const privacy = page.getByRole("dialog", { name: "Can we record your visit?" });
  for (const [width, height, size] of [
    [320, 568, "100%"],
    [360, 640, "100%"],
    [640, 360, "100%"],
    [390, 844, "200%"],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate((fontSize) => {
      document.documentElement.style.fontSize = fontSize;
    }, size);
    await expect(privacy.getByText(/but don’t record you/)).toBeInViewport({ ratio: 0.99 });
    for (const choice of [
      privacy.getByRole("link", { name: "Full privacy policy" }),
      privacy.getByRole("button", { name: "Don’t count me" }),
      privacy.getByRole("button", { name: "No thanks" }),
      privacy.getByRole("button", { name: "OK" }),
    ]) {
      await expect(choice).toBeInViewport({ ratio: 0.99 });
      await choice.click({ trial: true });
    }
  }
});
