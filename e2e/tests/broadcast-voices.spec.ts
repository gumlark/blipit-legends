import { type BrowserContext, expect, type Locator, type Page, test } from "@playwright/test";

import {
  enter3D,
  fastForward,
  importTeamsFixture,
  openSettingsPage,
  resetAppState,
  SOFTWARE_3D,
  waitForPicture,
} from "../utils/helpers";
import {
  comeBack,
  floatPicture,
  installAppSwitching,
  installVoices,
  leaveForAnotherApp,
  lineOnAir,
  linesAskedWhileAway,
  type Recording,
  serveStudioVoices,
  skipDrawing,
  type Spoken,
  spokenLines,
  STUDIO_FILES,
  type StudioDownload,
  type StudioOptions,
  timesCut,
} from "../utils/helpers.voices";

/**
 * The announcers in a real game: who is talking, and that somebody always is. Nothing is drawn,
 * because these tests listen rather than look, and software drawing takes most of the time.
 */
test.use({
  viewport: { width: 1000, height: 600 },
  video: "off",
  launchOptions: SOFTWARE_3D,
});
test.describe.configure({ timeout: 480_000 });

/** Slow enough that a line is still being said when a test interrupts it. */
const UNHURRIED = 400;

const open3DNewGame = async (page: Page, settings: object = {}, pace?: number): Promise<void> => {
  await skipDrawing(page);
  await installVoices(page, pace);
  await installAppSwitching(page);
  await enter3D(page, { pacing: "brisk", ...settings });
  await resetAppState(page);
  await goToNewGame(page);
};

/** Imports the teams each time, because the fixture's are not listed after a reload. */
const goToNewGame = async (page: Page): Promise<void> => {
  await importTeamsFixture(page, "fixture-teams.json", { minTeams: 2 });
  await chooseMatchup(page);
};

const chooseMatchup = async (page: Page): Promise<void> => {
  await page.getByTestId("home-new-game-button").click();
  await page.getByTestId("seed-input").fill("booth");
  await expect(page.getByTestId("new-game-custom-home-team-select")).not.toHaveValue("", {
    timeout: 20_000,
  });
};

const playBall = async (page: Page): Promise<void> => {
  await page.getByTestId("play-ball-button").click();
  await waitForPicture(page);
};

const startGame = async (page: Page, settings?: object, pace?: number): Promise<void> => {
  await open3DNewGame(page, settings, pace);
  await playBall(page);
};

const openSettings = async (page: Page): Promise<Locator> => {
  const panel = page.getByTestId("broadcast-settings");
  if (!(await panel.isVisible())) {
    // The controls may fade out again before a slow machine gets to the click.
    await expect(async () => {
      // A slow click may have opened them all the same, and another would close them.
      if (await panel.isVisible()) return;
      await page.keyboard.press("Shift");
      const button = page.getByRole("button", { name: "Broadcast settings", exact: true });
      await button.click({ timeout: 2000 });
    }).toPass({ timeout: 30_000 });
  }
  await expect(panel).toBeVisible();
  return panel;
};

const openVoices = async (page: Page): Promise<Locator> => {
  await openSettings(page);
  return openSettingsPage(page, "Captions and voices");
};

const lineCount = async (page: Page): Promise<number> => (await spokenLines(page)).length;

/** Waits for `count` more lines by this voice, and returns everything said meanwhile. */
const hearMore = async (
  page: Page,
  count: number,
  by: Spoken["by"] = "device",
  first?: () => Promise<void>,
): Promise<Spoken[]> => {
  const from = await lineCount(page);
  // Counting starts before this, or a line that begins at once would be missed.
  await first?.();
  const since = async () => (await spokenLines(page)).slice(from);
  await expect(async () => {
    const heard = await since();
    // Says what was heard instead, which is the first question when this fails.
    const story = heard.map((line) => `${line.by} at ${Math.round(line.at / 1000)} s`).join(", ");
    expect(heard.filter((line) => line.by === by).length, `heard: ${story}`).toBeGreaterThanOrEqual(
      count,
    );
    // Between innings, or with calls dropped on a busy machine, a minute can pass without a line.
  }).toPass({ timeout: 120_000, intervals: [100] });
  return since();
};

/**
 * Interrupts a line that has only just begun and is long enough to be cut off. On a busy machine
 * it may be over all the same, and then this undoes the interruption and takes another line.
 */
const interruptLine = async (
  page: Page,
  interrupt: () => Promise<void>,
  undo: () => Promise<void>,
  tries = 3,
): Promise<string> => {
  const begun = new Set((await spokenLines(page)).map(({ text }) => text));
  let line: string | null = null;
  await expect
    .poll(
      async () => {
        line = await lineOnAir(page);
        return line !== null && !begun.has(line) && line.split(" ").length >= 8;
      },
      // Between innings there may be over a minute without a new long line.
      { timeout: 150_000, intervals: [50] },
    )
    .toBe(true);
  const cuts = await timesCut(page);
  await interrupt();
  await expect.poll(() => lineOnAir(page)).toBeNull();
  if (tries > 1 && (await timesCut(page)) === cuts) {
    await undo();
    return interruptLine(page, interrupt, undo, tries - 1);
  }
  expect(await timesCut(page), "the line should be cut off, not finished").toBe(cuts + 1);
  return line!;
};

/** By its key: the buttons fade out by themselves, on a busy machine sooner than a click lands. */
const pressPause = async (page: Page, shows: "Pause" | "Resume"): Promise<void> => {
  await page.keyboard.press("k");
  await expect(page.getByRole("button", { name: shows, exact: true })).toBeAttached();
};
const pause = (page: Page): Promise<void> => pressPause(page, "Resume");
const resume = (page: Page): Promise<void> => pressPause(page, "Pause");

/** Silent now, and for longer than the announcers usually leave between lines. */
const expectSilence = async (page: Page, forMs = 5000): Promise<void> => {
  await expect.poll(() => lineOnAir(page)).toBeNull();
  const before = await lineCount(page);
  await page.waitForTimeout(forMs);
  expect(await lineOnAir(page)).toBeNull();
  expect(await lineCount(page)).toBe(before);
};

/** Allows for a quiet stretch: the studio voices take over after a few lines, not seconds. */
const voiceInUse = async (panel: Locator, name: string): Promise<void> => {
  const voice = panel.getByTestId("broadcast-voices").locator("strong");
  await expect(async () => {
    // Without this, a stopped game and a slow voice look the same when this fails.
    const heard = (await spokenLines(panel.page())).map(
      (line) => `${line.by} at ${Math.round(line.at / 1000)} s`,
    );
    expect(await voice.textContent({ timeout: 2000 }), `heard: ${heard.join(", ")}`).toBe(name);
  }).toPass({ timeout: 150_000 });
};

const pressIn = (panel: Locator, name: string | RegExp): Promise<void> =>
  panel.getByRole("button", { name }).click();

const studioGame = async (
  page: Page,
  context: BrowserContext,
  options?: StudioOptions,
): Promise<{ download: StudioDownload; panel: Locator }> => {
  const download = await serveStudioVoices(context, options);
  await startGame(page, { pacing: "fast" });
  await hearMore(page, 1);
  return { download, panel: await openVoices(page) };
};

test.describe("Recorded announcers", { tag: "@desktop-only" }, () => {
  test("only a finished welcome advances Jim's take in the next game", async ({
    page,
    context,
  }) => {
    const walt = "a05fde681259";
    const waltAlternate = "e8d3300ef1ed";
    const jim = "5c0461ca4abb";
    const jimAlternate = "411518f990b6";
    // The game ID varies even with a fixed seed. Offer just this exchange from the real
    // manifest, including its actual alternates. The browser still fetches and decodes the MP3s.
    await context.route(/\/broadcast\/booth\/(manifest|starter)\.json$/, async (route) => {
      const response = await route.fetch();
      const list = (await response.json()) as {
        clips: Record<"play_by_play" | "color", Record<string, string>>;
      };
      const only = (lines: Record<string, string>, file: string) =>
        Object.fromEntries(Object.entries(lines).filter(([, stem]) => stem === file));
      const clips = {
        play_by_play: only(list.clips.play_by_play, walt),
        color: only(list.clips.color, jim),
      };
      await route.fulfill({ json: { ...list, clips } });
    });
    await skipDrawing(page);
    await installVoices(page, undefined, { recordings: true });
    await enter3D(page, { pacing: "realistic", captions: true });
    await resetAppState(page);
    await importTeamsFixture(page, "fixture-teams.json", { minTeams: 2 });

    // Go Home within the app. Reloading the document would reset both the rotation and the log.
    const heard = async () => (await spokenLines(page)).map((line) => line.recording ?? line.by);
    const expected: Recording[] = [];
    const welcome = async (setup: string, file: string, leaveEarly = false) => {
      await chooseMatchup(page);
      await playBall(page);
      const reply: Recording = { file };
      expected.push({ file: setup, end: "finished" }, reply);
      const caption = page.getByTestId("broadcast-caption");
      await expect(caption.locator("strong")).toHaveText("Jim", { timeout: 30_000 });
      await expect.poll(heard, { timeout: 5000 }).toEqual(expected);
      await expect(caption).toContainText(
        "Good to be here, Walt. I've got my scorecard, I've got my peanuts, I'm ready.",
      );
      if (leaveEarly) await pause(page);
      reply.end = leaveEarly ? "stopped" : "finished";
      await expect.poll(heard, { timeout: 10_000 }).toEqual(expected);
      await page.getByTestId("back-to-home-button").click();
      await expect(page.getByTestId("home-screen")).toBeVisible();
    };

    // Walt always finishes. Jim's interruption should only affect Jim's next take.
    await welcome(walt, jim, true);
    // The real voice falls back after 250 ms. Give it the two saved takes so the rotation
    // assertion doesn't depend on the preview server winning that race on a busy runner.
    await page.evaluate(
      async (takes) => {
        const cache = await caches.open("ballgame-broadcast-booth");
        await cache.addAll(takes.map((name) => `/broadcast/booth/${name}.mp3`));
      },
      [waltAlternate, jimAlternate],
    );
    await welcome(waltAlternate, jim);
    await welcome(walt, jimAlternate);
  });
});

test.describe("3D announcers, interrupted", { tag: "@desktop-only" }, () => {
  test("a pause holds the line, and resuming says it again", async ({ page }) => {
    await startGame(page, { pacing: "realistic" }, UNHURRIED);
    // The welcome: long, and the first pitch is far enough away not to talk over it.
    const held = await interruptLine(
      page,
      () => pause(page),
      () => resume(page),
    );
    await expectSilence(page);
    const resumed = await hearMore(page, 1, "device", () => resume(page));
    expect(resumed[0].text).toBe(held);
    await hearMore(page, 2);
  });

  test("leaving for another app holds the line, and coming back says it again", async ({
    page,
  }) => {
    await startGame(page, { pacing: "realistic" }, UNHURRIED);
    // The welcome: long, and the first pitch is far enough away not to talk over it.
    const held = await interruptLine(
      page,
      () => leaveForAnotherApp(page),
      () => comeBack(page),
    );
    const back = await hearMore(page, 1, "device", () => comeBack(page));
    expect(back[0].text).toBe(held);
    await hearMore(page, 1);
    // Longer away, the game has moved on, and so may the announcers. Twice, as one visit used to
    // be enough to silence them for good.
    for (let visit = 0; visit < 2; visit++) {
      await interruptLine(
        page,
        () => leaveForAnotherApp(page),
        () => comeBack(page),
      );
      await expectSilence(page);
      await comeBack(page);
      await hearMore(page, 2);
    }
    expect(await linesAskedWhileAway(page)).toBe(0);
  });

  test("a game paused before leaving stays paused, then talks again", async ({ page }) => {
    await startGame(page, {}, UNHURRIED);
    await interruptLine(
      page,
      () => pause(page),
      () => resume(page),
    );
    await leaveForAnotherApp(page);
    await page.waitForTimeout(1000);
    expect(await linesAskedWhileAway(page)).toBe(0);
    await comeBack(page);
    await expectSilence(page);
    await resume(page);
    await hearMore(page, 3);
  });

  test("switching between television, radio and off", async ({ page }) => {
    await startGame(page);
    await hearMore(page, 1);
    const panel = await openSettings(page);
    const announcers = panel.getByRole("combobox", { name: "Announcers" });
    await expect(announcers).toHaveValue("television");
    for (const style of ["radio", "television", "radio"]) {
      await announcers.selectOption(style);
      await hearMore(page, 2);
    }
    await announcers.selectOption("off");
    await expectSilence(page, 15_000);
    await announcers.selectOption("radio");
    await hearMore(page, 2);
    // The next game starts with what was chosen in this one.
    await goToNewGame(page);
    await playBall(page);
    await hearMore(page, 1);
    await openSettings(page);
    await expect(announcers).toHaveValue("radio");
  });

  test("going to Radio with the field and back brings the announcers back", async ({ page }) => {
    await startGame(page);
    await hearMore(page, 1);
    await page.getByRole("radio", { name: "Radio", exact: true }).click({ force: true });
    await expect(page.getByTestId("field-view")).toBeVisible({ timeout: 30_000 });
    await page.getByRole("radio", { name: /3D/ }).click({ force: true });
    await expect(page.getByTestId("field-view")).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByTestId("broadcast-stage").locator("canvas:not([hidden])")).toBeVisible({
      timeout: 120_000,
    });
    await waitForPicture(page);
    await hearMore(page, 2);
  });
});

test.describe("Studio voice download", { tag: "@desktop-only" }, () => {
  test("a download started on New Game carries on into the game", async ({ page, context }) => {
    const download = await serveStudioVoices(context);
    download.hold("am_michael.bin");
    await open3DNewGame(page);
    const setup = page.getByTestId("exhibition-setup-page").getByTestId("broadcast-voices");
    await expect(setup.getByRole("button", { name: /^Download/ })).toBeVisible();
    expect(download.requested).toEqual([]);
    await pressIn(setup, /^Download/);
    await expect(setup.getByRole("progressbar")).toBeVisible();
    await playBall(page);
    await hearMore(page, 1);
    const panel = await openVoices(page);
    await expect(panel.getByRole("progressbar", { name: "Studio voices download" })).toBeVisible();
    await voiceInUse(panel, "This device's voice");
    const before = await lineCount(page);
    download.release();
    await voiceInUse(panel, "Studio voices");
    // Five lines prove the voice, but how long five lines take depends on the game.
    expect((await lineCount(page)) - before).toBeLessThanOrEqual(12);
    await hearMore(page, 2, "studio");
    expect(download.requested).toEqual([...STUDIO_FILES]);
  });

  test("\u201cLater\u201d is remembered, and settings still offer the voices", async ({
    page,
    context,
  }) => {
    const download = await serveStudioVoices(context);
    await open3DNewGame(page);
    await pressIn(page.getByTestId("broadcast-voices"), "Later");
    await playBall(page);
    await hearMore(page, 1);
    await expect(page.getByTestId("voice-question")).toHaveCount(0);
    const panel = await openVoices(page);
    await expect(panel.getByRole("button", { name: /^Download \(/ })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Later" })).toHaveCount(0);
    await goToNewGame(page);
    await playBall(page);
    await hearMore(page, 1);
    await expect(page.getByTestId("voice-question")).toHaveCount(0);
    expect(download.requested).toEqual([]);
  });

  test("the device's voice talks until the studio voices are ready, once", async ({
    page,
    context,
  }) => {
    const { download, panel } = await studioGame(page, context);
    // Nobody has answered yet, so the game asks.
    await expect(page.getByTestId("voice-question")).toBeAttached();
    const from = await lineCount(page);
    await pressIn(panel, /^Download \(/);
    await hearMore(page, 3, "studio");
    await voiceInUse(panel, "Studio voices");
    const by = (await spokenLines(page)).slice(from).map((line) => line.by);
    // Both voices talked, and it changed hands a single time.
    expect(by.join(" ")).toMatch(/^device( device)*( studio)+$/);
    expect(download.requested).toEqual([...STUDIO_FILES]);
  });

  test("removing and downloading again during a game never silences the booth", async ({
    page,
    context,
  }) => {
    const { panel } = await studioGame(page, context);
    await pressIn(panel, /^Download \(/);
    await hearMore(page, 1, "studio");
    await pressIn(panel, "Remove studio voices");
    await hearMore(page, 2, "device");
    await voiceInUse(panel, "This device's voice");
    await pressIn(panel, /^Download \(/);
    await hearMore(page, 2, "studio");
    await voiceInUse(panel, "Studio voices");
  });

  test("voices downloaded before stay downloaded, and are removed between games", async ({
    page,
    context,
  }) => {
    const { download, panel } = await studioGame(page, context);
    await pressIn(panel, /^Download \(/);
    await hearMore(page, 1, "studio");
    await goToNewGame(page);
    const setup = page.getByTestId("broadcast-voices");
    await expect(setup).toContainText("Studio voices are downloaded");
    expect(download.requested).toEqual([...STUDIO_FILES]);
    await playBall(page);
    await hearMore(page, 1, "studio");
    await goToNewGame(page);
    await pressIn(setup, "Remove studio voices");
    await pressIn(setup, /^Download \(/);
    await expect(setup).toContainText("Studio voices are downloaded");
    expect(download.requested).toEqual([...STUDIO_FILES, ...STUDIO_FILES]);
    await playBall(page);
    await hearMore(page, 1, "studio");
  });

  test("a stopped download keeps what arrived", async ({ page, context }) => {
    const { download, panel } = await studioGame(page, context);
    download.hold("am_eric.bin");
    await pressIn(panel, /^Download \(/);
    await expect.poll(() => download.requested.at(-1)).toBe("am_eric.bin");
    await pressIn(panel, "Stop download");
    await expect(panel.getByRole("button", { name: /^Download \(/ })).toBeVisible();
    download.release();
    await hearMore(page, 1, "device");
    const before = download.requested.length;
    await pressIn(panel, /^Download \(/);
    await voiceInUse(panel, "Studio voices");
    expect(download.requested.slice(before)).toEqual(["am_eric.bin", "model.part0", "model.part1"]);
  });

  for (const how of ["missing", "damaged"] as const) {
    test(`a ${how} file is reported and can be tried again`, async ({ page, context }) => {
      const { download, panel } = await studioGame(page, context);
      download.breakFile("model.part0", how);
      await pressIn(panel, /^Download \(/);
      await expect(panel.getByRole("alert")).toContainText("The download stopped");
      await hearMore(page, 1, "device");
      download.repair();
      const before = download.requested.length;
      await pressIn(panel, "Try again");
      await hearMore(page, 1, "studio");
      expect(download.requested.slice(before)).toEqual(["model.part0", "model.part1"]);
    });
  }

  test("on New Game, a download can be stopped, and one that fails tried again", async ({
    page,
    context,
  }) => {
    const download = await serveStudioVoices(context);
    download.hold("am_eric.bin");
    await open3DNewGame(page);
    const setup = page.getByTestId("broadcast-voices");
    await pressIn(setup, /^Download/);
    await expect.poll(() => download.requested.at(-1)).toBe("am_eric.bin");
    await pressIn(setup, "Stop download");
    download.release();
    download.breakFile("model.part0", "missing");
    await pressIn(setup, /^Download/);
    await expect(setup.getByRole("alert")).toContainText("The download stopped");
    download.repair();
    await pressIn(setup, "Try again");
    await expect(setup).toContainText("Studio voices are downloaded");
  });

  test("a device too slow for the studio voices keeps its own, and remembers", async ({
    page,
    context,
  }) => {
    // A device is judged after 24 clips, which takes about five minutes of play.
    await fastForward(page, 4);
    const { panel } = await studioGame(page, context, { effort: 1.5 });
    await pressIn(panel, /^Download \(/);
    const tooSlow = "This device is too slow for the studio voices.";
    await expect(panel).toContainText(tooSlow, { timeout: 180_000 });
    const said = await hearMore(page, 2, "device");
    expect(said.every((line) => line.by === "device")).toBe(true);
    await goToNewGame(page);
    await playBall(page);
    const again = await openVoices(page);
    await expect(again).toContainText(tooSlow);
    await hearMore(page, 2, "device");
    expect((await spokenLines(page)).some((line) => line.by === "studio")).toBe(false);
    // Removing them is how a player asks for another try.
    await pressIn(again, "Remove studio voices");
    await expect(again).not.toContainText(tooSlow);
    await hearMore(page, 1, "device");
  });

  test("voices that cannot start leave the device's voice talking", async ({ page, context }) => {
    const { panel } = await studioGame(page, context, { starts: "crashes" });
    await pressIn(panel, /^Download \(/);
    await expect(panel).toContainText("The voice model could not start on this device.", {
      timeout: 60_000,
    });
    await voiceInUse(panel, "This device's voice");
    await hearMore(page, 3, "device");
  });

  test("voices that stop working during the game hand back to the device's voice", async ({
    page,
    context,
  }) => {
    const { panel } = await studioGame(page, context, { clipsBeforeCrash: 8 });
    await pressIn(panel, /^Download \(/);
    await hearMore(page, 1, "studio");
    await expect(panel).toContainText("The voice model stopped unexpectedly.", {
      timeout: 120_000,
    });
    await voiceInUse(panel, "This device's voice");
    await hearMore(page, 3, "device");
  });

  test("voices that never finish loading leave the device's voice talking", async ({
    page,
    context,
  }) => {
    const { panel } = await studioGame(page, context, { starts: "never" });
    await pressIn(panel, /^Download \(/);
    await expect(panel.getByTestId("broadcast-voices")).toContainText("are downloaded");
    await hearMore(page, 5, "device");
    await voiceInUse(panel, "This device's voice");
  });

  test("studio voices fall silent for a pause, and talk on in a floating window", async ({
    page,
    context,
  }) => {
    const { panel } = await studioGame(page, context, { secondsPerCharacter: 0.06 });
    await pressIn(panel, /^Download \(/);
    // More than once, as a pause may happen to land at the very end of a clip.
    for (let time = 0; time < 3; time++) {
      await hearMore(page, 1, "studio");
      await pause(page);
      await expect.poll(() => lineOnAir(page), { timeout: 700, intervals: [100] }).toBeNull();
      await expectSilence(page, 2000);
      await resume(page);
    }
    await hearMore(page, 2, "studio");
    await floatPicture(page);
    await leaveForAnotherApp(page);
    // Unlike the device's voice, which browsers cut off behind another app.
    await hearMore(page, 2, "studio");
    await comeBack(page);
    await hearMore(page, 2, "studio");
  });

  test("waiting for Wi-Fi is offered only where the browser can tell", async ({
    page,
    context,
  }) => {
    const download = await serveStudioVoices(context);
    await page.addInitScript(() => {
      const connection = Object.assign(new EventTarget(), { type: "cellular", saveData: false });
      Object.defineProperty(navigator, "connection", { value: connection });
    });
    await open3DNewGame(page);
    const setup = page.getByTestId("broadcast-voices");
    await pressIn(setup, /When I.m on Wi-Fi/);
    await expect(setup.getByRole("status")).toContainText("when you\u2019re on Wi-Fi");
    await page.waitForTimeout(1000);
    expect(download.requested).toEqual([]);
    const connect = (type: string) =>
      page.evaluate((now) => {
        const { connection } = navigator as unknown as { connection: EventTarget };
        Object.assign(connection, { type: now }).dispatchEvent(new Event("change"));
      }, type);
    download.hold("am_eric.bin");
    await connect("wifi");
    await expect(setup.getByRole("progressbar")).toBeVisible();
    await connect("cellular");
    await expect(setup.getByRole("status")).toContainText("when you\u2019re on Wi-Fi");
    const onWifi = download.requested.length;
    download.release();
    await page.waitForTimeout(1000);
    expect(download.requested.length, "files asked for on mobile data").toBe(onWifi);
    await connect("wifi");
    await expect(setup).toContainText("Studio voices are downloaded");
  });

  test("waiting for Wi-Fi is not offered where the browser cannot tell", async ({
    page,
    context,
  }) => {
    await serveStudioVoices(context);
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "connection", { value: undefined }),
    );
    await open3DNewGame(page);
    const setup = page.getByTestId("broadcast-voices");
    await expect(setup.getByRole("button", { name: /^Download/ })).toBeVisible();
    await expect(setup.getByRole("button", { name: /Wi-Fi/ })).toHaveCount(0);
  });
});
