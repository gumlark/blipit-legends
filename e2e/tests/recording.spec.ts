import { expect, type Page, test } from "@playwright/test";
import { gunzipSync } from "node:zlib";

const SERVER = "https://posthog.test";

/** Everything a recording holds, as text. PostHog packs it, and parts of it once more. */
const unpack = (body: Buffer): string => {
  const open = (_key: string, value: unknown): unknown =>
    typeof value === "string" && value.startsWith("\u001f\u008b")
      ? gunzipSync(Buffer.from(value, "latin1")).toString()
      : value;
  const text = body[0] === 0x1f ? gunzipSync(body).toString() : body.toString();
  // What is sent while the page closes comes as base64.
  const encoded = text.startsWith("data=") ? new URLSearchParams(text).get("data")! : text;
  const json = /^[[{]/.test(text) ? text : Buffer.from(encoded, "base64").toString();
  return JSON.stringify(JSON.parse(json, open));
};

type Captured = { event: string; properties: Record<string, unknown> };

/** Run the deployed scripts locally with a synthetic project. The one permitted
 * off-site destination is fulfilled here too, including configuration and replay. */
const intercept = async (page: Page, host: string) => {
  const events: Captured[] = [];
  const snapshots: string[] = [];
  const requests: string[] = [];
  const unexpected: string[] = [];
  await page.route("**/*", async (route) => {
    const request = route.request();
    const { origin, pathname } = new URL(request.url());
    if (origin === "http://localhost:5173") {
      if (pathname !== "/visits.js") return route.continue();
      const response = await route.fetch({ maxRedirects: 0 });
      const source = await response.text();
      const body = source
        .replace(/const PROJECT = ".*";/, 'const PROJECT = "phc_test";')
        .replace('const SERVER = "https://e.gumlark.com";', `const SERVER = "${SERVER}";`)
        .replace("const HOST = location.hostname;", `const HOST = "${host}";`);
      expect(body).toContain('const PROJECT = "phc_test";');
      expect(body).toContain(`const SERVER = "${SERVER}";`);
      return route.fulfill({ response, body });
    }
    if (origin !== SERVER) {
      if (request.method() === "POST" || /posthog|e\.gumlark/.test(origin)) unexpected.push(origin);
      return route.abort();
    }
    requests.push(pathname);
    const data = request.postDataBuffer();
    if (data && /\/e\/?$/.test(pathname)) {
      const payload = JSON.parse(unpack(data));
      events.push(...(Array.isArray(payload) ? payload : (payload.batch ?? [payload])));
    } else if (data && pathname === "/s/") snapshots.push(unpack(data));
    else if (data && request.method() === "POST") unexpected.push(pathname);
    return route.fulfill({
      headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" },
      json: { sessionRecording: { endpoint: "/s/" } },
    });
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { value: false });
    Object.defineProperty(navigator, "userAgentData", { value: undefined });
    Object.defineProperty(navigator, "userAgent", {
      value: navigator.userAgent.replace("Headless", ""),
    });
  });
  return {
    requests,
    unexpected,
    events,
    snapshots,
    matching: (name: string) => events.filter((item) => item.event === name),
  };
};

test.use({ serviceWorkers: "block" });

test.describe("PostHog delivery", { tag: "@desktop-only" }, () => {
  test("counts one view and exit per route, then stops both when counting is off", async ({
    page,
  }) => {
    const { requests, events, matching, unexpected, snapshots } = await intercept(
      page,
      "legends.blipit.net",
    );
    await page.goto("/?private=keep-local");
    await expect.poll(() => matching("$pageview").length).toBe(1);
    await page.getByRole("button", { name: "No thanks" }).click();
    await page.getByTestId("home-manage-teams-button").click();
    await expect.poll(() => matching("$pageview").length).toBe(2);
    await page.goBack();
    await expect.poll(() => matching("$pageview").length).toBe(3);
    await expect.poll(() => matching("$pageleave").length).toBe(2);
    expect(matching("$pageview").map((e) => e.properties.$pathname)).toEqual(["/", "/teams", "/"]);
    expect(matching("$pageleave").map((e) => e.properties.$pathname)).toEqual(["/", "/teams"]);
    const [view] = matching("$pageview");
    expect(view.properties).toMatchObject({
      $host: "legends.blipit.net",
      environment: "production",
      $lib_custom_api_host: SERVER,
    });
    expect(new Set(events.map((e) => e.properties.$session_id)).size).toBe(1);
    await page.getByRole("button", { name: "Privacy", exact: true }).click();
    await page.getByRole("button", { name: "Don’t count me" }).click();
    await page.getByRole("button", { name: "Close" }).click();
    const before = requests.length;
    await page.getByTestId("home-manage-teams-button").click();
    await expect(page.getByTestId("manage-teams-create-button")).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
    await page.reload();
    await expect(page.getByTestId("manage-teams-create-button")).toBeVisible();
    expect(requests).toHaveLength(before);
    expect(matching("$pageview")).toHaveLength(3);
    expect(matching("$pageleave")).toHaveLength(2);
    expect(snapshots).toEqual([]);
    expect(JSON.stringify(events)).not.toContain("keep-local");
    expect(unexpected).toEqual([]);
  });

  test("a stalled button reports only its approved name without replay", async ({ page }) => {
    const { matching, snapshots, unexpected } = await intercept(page, "legends.blipit.net");
    await page.goto("/?private=keep-local");
    await expect.poll(() => matching("$pageview").length).toBe(1);
    await page.getByRole("button", { name: "No thanks" }).click();
    const teams = page.getByTestId("home-manage-teams-button");
    await expect(teams).toBeVisible();
    // Keep the real nested content and simulate a missing route handler. The SDK
    // watches clicks during capture and must see no DOM change after this click.
    await teams.evaluate((button) => {
      button.setAttribute("title", "keep-local");
      button.addEventListener(
        "click",
        (event) => {
          event.preventDefault();
          event.stopPropagation();
        },
        { once: true },
      );
      button.focus();
    });
    await expect(teams).toBeFocused();
    // PostHog treats focus changes within one second of the click as a response.
    await page.waitForTimeout(1100);
    await teams.press("Enter");
    await expect.poll(() => matching("$dead_click").length, { timeout: 10_000 }).toBe(1);
    const [click] = matching("$dead_click");
    expect(click.properties).toMatchObject({
      control: "home-manage-teams-button",
      $host: "legends.blipit.net",
      $pathname: "/",
      $lib_custom_api_host: SERVER,
    });
    expect(click.properties).not.toHaveProperty("$elements");
    expect(click.properties).not.toHaveProperty("$elements_chain");
    expect(JSON.stringify(click)).not.toContain("keep-local");
    expect(matching("$autocapture")).toEqual([]);
    expect(snapshots).toEqual([]);
    expect(unexpected).toEqual([]);
  });

  test("sends numeric performance for a staging help topic without raw URLs or replay", async ({
    page,
  }) => {
    const { events, matching, unexpected, snapshots } = await intercept(
      page,
      "staging.legends.blipit.net",
    );
    await page.goto("/help/saves/?private=keep-local");
    await expect.poll(() => matching("$pageview").length).toBe(1);
    // Chromium reports buffered paint entries. Allow the SDK's five-second flush
    // even if the observer runs after pagehide.
    await page.waitForFunction(
      () => performance.getEntriesByName("first-contentful-paint").length > 0,
    );
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
    await expect.poll(() => matching("$pageleave").length).toBe(1);
    await expect
      .poll(
        () =>
          matching("$web_vitals").some(
            (e) => typeof e.properties.$web_vitals_FCP_value === "number",
          ),
        { timeout: 12000 },
      )
      .toBe(true);
    for (const { properties } of events) {
      expect(properties).toMatchObject({
        environment: "staging",
        $host: "staging.legends.blipit.net",
        $pathname: "/help/saves/",
        $lib_custom_api_host: SERVER,
      });
      expect(properties).not.toHaveProperty("returning");
      for (const [key, value] of Object.entries(properties)) {
        if (!key.startsWith("$web_vitals_")) continue;
        expect(key).toMatch(/^\$web_vitals_(INP|LCP|FCP|CLS)_value$/);
        expect(typeof value).toBe("number");
      }
    }
    expect(snapshots).toEqual([]);
    expect(JSON.stringify(events)).not.toContain("keep-local");
    expect(unexpected).toEqual([]);
  });

  test("never initializes on a private visit, even with an old recording choice", async ({
    page,
  }) => {
    const { requests, unexpected } = await intercept(page, "blipit.net");
    await page.addInitScript(() => {
      localStorage.setItem(
        "blipit:recordingAnswer",
        JSON.stringify({ version: 2, answer: "yes", at: Date.now() }),
      );
      Object.defineProperty(navigator, "globalPrivacyControl", { value: true });
    });
    await page.goto("/");
    await expect(page.getByTestId("home-manage-teams-button")).toBeVisible();
    await page.goto("/help/saves/?count=test");
    await expect(page.getByRole("main")).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
    expect(requests).toEqual([]);
    expect(unexpected).toEqual([]);
  });
});

test(
  "a recording shows the page but no name that was typed",
  { tag: "@desktop-only" },
  async ({ page }) => {
    const { snapshots, unexpected, matching, events } = await intercept(page, "blipit.net");
    const secret = "Secretive";
    const masked = "*".repeat(secret.length);
    // rrweb incremental snapshot (3), input source (5). Other masked
    // attributes on the page may also contain nine or more asterisks.
    const sawMaskedInput = () =>
      snapshots.some((batch) => {
        const payload = JSON.parse(batch);
        const recorded: {
          properties: {
            $snapshot_data: { type: number; data: { source?: number; text?: string } }[];
          };
        }[] = Array.isArray(payload) ? payload : (payload.batch ?? [payload]);
        return recorded.some(({ properties }) =>
          properties.$snapshot_data.some(
            ({ type, data }) => type === 3 && data.source === 5 && data.text === masked,
          ),
        );
      });
    await page.goto("/");
    await expect.poll(() => matching("$pageview").length).toBe(1);
    expect(snapshots).toHaveLength(0);
    await page.getByRole("button", { name: "Allow recording" }).click();
    // The SDK holds the first batch until activity *after* the lazy recorder starts.
    // Stay on the home page while it starts, then verify delivery before navigating.
    await expect
      .poll(
        async () => {
          await page.mouse.move(1, 1);
          await page.getByTestId("home-manage-teams-button").hover();
          return snapshots.length;
        },
        { timeout: 15000 },
      )
      .toBeGreaterThan(0);
    expect(matching("$pageview")).toHaveLength(1);
    await page.getByTestId("home-manage-teams-button").click();
    await page.getByTestId("manage-teams-create-button").click();
    const name = page.getByRole("textbox", { name: /Team Name/ });
    await name.fill(secret);
    await name.blur();
    await expect(page.getByText(secret).first()).toBeVisible();
    // Flush the final input even if no further interaction starts a batch.
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
    await expect.poll(sawMaskedInput, { timeout: 15_000 }).toBe(true);
    expect(snapshots.some((batch) => batch.includes("New Exhibition Game"))).toBe(true);
    expect(snapshots.some((batch) => batch.includes(secret))).toBe(false);
    expect(JSON.stringify(events)).not.toContain(secret);
    expect(unexpected).toEqual([]);
  },
);

test.describe("on a first visit", () => {
  // Every other test starts as if the intro had been shown (playwright.config.ts).
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the question waits underneath the studio's intro", async ({ page }) => {
    await page.addInitScript(() => {
      const answers: string[] = [];
      const report = Object.assign(() => {}, {
        answer: undefined as string | undefined,
        readAnswer() {},
        setAnswer(answer: string) {
          answers.push(answer);
          report.answer = answer;
        },
      });
      Object.assign(window, { blipitReport: report, answers });
    });
    await page.goto("/");
    const intro = page.getByTestId("studio-intro");
    const question = page.getByTestId("recording-question");
    await expect(intro).toBeVisible();
    await expect(question).toBeAttached();
    const no = question.getByRole("button", { name: "No thanks", includeHidden: true });
    const place = (await no.boundingBox())!;
    const middle = { x: place.x + place.width / 2, y: place.y + place.height / 2 };

    const onTop = await page.evaluate(({ x, y }) => {
      const hit = document.elementFromPoint(x, y);
      return hit?.closest("[data-testid]")?.getAttribute("data-testid");
    }, middle);
    expect(onTop).toBe("studio-intro");
    expect(await intro.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);

    // A tap where the question's button is only skips the intro.
    await page.mouse.click(middle.x, middle.y);
    await expect(intro).toBeHidden({ timeout: 2_000 });
    expect(await page.evaluate(() => (window as unknown as { answers: string[] }).answers)).toEqual(
      [],
    );
    await expect(question).toBeInViewport();
    await no.click();
    await expect(question).toBeHidden();
    expect(await page.evaluate(() => (window as unknown as { answers: string[] }).answers)).toEqual(
      ["no"],
    );
  });
});
