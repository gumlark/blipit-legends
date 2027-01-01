import { expect, type Locator, type Page, test } from "@playwright/test";

import {
  loadLocalSaveByName,
  openSettingsPage,
  seedSaveFixture,
  skipIntroductions,
  stage,
  startGameViaPlayBall,
} from "../utils/helpers";
import { test as networkTest } from "../utils/helpers.network";
import { hitCadence } from "../utils/hitCadence";

// This switch schedules the hardware checks. The app itself needs no build flag.
const mode = process.env.E2E_WEBGPU;
test.skip(!mode, "Requires a dedicated graphics slot");
test.use({
  ...(process.env.E2E_QUALITY === "ultra"
    ? { viewport: { width: 1392, height: 896 }, deviceScaleFactor: 1.5 }
    : {}),
  video: "off",
  trace: "off",
  launchOptions: {
    channel: "chromium",
    executablePath: process.env.E2E_CHROMIUM_PATH,
    args:
      mode === "software"
        ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--enable-unsafe-webgpu"]
        : [],
  },
});

type Route = "absent" | "rejected" | "trial" | "default";
async function prepare(page: Page, route: Route, seat = false, showFps = false) {
  let messages = 0;
  page.on("pageerror", (e) => console.log("Page error", e.message.slice(0, 350)));
  page.on("console", (m) => {
    if ((m.type() === "error" || /WebGPU|shader|WebGLRenderer/.test(m.text())) && messages++ < 10)
      console.log(m.text().slice(0, 550));
  });
  // enter3D normally replaces the WebGL drawing methods with no-ops. Both paths here must draw.
  await page.addInitScript(
    ({ route, seat, level, camera, showFps }) => {
      localStorage.setItem("gameView", JSON.stringify("broadcast"));
      localStorage.setItem("alertVolume", "0");
      localStorage.setItem(
        "broadcastSettings",
        JSON.stringify({
          quality: level,
          showFps,
          camera,
          replays: false,
          studioVoices: "no",
          soundOff: true,
          ...(seat ? { watching: "seat" } : {}),
        }),
      );
      if (route !== "default") sessionStorage.setItem("blipit.webgpu", "1");
      if (route === "absent" || route === "rejected") {
        Object.defineProperty(navigator, "gpu", {
          get() {
            if (!sessionStorage.getItem("probe")) sessionStorage.setItem("probe", "read");
            if (route === "absent") return undefined;
            return {
              requestAdapter: async () => {
                sessionStorage.setItem("probe", "rejected");
                throw Error("Test adapter initialization failure");
              },
            };
          },
        });
      }
    },
    {
      route,
      seat,
      showFps,
      level: process.env.E2E_QUALITY || "low",
      camera: process.env.E2E_FIXED_CAMERA || "auto",
    },
  );
}

async function expectFPS(page: Page, renderer: "WebGL 2" | "WebGPU") {
  const counter = page.getByTestId("frame-rate");
  await expect(counter).toHaveText(
    new RegExp("^" + renderer + " · [1-9][0-9]* FPS · [1-9][0-9]* ms max$"),
    {
      timeout: 15000,
    },
  );
  await expect(counter).toBeInViewport({ ratio: 1 });
}

async function visibleTV(page: Page) {
  await expect(stage(page)).toHaveAttribute("data-picture", "live", { timeout: 60_000 });
}

// Use the original teams so a fresh tab gets the same players and park on both backends.
async function comparisonGame(page: Page) {
  await page.goto("/");
  await page.getByTestId("home-new-game-button").click();
  await page.getByTestId("seed-input").fill("37");
  const club = (side: string) => page.getByTestId("new-game-custom-" + side + "-team-select");
  await expect(club("away")).not.toHaveValue("");
  if (!(await club("away").locator("option:checked").innerText()).includes("Lakewood"))
    await page.getByRole("button", { name: "Swap home and away" }).click();
  await expect(club("away").locator("option:checked")).toContainText("Lakewood");
  await expect(club("home").locator("option:checked")).toContainText("Riverside");
  await page
    .locator('input[name="time-of-day"][value="' + (process.env.E2E_NIGHT ? "night" : "day") + '"]')
    .check({ force: true });
  await page.getByTestId("play-ball-button").click();
  await visibleTV(page);
}

const surface = (page: Page) => stage(page).locator(":scope > canvas");
async function expectGL(canvas: Locator) {
  await expect
    .poll(
      () =>
        canvas.evaluate((node: HTMLCanvasElement) => {
          const gl = node.getContext("webgl2");
          return (
            !!gl && !gl.isContextLost() && gl.drawingBufferWidth > 0 && gl.drawingBufferHeight > 0
          );
        }),
      { timeout: 60_000 },
    )
    .toBe(true);
  await expect(canvas).not.toHaveAttribute("data-webgpu-frame", "complete");
}

interface ConfiguredContext {
  getConfiguration(): {
    device: {
      destroy(): void;
      queue: { onSubmittedWorkDone(): Promise<void> };
      adapterInfo?: {
        vendor: string;
        architecture: string;
        description: string;
        isFallbackAdapter?: boolean;
      };
    };
  };
}

async function verifyGPU(canvas: Locator) {
  // The stage has already released play. Do not give validation extra time to catch up.
  expect(await canvas.getAttribute("data-webgpu-frame")).toBe("complete");
  const details = await canvas.evaluate(async (node: HTMLCanvasElement) => {
    const ctx = node.getContext("webgpu") as unknown as ConfiguredContext;
    const { device } = ctx.getConfiguration();
    await device.queue.onSubmittedWorkDone();
    const info = device.adapterInfo;
    return {
      width: node.width,
      height: node.height,
      vendor: info?.vendor,
      architecture: info?.architecture,
      description: info?.description,
      fallback: info?.isFallbackAdapter,
    };
  });
  console.log("Configured WebGPU device", details);
  expect(details.width * details.height).toBeGreaterThan(0);
  return details;
}

for (const route of ["default", "absent", "rejected"] as const) {
  test(`WebGL 2 on ${route}`, async ({ page }) => {
    await prepare(page, route);
    await startGameViaPlayBall(page, { freshView: true });
    await visibleTV(page);
    await expectGL(surface(page));
    if (route !== "default")
      expect(await page.evaluate(() => sessionStorage.getItem("probe"))).toBe(
        route === "absent" ? "read" : "rejected",
      );
    await page.getByRole("button", { name: "Pause", exact: true }).dispatchEvent("click");
    await expect(page.getByRole("button", { name: "Resume", exact: true })).toHaveCount(1);
  });
}

/** Pausing can leave the camera easing into place. Capture only once two
 * successive pictures agree, including the score and other overlays. */
async function settledPicture(page: Page, path: string) {
  let prior: Buffer | undefined;
  await expect
    .poll(async () => {
      const current = await stage(page).screenshot({ path });
      const settled = prior?.equals(current) ?? false;
      prior = current;
      return settled;
    })
    .toBe(true);
}

test("WebGPU device loss preserves the paused game on a fresh canvas", async ({ page }, info) => {
  await prepare(page, "trial");
  await comparisonGame(page);
  const canvas = surface(page);
  await verifyGPU(canvas);
  await skipIntroductions(page);
  await expect(stage(page).getByTestId("play-announcer")).toHaveText(/\w+\./, {
    timeout: 60_000,
  });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Pause").dispatchEvent("click");
  await expect(button("Resume")).toHaveCount(1);
  const score = page.getByTestId("broadcast-scorebug");
  const before = await score.innerText();
  const framing = () =>
    canvas.evaluate((node: HTMLCanvasElement) => [
      node.width,
      node.height,
      node.clientWidth,
      node.clientHeight,
    ]);
  const dimensions = await framing();
  console.log("Paused native and CSS dimensions", dimensions);
  await verifyGPU(canvas);
  await settledPicture(page, info.outputPath("paused-webgpu.png"));
  const original = await canvas.elementHandle();
  await original!.evaluate((node) => {
    const ctx = (node as HTMLCanvasElement).getContext("webgpu") as unknown as ConfiguredContext;
    ctx.getConfiguration().device.destroy();
  });
  await expect
    .poll(() => original!.evaluate((node) => node.isConnected), { timeout: 60_000 })
    .toBe(false);
  await visibleTV(page);
  await expectGL(canvas);
  expect(await framing()).toEqual(dimensions);
  await expect(button("Resume")).toHaveCount(1);
  expect(await score.innerText()).toBe(before);
  await settledPicture(page, info.outputPath("paused-webgl.png"));
  await button("Resume").dispatchEvent("click");
  await expect(button("Pause")).toHaveCount(1);
  if (!process.env.E2E_FIXED_CAMERA) {
    const replay = button("Replay the last play");
    await expect(replay).toBeEnabled();
    await replay.dispatchEvent("click");
    const bar = page.getByTestId("replay-bar");
    await expect(bar).toBeVisible();
    await bar.getByRole("button").first().dispatchEvent("click");
    await expect(bar).toHaveCount(0);
  }
});

test("keyboard renderer selection returns focus to Broadcast settings", async ({ page }) => {
  await prepare(page, "default");
  await comparisonGame(page);
  const canvas = surface(page);
  await expectGL(canvas);
  const settings = page.getByRole("button", { name: "Broadcast settings", exact: true });
  await settings.press("Enter");
  const panel = await openSettingsPage(page, "Picture quality");
  const picker = panel.getByRole("combobox", { name: "Renderer", exact: true });
  await expect(picker).toHaveValue("webgl");
  await picker.focus();
  await expect(picker).toBeFocused();
  const original = await canvas.elementHandle();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => original!.evaluate((node) => node.isConnected)).toBe(false);
  await visibleTV(page);
  await verifyGPU(canvas);
  await expect(settings).toBeFocused();
});

async function expectAdviceClearOfScore(page: Page) {
  const prompt = page.getByTestId("webgpu-advice");
  const score = page.getByTestId("broadcast-scorebug");
  await expect(prompt).toBeVisible();
  await expect(score).toBeVisible();
  // The prompt can sit beside or below the score as the stage gets narrower.
  await expect
    .poll(async () => {
      const [a, b] = await Promise.all([prompt.boundingBox(), score.boundingBox()]);
      if (!a || !b) return false;
      return (
        a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y
      );
    })
    .toBe(true);
  await expect(prompt).toBeInViewport({ ratio: 1 });
}

test.describe("WebGPU pacing", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 });
  test("sustained skipping offers a switch to WebGL 2 on a phone", async ({ page }, info) => {
    await prepare(page, "trial");
    await comparisonGame(page);
    const canvas = surface(page);
    await verifyGPU(canvas);
    await skipIntroductions(page);
    const switcher = page.getByRole("button", { name: "Switch to WebGL 2", exact: true });
    // Deliberately slow the test page's animation callbacks. This tests recovery, not speed.
    await page.evaluate(() => {
      const draw = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) => {
        if (document.querySelector('[data-testid="webgpu-advice"]')) {
          window.requestAnimationFrame = draw;
          return draw(callback);
        }
        return draw(() => window.setTimeout(() => callback(performance.now()), 65));
      };
    });
    await expect(switcher).toBeVisible({ timeout: 40_000 });
    await verifyGPU(canvas);
    await expectAdviceClearOfScore(page);
    await page.screenshot({ path: info.outputPath("webgpu-advice.png") });
    await page.setViewportSize({ width: 320, height: 844 });
    await expectAdviceClearOfScore(page);
    await page.screenshot({ path: info.outputPath("webgpu-advice-320.png") });
    const original = await canvas.elementHandle();
    await switcher.tap();
    await expect(switcher).toHaveCount(0);
    await visibleTV(page);
    await expectGL(canvas);
    expect(await original!.evaluate((node) => node.isConnected)).toBe(false);
    await expect(stage(page)).toBeFocused();
    await expect(page.getByTestId("broadcast-scorebug")).toBeVisible();
  });
});

test("Watch and exit a manual replay on WebGPU", async ({ page }) => {
  await prepare(page, "trial");
  await comparisonGame(page);
  const canvas = surface(page);
  await verifyGPU(canvas);
  await skipIntroductions(page);
  const replay = page.getByRole("button", { name: "Replay the last play", exact: true });
  await expect(replay).toBeEnabled({ timeout: 60_000 });
  await replay.dispatchEvent("click");
  const controls = page.getByTestId("replay-bar");
  await expect(controls).toBeVisible();
  await verifyGPU(canvas);
  await controls.getByRole("button", { name: "Live" }).dispatchEvent("click");
  await expect(controls).toHaveCount(0);
  await verifyGPU(canvas);
});

for (const [kind, width, height] of [
  ["phone", 390, 844],
  ["tablet", 1024, 768],
] as const) {
  test.describe("touch " + kind, () => {
    test.use({ viewport: { width, height }, hasTouch: true, deviceScaleFactor: 2 });
    test("trial selection and actual backend on " + kind, async ({ page }, info) => {
      await prepare(page, "default");
      await startGameViaPlayBall(page, { freshView: true });
      await visibleTV(page);
      const canvas = surface(page);
      await expectGL(canvas);
      const settings = async () => {
        const root = page.getByTestId("broadcast-settings");
        if (!(await root.isVisible()))
          await page
            .getByRole("button", { name: "Broadcast settings", exact: true })
            .dispatchEvent("click");
        if (await root.getByRole("combobox", { name: "Renderer" }).isVisible()) return root;
        return openSettingsPage(page, "Picture quality");
      };
      await expect(page.getByTestId("frame-rate")).toHaveCount(0);
      const panel = await settings();
      const toggle = panel.getByRole("checkbox", { name: "Show FPS" });
      await toggle.check();
      await page.getByRole("button", { name: "Close broadcast settings" }).click();
      await expectFPS(page, "WebGL 2");
      await page.screenshot({ path: info.outputPath(kind + "-gl-fps.png") });
      await settings();
      const picker = panel.getByRole("combobox", { name: "Renderer", exact: true });
      await expect(picker).toHaveValue("webgl");
      const original = await canvas.elementHandle();
      await picker.selectOption("webgpu");
      await expect.poll(() => original!.evaluate((node) => node.isConnected)).toBe(false);
      await visibleTV(page);
      await verifyGPU(canvas);
      await expectFPS(page, "WebGPU");
      await page.screenshot({ path: info.outputPath(kind + "-gpu-fps.png") });
      await settings();
      await expect(toggle).toBeChecked();
      await expect(panel.getByTestId("broadcast-picture-size")).toContainText(
        "Renderer in use: WebGPU.",
      );
      await page.screenshot({ path: info.outputPath(kind + ".png") });
      await page.setViewportSize({ width: height, height: width });
      await verifyGPU(canvas);
      await settings();
      await picker.selectOption("webgl");
      await visibleTV(page);
      await expectGL(canvas);
      await expectFPS(page, "WebGL 2");
      await settings();
      await toggle.uncheck();
      await expect(page.getByTestId("frame-rate")).toHaveCount(0);
      await expect(panel.getByTestId("broadcast-picture-size")).toContainText(
        "Renderer in use: WebGL 2.",
      );
    });
  });
}

test.describe("touch phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 });
  test("WebGL seat controls with the trial requested", async ({ page }, info) => {
    await prepare(page, "trial", true);
    await startGameViaPlayBall(page, { freshView: true });
    await visibleTV(page);
    await expectGL(surface(page));
    await page.getByRole("button", { name: "Change seat", exact: true }).tap();
    const upper = page.getByTestId("seat-picker").getByRole("button", { name: "Upper deck" });
    await upper.tap();
    await expect(upper).toHaveAttribute("aria-pressed", "true");
    await expectGL(surface(page));
    await stage(page).screenshot({ path: info.outputPath("seat.png") });
  });
});

test("WebGPU batting practice", async ({ page }, info) => {
  await prepare(page, "trial", false, true);
  await page.goto("/practice/batting");
  await page.getByTestId("start-practice").click();
  const practice = page.getByTestId("batting-stage");
  await expect(practice).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  const canvas = practice.locator(":scope > canvas").first();
  await verifyGPU(canvas);
  await page.getByRole("button", { name: "Skip the lesson" }).click();
  await page.keyboard.press("Space");
  await expectFPS(page, "WebGPU");
  await practice.screenshot({ path: info.outputPath("batting.png") });
  await verifyGPU(canvas);
  await page.keyboard.press("p");
  const resume = page.getByRole("button", { name: "Close and play" });
  await expect(resume).toBeVisible();
  const original = await canvas.elementHandle();
  await original!.evaluate((node) => {
    const ctx = (node as HTMLCanvasElement).getContext("webgpu") as unknown as ConfiguredContext;
    ctx.getConfiguration().device.destroy();
  });
  await expect
    .poll(() => original!.evaluate((node) => node.isConnected), { timeout: 30000 })
    .toBe(false);
  await expect(practice).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  await expectGL(practice.locator(":scope > canvas").first());
  await resume.click();
  await expect(resume).toHaveCount(0);
  await page.keyboard.press("Space");
  await expectFPS(page, "WebGL 2");
});

// Each cold offline opening gets its own connection and one renderer rebuild.
for (const saved of [false, true]) {
  const name = saved
    ? "saved WebGPU game opens offline after a WebGL download and switches to radio"
    : "first WebGPU game opens offline after a WebGL download";
  networkTest(name, async ({ page, context, cable }) => {
    await context.route("**/no-such-file", (route) => route.continue());
    await prepare(page, "default");
    await startGameViaPlayBall(page, { freshView: true });
    await visibleTV(page);
    await expectGL(surface(page));
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page
      .getByRole("button", { name: "Broadcast settings", exact: true })
      .dispatchEvent("click");
    const settings = await openSettingsPage(page, "Picture quality");
    await expect(settings).toContainText("3D is saved on this device and works offline.", {
      timeout: 60_000,
    });
    const save = saved ? await seedSaveFixture(page, "mid-game-with-rbi.json") : null;
    await page.evaluate(() => sessionStorage.setItem("blipit.webgpu", "1"));
    await cable.unplug();
    await context.setOffline(true);
    if (save) {
      await loadLocalSaveByName(page, save);
    } else {
      await page.goto("/");
      await page.getByTestId("home-new-game-button").click();
      await page.getByTestId("seed-input").fill("offline");
      await expect(page.getByTestId("new-game-custom-home-team-select")).not.toHaveValue("", {
        timeout: 20_000,
      });
      await page.getByTestId("play-ball-button").click();
    }
    await visibleTV(page);
    await verifyGPU(surface(page));
    if (!saved) return;
    await expect(page.getByTestId("bug-inning")).toHaveText("5");
    await page.getByRole("radio", { name: "Radio", exact: true }).click({ force: true });
    await expect(
      page.getByTestId("radio-screen").or(page.getByTestId("field-view")).first(),
    ).toBeVisible({ timeout: 60000 });
  });
}

// This measures browser cadence during the same seeded introduction. It cannot measure GPU time.
// Keep screenshot and readback work outside the timed section.
for (const route of ["default", "trial"] as const) {
  test(`ball in play cadence on ${route}`, async ({ page }) => {
    test.skip(!process.env.E2E_WEBGPU_HIT, "Separate timed run on the dev server");
    await prepare(page, route);
    await comparisonGame(page);
    const canvas = surface(page);
    const check = async () => {
      if (route === "trial") expect((await verifyGPU(canvas)).fallback).toBe(false);
      else await expectGL(canvas);
    };
    await check();
    await skipIntroductions(page);
    const timing = await hitCadence(canvas);
    await check();
    console.log(JSON.stringify({ route, ...timing }));
  });

  test(`intro cadence on ${route}`, async ({ page }) => {
    test.skip(!process.env.E2E_WEBGPU_TIMING, "Separate timed run");
    await prepare(page, route);
    await page.addInitScript(() => {
      document.addEventListener(
        "click",
        (event) => {
          if (
            event.target instanceof Element &&
            event.target.closest('[data-testid="play-ball-button"]')
          )
            performance.mark("start-tv");
        },
        true,
      );
    });
    await comparisonGame(page);
    const canvas = surface(page);
    const ready = await page.evaluate(() => performance.measure("tv-ready", "start-tv").duration);
    const check = route === "trial" ? verifyGPU : expectGL;
    await check(canvas);
    const timing = await canvas.evaluate(async (node: HTMLCanvasElement) => {
      const heap = () =>
        (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
          ?.usedJSHeapSize;
      const initialHeap = heap();
      const size = [node.width, node.height];
      const downloaded = performance
        .getEntriesByType("resource")
        .filter((e) => e.name.includes("/assets/broadcast/"))
        .reduce((sum, e) => sum + (e as PerformanceResourceTiming).transferSize, 0);
      // Count callbacks with a canvas submission separately from idle browser refreshes.
      let active = false;
      const ctx = node.dataset.webgpuFrame ? node.getContext("webgpu") : node.getContext("webgl2");
      if (!ctx) throw Error("Missing drawing surface");
      const key = node.dataset.webgpuFrame ? "getCurrentTexture" : "clear";
      const calls = ctx as unknown as Record<string, (...args: unknown[]) => unknown>;
      const real = calls[key];
      calls[key] = function (...args) {
        active = true;
        return real.apply(ctx, args);
      };
      const start = performance.now();
      const times: number[] = [];
      while (times.length < 226) {
        const now = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
        if (document.hidden || !node.isConnected) throw Error("Interrupted timing");
        if (performance.now() - start > 45000) throw Error("No drawing progress");
        if (node.width !== size[0] || node.height !== size[1])
          throw Error("Drawing buffer changed");
        if (active) times.push(now);
        active = false;
      }
      calls[key] = real;
      const intervals = times
        .slice(46)
        .map((end, i) => end - times[i + 45])
        .sort((a, b) => a - b);
      return {
        width: node.width,
        height: node.height,
        downloaded,
        initialHeap,
        finalHeap: heap(),
        medianMs: (intervals[89] + intervals[90]) / 2,
        p95Ms: intervals[170],
        over50ms: intervals.filter((t) => t > 50).length,
        over100ms: intervals.filter((t) => t > 100).length,
        maxMs: intervals.at(-1),
        fps: 180000 / (times[225] - times[45]),
      };
    });
    await check(canvas);
    console.log(JSON.stringify({ route, playBallToReadyMs: ready, ...timing }));
  });
}
