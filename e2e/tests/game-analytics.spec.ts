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

test("leaving is reported from pages without a game, once per time", async ({ page }) => {
  // Kept in the browser's storage, because the page that sends it is gone right after.
  await page.addInitScript(() => {
    const reporter = (...event: Sent) => {
      const sent = JSON.parse(localStorage.getItem("standInSent") ?? "[]") as Sent[];
      localStorage.setItem("standInSent", JSON.stringify([...sent, event]));
    };
    Object.assign(window, { blipitReport: Object.assign(reporter, { attach: () => {} }) });
  });
  const left = () =>
    page.evaluate(() =>
      (JSON.parse(localStorage.getItem("standInSent") ?? "[]") as Sent[]).filter(
        ([name]) => name === "page_left",
      ),
    );
  const nothing = { doing: "none", picture: "none", closing: true, seconds: expect.any(Number) };

  await page.goto("/");
  await expect(page.getByTestId("home-help-button")).toBeVisible();
  await page.goto("/help/saves/");
  await expect.poll(left).toEqual([["page_left", nothing, "/"]]);
  await page.goto("/");
  await expect.poll(left).toEqual([
    ["page_left", nothing, "/"],
    ["page_left", nothing, "/help/saves/"],
  ]);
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
  const question = page.getByRole("region", { name: /Can we record/ });
  await expect(question).toBeInViewport();
  await page.getByTestId("home-help-button").click({ trial: true });
  await question.getByRole("button", { name: "No thanks" }).click();
  await expect(question).toBeHidden();
  await page.reload();
  await expect(page.getByTestId("home-help-button")).toBeVisible();
  await expect(question).toBeHidden();
});

test("the page stays where it is after an answer", async ({ page }) => {
  await page.addInitScript(() => {
    const setAnswer = (given: string) => (reporter.answer = given);
    const reporter = Object.assign(() => {}, { answer: undefined as unknown, setAnswer });
    Object.assign(window, { blipitReport: reporter });
  });
  // Low enough that the page has something to scroll, on a computer too.
  const { width } = page.viewportSize()!;
  await page.setViewportSize({ width, height: 420 });
  for (const name of ["OK", "No thanks", "Close"]) {
    // The stand-in forgets the answer, so a new page asks again.
    await page.goto("/");
    const question = page.getByRole("region", { name: /Can we record/ });
    await expect(question).toBeInViewport();
    const place = () =>
      page.getByTestId("home-screen").evaluate((home) => ({
        top: home.getBoundingClientRect().top,
        inside: home.scrollTop,
        scrolls: Math.max(
          home.scrollHeight - home.clientHeight,
          document.documentElement.scrollHeight - innerHeight,
        ),
      }));
    const before = await place();
    await question.getByRole("button", { name, exact: true }).click();
    await expect(question).toBeHidden();
    // Two frames, in which a focused element would have been scrolled to.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    const after = await place();
    expect(after.scrolls).toBeGreaterThan(50);
    expect([after.top, after.inside], name).toEqual([before.top, before.inside]);
  }
});

test(
  "the question leaves the whole menu within reach on small screens",
  { tag: "@once-per-engine" },
  async ({ page }) => {
    await page.addInitScript(() => Object.assign(window, { blipitReport: () => {} }));
    const question = page.getByRole("region", { name: /Can we record/ });
    const choices = question.getByRole("button", {
      name: /^(What we count anyway|Don’t count me|No thanks|OK)$/,
    });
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

          await expect(choices).toHaveCount(4);
          await question.getByRole("link").focus();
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
          const more = question.getByRole("button", { name: "What we count anyway" });
          await more.click();
          await expect(question.getByText("with PostHog")).toBeInViewport();
          await more.click();
        });
      }
    }
  },
);
