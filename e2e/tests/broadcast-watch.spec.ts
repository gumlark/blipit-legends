import { expect, type Page, test } from "@playwright/test";

import {
  enter3D,
  introButton,
  loadDecision,
  skipIntroductions,
  SOFTWARE_3D,
  stage,
  startGameIn3D,
  startGameViaPlayBall,
  waitForPicture,
} from "../utils/helpers";
import { installVoices } from "../utils/helpers.voices";

/** Ways to follow a game: television, a seat in the stands, and radio without a picture. */
test.use({ launchOptions: SOFTWARE_3D });
test.describe.configure({ timeout: 240_000 });

const press = (page: Page, name: string) =>
  // Drawing in software keeps the page too busy for a real pointer to wake hidden controls.
  page.getByRole("button", { name, exact: true }).dispatchEvent("click");

/** On a phone the picture changes, but the live controls and the stats stay put. */
async function expectLiveShell(page: Page, display: "audio" | "field" | "tv") {
  const bug = page.getByTestId("broadcast-scorebug");
  const bar = page.getByTestId("broadcast-transport");
  const matchup = page.getByTestId("broadcast-matchup");
  const details = page.getByTestId("game-details");
  await page.keyboard.press("Shift");
  for (const part of [bug, bar, matchup]) {
    await expect(part).toHaveCount(1);
    await expect(part).toBeInViewport({ ratio: 1 });
  }
  await expect(bug.getByTestId("bug-count")).toBeVisible();
  await expect(matchup).toContainText("At bat");
  await expect(matchup).toContainText("Pitching");
  await expect(details.getByTestId("score-table")).toBeVisible();
  await expect(details.getByTestId("batting-stats-table")).toBeVisible();

  for (const name of [
    /^(Pause|Resume)$/,
    /^Skip (intro and start play|to the end of this play)$/,
    /^Manager$/,
    /^Broadcast settings$/,
    /^More$/,
  ]) {
    await expect(bar.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
  }
  const replay = bar.getByRole("button", { name: "Replay the last play" });
  await expect(replay).toBeInViewport({ ratio: 1 });
  // Radio has no picture, and so no camera to choose.
  await expect(bar.getByRole("button", { name: "Camera", exact: true })).toHaveCount(
    display === "tv" ? 1 : 0,
  );
  await expect(bar.getByRole("button")).toHaveCount(display === "tv" ? 7 : 6);
  if (display === "audio") {
    await expect(replay).toBeDisabled();
    await expect(replay).toHaveAccessibleDescription(
      "Replay is unavailable in audio-only mode. Turn on Show field or choose TV.",
    );
  }
  const targets = await bar.getByRole("button").evaluateAll((buttons) =>
    buttons.map((button) => {
      const { top, height, width } = button.getBoundingClientRect();
      return { middle: top + height / 2, height, width };
    }),
  );
  for (const target of targets) {
    expect(target.height).toBeGreaterThanOrEqual(44);
    expect(target.width).toBeGreaterThanOrEqual(44);
    expect(Math.abs(target.middle - targets[0].middle)).toBeLessThanOrEqual(1);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(1);
}

/** Everything that only a picture needs. */
const FOR_THE_PICTURE = /assets\/broadcast\/stadium|broadcast\/(ballpark|characters)\//;

test.describe("Radio", { tag: "@desktop-only" }, () => {
  test("downloads and draws no 3D, and takes manager decisions", async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      Object.assign(window, { drawing: 0 });
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args) {
        // The check whether 3D could run here asks for a context and gives it straight back.
        if (String(args[0]).startsWith("webgl") && this.isConnected)
          (window as unknown as { drawing: number }).drawing++;
        return original.apply(this, args as Parameters<typeof original>);
      } as typeof original;
    });
    await enter3D(page, { watching: "radio", commentary: "radio" });
    await loadDecision(page);
    await expect(page.getByTestId("radio-screen")).toBeVisible();
    const decision = page.getByTestId("manager-decision-panel");
    await expect(decision).toBeVisible({ timeout: 30_000 });
    await decision.getByRole("button").last().click();
    // Shorter than the 10 seconds after which a decision goes away by itself.
    await expect(decision).toHaveCount(0, { timeout: 5_000 });
    expect(requests.filter((url) => FOR_THE_PICTURE.test(url))).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { drawing: number }).drawing)).toBe(0);
  });

  test("keeps the game when the picture is turned on and off", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enter3D(page, { watching: "radio" });
    await startGameIn3D(page);
    const picker = page.getByTestId("view-switcher");
    await expect(picker.getByRole("checkbox", { name: "Show field" })).not.toBeChecked();
    const picture: string[] = [];
    page.on(
      "request",
      (request) => FOR_THE_PICTURE.test(request.url()) && picture.push(request.url()),
    );
    await expect(page.getByTestId("radio-screen")).toBeVisible();
    await expectLiveShell(page, "audio");
    // A switch may wait for the running play to finish. Press once and wait for the display.
    const show = picker.getByRole("checkbox", { name: "Show field" });
    await show.press("Space");
    await expect(page.getByTestId("field-view")).toBeVisible({ timeout: 60_000 });
    await expect(show).toBeChecked();
    await expect(page.getByTestId("radio-screen")).toBeHidden();
    await expectLiveShell(page, "field");
    expect(picture).toEqual([]);
    await show.press("Space");
    await expect(page.getByTestId("radio-screen")).toBeVisible({ timeout: 60_000 });
    await expect(show).not.toBeChecked();
    await picker.getByRole("radio", { name: "TV (3D)" }).check({ force: true });
    await expect(stage(page).locator("canvas:not([hidden])")).toBeVisible({ timeout: 120_000 });
    await expect(stage(page)).toHaveAttribute("data-ready", "true", { timeout: 120_000 });
    await expectLiveShell(page, "tv");
    // Television does ask for what the test above looks for and must not find.
    expect(picture.length).toBeGreaterThan(3);
    await picker.getByRole("radio", { name: "Radio", exact: true }).check({ force: true });
    await expect(picker.getByRole("checkbox", { name: "Show field" })).not.toBeChecked();
    await expect(page.getByTestId("radio-screen")).toBeVisible({ timeout: 30_000 });
    await expectLiveShell(page, "audio");
  });
});

for (const { watching, announcers, goesOn } of [
  { watching: "radio", announcers: false, goesOn: true },
  { watching: "tv", announcers: true, goesOn: true },
  { watching: "tv", announcers: false, goesOn: false },
  { watching: "seat", announcers: true, goesOn: false },
])
  test(
    `${goesOn ? "goes on" : "waits"} while another app is in front (${watching}, ${announcers ? "with announcers" : "the park alone"})`,
    { tag: "@desktop-only" },
    async ({ page }) => {
      await page.addInitScript(() => {
        const RealAudio = window.Audio;
        window.Audio = class extends RealAudio {
          constructor(source?: string) {
            super(source);
            Object.assign(window, { lastRecording: this });
          }
        };
      });
      // Only recorded announcers may go on; the device's own voice may not.
      if (announcers) await installVoices(page, undefined, { recordings: true });
      await enter3D(page, { watching, pacing: "fast", muted: { booth: !announcers } });
      await startGameIn3D(page);
      const situation = () => page.getByTestId("broadcast-scorebug").textContent();
      await page.evaluate(() => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await page.waitForTimeout(3000);
      const left = await situation();
      // A phone lets the sound go on only while a recording of some length is playing.
      const recording = () =>
        page.evaluate(() => {
          const { lastRecording: audio } = window as { lastRecording?: HTMLAudioElement };
          return audio ? { paused: audio.paused, long: audio.duration > 5 } : null;
        });
      expect(await recording()).toEqual(goesOn ? { paused: false, long: true } : null);
      const onLockScreen = () =>
        page.evaluate(() => [
          navigator.mediaSession.playbackState,
          navigator.mediaSession.metadata?.title ?? "",
        ]);
      expect(await onLockScreen()).toEqual(
        goesOn ? ["playing", expect.stringMatching(/ \d+, .+ \d+$/)] : ["none", ""],
      );
      if (goesOn) await expect.poll(situation, { timeout: 60_000 }).not.toBe(left);
      else {
        await page.waitForTimeout(15_000);
        expect(await situation()).toBe(left);
      }
    },
  );

for (const watching of ["tv", "radio"])
  test(
    `one tap skips the introductions and not the first pitch (${watching})`,
    { tag: "@desktop-only" },
    async ({ page }) => {
      await enter3D(page, { watching, muted: { booth: true } });
      await startGameIn3D(page);
      await expect(introButton(page)).toBeInViewport({ ratio: 1 });
      await skipIntroductions(page);
      const pitch = page.getByRole("button", { name: "Skip to the end of this play" });
      const count = () => page.getByTestId("broadcast-scorebug").textContent();
      const before = await count();
      // The pitcher works up to it as on any other pitch, and nothing is given away meanwhile.
      await expect(pitch).toBeEnabled({ timeout: 30_000 });
      await page.waitForTimeout(2000);
      expect(await count()).toBe(before);
      await expect.poll(count, { timeout: 60_000 }).not.toBe(before);
      await expect(introButton(page)).toHaveCount(0);
    },
  );

test(
  "a substitution during the introductions is in the lineup at once",
  { tag: "@desktop-only" },
  async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("managerMode", "true"));
    await enter3D(page, { muted: { booth: true } });
    await startGameIn3D(page, { managedTeam: "0", teamsFixture: "full-squad-teams.json" });
    await press(page, "Manager");
    await press(page, "Substitution");
    const bench = page.getByLabel("Bench player to bring in");
    await bench.selectOption({ index: 1 });
    const change = page.getByRole("button", { name: "Sub In" });
    await expect(change).toBeEnabled();
    await change.dispatchEvent("click");
    await expect(change).toHaveCount(0);
    // The introductions go on, and nobody acts the change out before them.
    await expect(introButton(page)).toBeAttached();
    await expect(page.getByTestId("broadcast-graphic")).toBeVisible();
  },
);

for (const { watching, commentary } of [
  { watching: "radio", commentary: "radio" },
  { watching: "tv", commentary: "television" },
])
  test(
    `a continued game goes on behind another app before anybody has spoken (${watching})`,
    { tag: "@desktop-only" },
    async ({ page }) => {
      await installVoices(page, undefined, { recordings: true });
      await enter3D(page, { watching, commentary, pacing: "realistic" });
      // With a decision waiting nobody says a word, and the player has to be there all the same.
      await loadDecision(page);
      await page.evaluate(() => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      // Longer than the page waits before it calls the viewer gone.
      await page.waitForTimeout(3000);
      const player = () =>
        page.evaluate(() => [
          navigator.mediaSession.playbackState,
          navigator.mediaSession.metadata?.artist,
        ]);
      await expect.poll(player).toEqual(["playing", expect.stringContaining("Your call")]);
    },
  );

/**
 * Stands in for the real window, which a headless browser cannot open, and for Chrome asking for
 * it when the viewer leaves. Chrome only asks while it counts the page as playing something.
 */
const standInForWindow = (page: Page) =>
  page.addInitScript(() => {
    let floating: HTMLVideoElement | null = null;
    let open: (() => void) | null = null;
    const change = (video: HTMLVideoElement, isOpen: boolean) => {
      floating = isOpen ? video : null;
      const name = isOpen ? "enterpictureinpicture" : "leavepictureinpicture";
      video.dispatchEvent(new Event(name, { bubbles: true }));
    };
    Object.defineProperties(document, {
      pictureInPictureEnabled: { get: () => true },
      pictureInPictureElement: { get: () => floating },
      exitPictureInPicture: { value: async () => floating && change(floating, false) },
    });
    HTMLVideoElement.prototype.requestPictureInPicture = async function () {
      change(this, true);
      return Object.assign(new EventTarget(), {
        width: 640,
        height: 360,
      }) as PictureInPictureWindow;
    };
    const set = MediaSession.prototype.setActionHandler;
    MediaSession.prototype.setActionHandler = function (action, handler) {
      if ((action as string) === "enterpictureinpicture") open = handler as typeof open;
      else set.call(this, action, handler);
    };
    const RealAudio = window.Audio;
    const recordings: HTMLAudioElement[] = [];
    window.Audio = class extends RealAudio {
      constructor(source?: string) {
        super(source);
        recordings.push(this);
      }
    };
    Object.assign(window, {
      leavePage: () => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
        document.dispatchEvent(new Event("visibilitychange"));
        // A recording that has ended is what kept Chrome from asking.
        const ended = recordings.length > 0 && recordings.at(-1)!.paused;
        if (!ended) open?.();
      },
      comeBack: () => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
        document.dispatchEvent(new Event("visibilitychange"));
        void document.exitPictureInPicture();
      },
      /** What the window shows, small enough to compare. */
      windowPicture: () => {
        if (!floating) return null;
        const canvas = document.createElement("canvas");
        canvas.width = 160;
        canvas.height = 90;
        canvas.getContext("2d")!.drawImage(floating, 0, 0, 160, 90);
        return canvas.toDataURL();
      },
    });
  });
type WindowStandIn = {
  leavePage: () => void;
  comeBack: () => void;
  windowPicture: () => string | null;
};
const standIn = (page: Page, name: keyof WindowStandIn) =>
  page.evaluate((key) => (window as unknown as WindowStandIn)[key](), name);

for (const { name, view, settings } of [
  { name: "TV", view: "broadcast", settings: { watching: "tv", commentary: "television" } },
  { name: "TV with radio announcers", view: "broadcast", settings: { commentary: "radio" } },
  { name: "radio with the field", view: "classic", settings: { watching: "radio" } },
])
  test(
    `the pop-out window opens by itself and is the only picture (${name})`,
    { tag: "@desktop-only" },
    async ({ page }) => {
      await standInForWindow(page);
      await installVoices(page, undefined, { recordings: true });
      await enter3D(page, { pacing: "fast", ...settings });
      await page.addInitScript(
        (stored) => localStorage.setItem("gameView", JSON.stringify(stored)),
        view,
      );
      await startGameIn3D(page);
      const poppedOut = page.getByTestId("broadcast-popped-out");
      const frame = await stage(page).boundingBox();
      await standIn(page, "leavePage");
      await expect(poppedOut).toBeVisible();
      const first = await standIn(page, "windowPicture");
      expect(first).not.toBeNull();
      await expect.poll(() => standIn(page, "windowPicture"), { timeout: 60_000 }).not.toBe(first);
      await standIn(page, "comeBack");
      await expect(poppedOut).toHaveCount(0);

      // By hand, the page is still there to be used, and nothing on it moves.
      await page.getByTitle(/^Picture-in-Picture/).press("Enter");
      await expect(poppedOut).toBeVisible();
      expect(await stage(page).boundingBox()).toEqual(frame);
      await expect(page.getByTestId("broadcast-scorebug")).toBeVisible();
      await poppedOut.getByRole("button", { name: "Bring it back" }).press("Enter");
      await expect(poppedOut).toHaveCount(0);
      await expect(page.getByTitle(/^Picture-in-Picture/)).toBeFocused();
      expect(await standIn(page, "windowPicture")).toBeNull();
    },
  );

test(
  "a decision on a phone is not covered by radio's field, popped out or not",
  { tag: "@desktop-only" },
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await standInForWindow(page);
    await enter3D(page, { watching: "radio" });
    await page.addInitScript(() => localStorage.setItem("gameView", JSON.stringify("classic")));
    await loadDecision(page);
    const drawing = page.locator("[data-field-drawing]");
    await expect(drawing).toBeAttached();
    await expect(drawing).toBeHidden();
    const question = page.getByTestId("manager-decision-panel");
    const [panel, buttons] = await Promise.all([
      question.boundingBox(),
      page.getByTestId("broadcast-view-actions").boundingBox(),
    ]);
    expect(buttons!.y + buttons!.height).toBeLessThanOrEqual(panel!.y);
    // The window was open before the question came.
    await page.getByTitle(/^Picture-in-Picture/).dispatchEvent("click");
    await expect(page.getByTestId("broadcast-popped-out")).toBeAttached();
    await expect(page.getByRole("button", { name: "Bring it back" })).toBeHidden();
    await expect(drawing).toBeHidden();
    await question.getByRole("button").last().click();
    await expect(question).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Bring it back" })).toBeVisible();
  },
);

test(
  "the pop-out window still opens by itself after changing from radio to TV",
  { tag: "@desktop-only" },
  async ({ page }) => {
    await standInForWindow(page);
    await installVoices(page, undefined, { recordings: true });
    // The park alone on TV, which plays no recording of its own.
    await enter3D(page, {
      watching: "radio",
      commentary: "radio",
      announcers: { tv: "off", radio: "radio" },
    });
    await startGameIn3D(page);
    await page.getByRole("radio", { name: "TV" }).check({ force: true });
    await waitForPicture(page);
    await expect(page.getByTestId("radio-screen")).toHaveCount(0);
    await standIn(page, "leavePage");
    await expect(page.getByTestId("broadcast-popped-out")).toBeVisible();
  },
);

/** Names of the buttons over the picture that are cut off or too small to touch. */
const badButtons = (page: Page) =>
  page.getByTestId("broadcast-stage").evaluate((frame) => {
    const edge = frame.getBoundingClientRect();
    return [...frame.querySelectorAll("button")]
      .filter((button) => button.checkVisibility({ visibilityProperty: true }))
      .filter((button) => {
        const box = button.getBoundingClientRect();
        const inside =
          box.left >= edge.left - 1 &&
          box.right <= edge.right + 1 &&
          box.top >= edge.top - 1 &&
          box.bottom <= edge.bottom + 1;
        return !inside || box.width < 40 || box.height < 40;
      })
      .map((button) => button.ariaLabel ?? button.textContent);
  });

interface Opening {
  /** While true, the graphics card never finishes what it is given. */
  busy: boolean;
  words: string[];
  /** Moments with neither a picture nor word of one, and places where the page moved. */
  gaps: number;
  sizes: string[];
}

/** Watches the place of the picture from the inside, many times a second. */
const watchOpening = (page: Page) =>
  page.addInitScript(() => {
    const seen: Opening = { busy: true, words: [], gaps: 0, sizes: [] };
    Object.assign(window, { opening: seen });
    const { clientWaitSync } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.clientWaitSync = function (...args) {
      return seen.busy ? this.TIMEOUT_EXPIRED : clientWaitSync.apply(this, args);
    };
    let started = false;
    window.setInterval(() => {
      const loading = document.querySelector('[data-testid="broadcast-loading"]');
      if (loading) {
        started = true;
        const words = loading.querySelector('[role="status"]')!.textContent!;
        if (seen.words.at(-1) !== words) seen.words.push(words);
        const { x, y, width, height } = loading.getBoundingClientRect();
        const size = [x, y, width, height].map(Math.round).join();
        if (seen.sizes.at(-1) !== size) seen.sizes.push(size);
      } else if (started && document.querySelector('[data-picture="live"]')) started = false;
      else if (started) seen.gaps++;
    }, 20);
  });
const opening = (page: Page) =>
  page.evaluate(() => (window as unknown as { opening: Opening }).opening);
const setBusy = (page: Page, busy: boolean) =>
  page.evaluate((value) => {
    (window as unknown as { opening: Opening }).opening.busy = value;
  }, busy);

test(
  "says that the picture is on its way until there is one, also on the way back from Radio",
  { tag: "@desktop-only" },
  async ({ page }) => {
    await enter3D(page, { watching: "tv" });
    await watchOpening(page);
    // Slow code and slow files, one after the other.
    for (const slow of ["**/assets/broadcast/**", "**/broadcast/characters/**"])
      await page.route(slow, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.continue();
      });
    // That waits for the score, which comes with the picture.
    const started = startGameViaPlayBall(page);
    const loading = page.getByTestId("broadcast-loading");
    // Its first words can be gone before a busy machine looks, so the recorder above checks them.
    await expect(loading).toBeVisible({ timeout: 60_000 });
    await expect(loading).toContainText("Setting up the cameras…", { timeout: 60_000 });
    // The graphics are not done, so there is nothing to see yet.
    await page.waitForTimeout(1500);
    await expect(loading).toBeVisible();
    await expect(stage(page)).toHaveAttribute("data-ready", "false");
    await setBusy(page, false);
    await started;
    await expect(stage(page)).toHaveAttribute("data-picture", "live", { timeout: 60_000 });
    await expect(loading).toHaveCount(0);
    const words = [
      "Getting the broadcast ready…",
      "Opening the ballpark…",
      "Setting up the cameras…",
    ];
    const first = await opening(page);
    expect(first).toMatchObject({ gaps: 0, words });
    expect(first.sizes).toHaveLength(1);

    const picker = page.getByTestId("view-switcher");
    await picker.getByRole("radio", { name: "Radio", exact: true }).check({ force: true });
    await expect(page.getByTestId("field-view")).toBeVisible({ timeout: 60_000 });
    await expect(loading).toHaveCount(0);
    await picker.getByRole("radio", { name: "TV (3D)" }).check({ force: true });
    await expect(loading).toBeVisible({ timeout: 60_000 });
    await expect(stage(page)).toHaveAttribute("data-picture", "live", { timeout: 60_000 });
    expect(await opening(page)).toMatchObject({ gaps: 0, words: [...words, ...words.slice(1)] });
  },
);

test(
  "the loading picture stands where the game will be on a sideways phone",
  { tag: "@desktop-only" },
  async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await enter3D(page, { watching: "tv" });
    await watchOpening(page);
    await page.route("**/assets/broadcast/**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    const started = startGameViaPlayBall(page);
    await expect(page.getByTestId("broadcast-loading")).toBeVisible({ timeout: 60_000 });
    await setBusy(page, false);
    await started;
    await expect(stage(page)).toHaveAttribute("data-picture", "live", { timeout: 60_000 });
    const { gaps, sizes } = await opening(page);
    expect(gaps).toBe(0);
    expect(sizes).toHaveLength(1);
  },
);

const SMALL = [[320, 568], [360, 640], [390, 844], [568, 320], [740, 360]] as const; // prettier-ignore
for (const watching of ["seat", "eyes", "radio"] as const)
  test(
    `every control fits on small phones (${watching})`,
    { tag: "@desktop-only" },
    async ({ page }) => {
      await enter3D(page, { watching });
      await startGameIn3D(page);
      for (const [width, height] of SMALL) {
        await page.setViewportSize({ width, height });
        await expect.poll(() => badButtons(page), `${width} by ${height}`).toEqual([]);
        await expect(page.getByRole("button", { name: "Broadcast settings" })).toBeAttached();
      }
    },
  );

/** What the picture calls itself to a screen reader: only one view may own it. */
const picture = (page: Page) => stage(page).locator("canvas:not([hidden])");

test(
  "the eyes of a player or umpire can be picked, take decisions, and give way to a seat",
  { tag: "@desktop-only" },
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enter3D(page, { watching: "eyes" });
    await loadDecision(page);
    const decision = page.getByTestId("manager-decision-panel");
    await expect(decision).toBeVisible({ timeout: 60_000 });
    await decision.getByRole("button").last().dispatchEvent("click");
    // Shorter than the 10 seconds after which a decision goes away by itself.
    await expect(decision).toHaveCount(0, { timeout: 5_000 });

    await press(page, "Change person");
    const picker = page.getByTestId("eyes-picker");
    await picker.getByRole("button", { name: "Plate umpire" }).dispatchEvent("click");
    const people = picker.getByRole("combobox", { name: "Player or umpire" });
    await expect(people).toHaveValue("ump_plate");
    await people.selectOption({ index: 14 });
    await expect(picker).toContainText("You stay with this player");
    await press(page, "Close camera");
    await expect(picture(page)).toHaveAttribute("aria-label", /somebody's eyes/);

    await press(page, "Camera");
    const from = page.getByRole("group", { name: "Watch from" });
    await expect(from.getByRole("button", { name: "A player", pressed: true })).toBeVisible();
    await from.getByRole("button", { name: "A seat" }).dispatchEvent("click");
    await expect(page.getByTestId("seat-picker")).toBeVisible();
    await expect(picture(page)).toHaveAttribute("aria-label", /^Your view of the ballpark/);
    await expect(picture(page)).toHaveCSS("touch-action", "none");
  },
);

test(
  "the view through somebody's eyes says why it does not turn, and leads to a seat",
  { tag: "@desktop-only" },
  async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enter3D(page, { watching: "eyes" });
    await startGameIn3D(page);
    const why = page.getByTestId("eyes-locked");
    await expect(why).toBeEmpty();
    const finger = { pointerId: 1, isPrimary: true, button: 0, clientY: 300 };
    await picture(page).dispatchEvent("pointerdown", { ...finger, clientX: 120 });
    await picture(page).dispatchEvent("pointermove", { ...finger, clientX: 240 });
    await picture(page).dispatchEvent("pointerup", { ...finger, clientX: 240 });
    await expect(why).toContainText("To look around, take a seat");
    // It stays as long as somebody is on its button.
    const seat = page.getByRole("button", { name: "Take a seat" });
    await seat.focus();
    await testInfo.attach("why the view does not turn", {
      body: await page.screenshot(),
      contentType: "image/png",
    });
    await seat.dispatchEvent("click");
    await expect(page.getByTestId("seat-picker")).toBeVisible();
    await expect(picture(page)).toHaveAttribute("aria-label", /^Your view of the ballpark/);
  },
);

const SCREENS = { phone: [390, 844], sideways: [844, 390], desktop: [1280, 800] } as const;
for (const [screen, [width, height]] of Object.entries(SCREENS))
  test.describe(`A seat on ${screen}`, { tag: "@desktop-only" }, () => {
    test.use({ viewport: { width, height } });

    test("can be picked and changed, with the scorebug still there", async ({ page }) => {
      await enter3D(page, { watching: "seat" });
      await startGameIn3D(page);
      await press(page, "Change seat");
      const picker = page.getByTestId("seat-picker");
      await expect(picker.getByRole("combobox", { name: "Section" })).toBeVisible();
      await picker.getByRole("button", { name: "Upper deck" }).dispatchEvent("click");
      await expect(picker.getByRole("button", { name: "Upper deck" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await press(page, "Close camera");
      await press(page, "Big screen");
      await expect(page.getByRole("button", { name: "Big screen" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await expect(page.getByTestId("broadcast-scorebug")).toBeVisible();
    });
  });

test(
  "the binoculars fit above the actual camera sheet on a short fullscreen phone",
  { tag: "@desktop-only" },
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 640 });
    await enter3D(page, { watching: "seat" });
    await startGameIn3D(page);
    await press(page, "Full screen");
    await page.waitForFunction(() => document.fullscreenElement !== null);
    await press(page, "Change seat");
    const sheet = page.getByRole("region", { name: "Camera" });
    await expect(sheet).toBeVisible();
    for (let i = 0; i < 5; i++) await picture(page).dispatchEvent("keydown", { key: "+" });
    const glasses = page.getByTestId("binoculars");
    await expect(glasses).toBeVisible();

    const clearance = async () => {
      const opening = (await glasses.boundingBox())!;
      const panel = (await sheet.boundingBox())!;
      return Math.abs(opening.y + opening.height - panel.y);
    };
    await expect.poll(clearance).toBeLessThan(1);
    // A larger font raises the sheet without resizing the stage.
    const before = (await sheet.boundingBox())!;
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "20px";
    });
    await expect.poll(async () => (await sheet.boundingBox())!.y).toBeLessThan(before.y);
    await expect.poll(clearance).toBeLessThan(1);
    await press(page, "Close camera");
    await expect(glasses).toHaveCSS("bottom", "0px");
  },
);

test(
  "the seat's buttons stay clear of the score on a phone",
  { tag: "@desktop-only" },
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enter3D(page, { watching: "seat", muted: { booth: true } });
    await startGameIn3D(page);
    for (const full of [false, true]) {
      if (full) {
        await press(page, "Full screen");
        // The screen takes a moment, and what is measured before then is the page again.
        await page.waitForFunction(() => document.fullscreenElement !== null);
      }
      const bug = (await page.getByTestId("broadcast-scorebug").boundingBox())!;
      const seat = (await page.getByTestId("broadcast-seat").boundingBox())!;
      expect(seat.y, full ? "full screen" : "in the page").toBeGreaterThanOrEqual(
        bug.y + bug.height,
      );
    }
  },
);
