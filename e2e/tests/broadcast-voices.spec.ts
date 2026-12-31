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
  resumedRecordings,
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
 * The announcers in a real game: who is talking and when the booth stays quiet. Nothing is drawn,
 * because these tests listen rather than look, and software drawing takes most of the time.
 */
test.use({
  viewport: { width: 1000, height: 600 },
  video: "off",
  launchOptions: SOFTWARE_3D,
});
test.describe.configure({ timeout: 480_000 });

const open3DNewGame = async (
  page: Page,
  settings: object = {},
  recordings = false,
): Promise<void> => {
  await skipDrawing(page);
  await installVoices(page, undefined, { recordings });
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

const startGame = async (page: Page, settings?: object, recordings = true): Promise<void> => {
  await open3DNewGame(page, settings, recordings);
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
  by: Spoken["by"] = "recorded",
): Promise<Spoken[]> => {
  const from = await lineCount(page);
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
 * Interrupts a recording that has only just begun. On a busy machine
 * it may be over all the same, and then this undoes the interruption and takes another line.
 */
const interruptLine = async (
  page: Page,
  interrupt: () => Promise<void>,
  undo: () => Promise<void>,
  tries = 3,
): Promise<string> => {
  const begun = new Set((await spokenLines(page)).map(({ recording }) => recording?.file));
  let line: string | null = null;
  await expect
    .poll(
      async () => {
        line = await lineOnAir(page);
        return line !== null && !begun.has(line) && /^[a-f0-9]{12}$/.test(line);
      },
      // Between innings there may be over a minute without a new long line.
      { timeout: 150_000, intervals: [50] },
    )
    .toBe(true);
  // Let the audio clock advance so a resume has a nonzero offset.
  await page.waitForTimeout(120);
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

const expectQuietBooth = async (page: Page) => {
  await expectSilence(page, 2000);
  expect((await spokenLines(page)).map(({ by }) => by)).not.toContain("device");
};

const studioGame = async (
  page: Page,
  context: BrowserContext,
  options?: StudioOptions,
): Promise<{ download: StudioDownload; panel: Locator }> => {
  const download = await serveStudioVoices(context, options);
  await startGame(page, { pacing: "fast" }, false);
  await expectQuietBooth(page);
  return { download, panel: await openVoices(page) };
};

test.describe("Recorded announcers", { tag: "@desktop-only" }, () => {
  test("only a finished welcome advances Jim's take in the next game", async ({
    page,
    context,
  }) => {
    const walt = "a05fde681259";
    const waltAlternate = "e8d3300ef1ed";
    const waltThird = "1d1243a3e1e1";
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
    // The real voice falls back after 250 ms. Give it the saved alternates so the rotation
    // assertion doesn't depend on the preview server winning that race on a busy runner.
    await page.evaluate(
      async (takes) => {
        const cache = await caches.open("ballgame-broadcast-booth");
        await cache.addAll(takes.map((name) => `/broadcast/booth/${name}.mp3`));
      },
      [waltAlternate, waltThird, jimAlternate],
    );
    await welcome(waltAlternate, jim);
    await welcome(waltThird, jimAlternate);
  });
});

test.describe("3D announcers, interrupted", { tag: "@desktop-only" }, () => {
  test("a pause holds the recording, and resuming continues the same take", async ({ page }) => {
    await startGame(page, { pacing: "realistic" });
    // The welcome: long, and the first pitch is far enough away not to talk over it.
    const held = await interruptLine(
      page,
      () => pause(page),
      () => resume(page),
    );
    await expectSilence(page);
    await resume(page);
    await expect.poll(async () => (await resumedRecordings(page)).at(-1)).toBe(held);
    await hearMore(page, 2);
  });

  test("recorded voices keep playing behind another app and after returning", async ({ page }) => {
    await startGame(page);
    await hearMore(page, 1);
    for (let visit = 0; visit < 2; visit++) {
      await leaveForAnotherApp(page);
      await hearMore(page, 1);
      await comeBack(page);
      await hearMore(page, 2);
    }
    expect(await linesAskedWhileAway(page)).toBe(0);
  });

  test("a game paused before leaving stays paused, then talks again", async ({ page }) => {
    await startGame(page);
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

  test("BlipIt Broadcast replaces the old TV choice, can be silenced and stays on for the next game", async ({
    page,
  }) => {
    await startGame(page, {
      commentary: "television",
      announcers: { tv: "television", radio: "radio" },
    });
    await hearMore(page, 1);
    const panel = await openSettings(page);
    const announcers = panel.getByRole("combobox", { name: "Announcers" });
    await expect(announcers.locator("option")).toHaveText(["BlipIt Broadcast", "Off"]);
    await expect(announcers.locator("option:checked")).toHaveText("BlipIt Broadcast");
    await hearMore(page, 2);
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

  test("the same recorded booth continues on Radio with the field and back on TV", async ({
    page,
  }) => {
    await startGame(page);
    await hearMore(page, 1);
    await page.getByRole("radio", { name: "Radio", exact: true }).click({ force: true });
    await expect(page.getByTestId("field-view")).toBeVisible({ timeout: 30_000 });
    // The shared page fixture starts with the Radio announcement master muted.
    await openSettings(page);
    const volumes = await openSettingsPage(page, "All volumes");
    await volumes.getByRole("button", { name: "Unmute announcements and PA" }).click();
    await page.getByRole("button", { name: "Close broadcast settings" }).click();
    await hearMore(page, 2);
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
    await expectQuietBooth(page);
    const panel = await openVoices(page);
    await expect(panel.getByRole("progressbar", { name: "Studio voices download" })).toBeVisible();
    await voiceInUse(panel, "No voice available");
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
    await expectQuietBooth(page);
    await expect(page.getByTestId("voice-question")).toHaveCount(0);
    const panel = await openVoices(page);
    await expect(panel.getByRole("button", { name: /^Download \(/ })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Later" })).toHaveCount(0);
    await goToNewGame(page);
    await playBall(page);
    await expectQuietBooth(page);
    await expect(page.getByTestId("voice-question")).toHaveCount(0);
    expect(download.requested).toEqual([]);
  });

  test("only the studio voices speak once ready", async ({ page, context }) => {
    const { download, panel } = await studioGame(page, context);
    // Nobody has answered yet, so the game asks.
    await expect(page.getByTestId("voice-question")).toBeAttached();
    const from = await lineCount(page);
    await pressIn(panel, /^Download \(/);
    await hearMore(page, 3, "studio");
    await voiceInUse(panel, "Studio voices");
    const by = (await spokenLines(page)).slice(from).map((line) => line.by);
    expect(new Set(by)).toEqual(new Set(["studio"]));
    expect(download.requested).toEqual([...STUDIO_FILES]);
  });

  test("removing the studio voices silences the booth until downloaded again", async ({
    page,
    context,
  }) => {
    const { panel } = await studioGame(page, context);
    await pressIn(panel, /^Download \(/);
    await hearMore(page, 1, "studio");
    await pressIn(panel, "Remove studio voices");
    await expectQuietBooth(page);
    await voiceInUse(panel, "No voice available");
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
    await expectQuietBooth(page);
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
      await expectQuietBooth(page);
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

  test("a slow device remembers to stay silent after the studio trial", async ({
    page,
    context,
  }) => {
    // A device is judged after 24 clips, which takes about five minutes of play.
    await fastForward(page, 4);
    const { panel } = await studioGame(page, context, { effort: 1.5 });
    await pressIn(panel, /^Download \(/);
    const tooSlow = "This device is too slow for the studio voices.";
    await expect(panel).toContainText(tooSlow, { timeout: 180_000 });
    await expectQuietBooth(page);
    await goToNewGame(page);
    await playBall(page);
    const again = await openVoices(page);
    await expect(again).toContainText(tooSlow);
    await expectQuietBooth(page);
    expect((await spokenLines(page)).some((line) => line.by === "studio")).toBe(false);
    // Removing them is how a player asks for another try.
    await pressIn(again, "Remove studio voices");
    await expect(again).not.toContainText(tooSlow);
    await expectQuietBooth(page);
  });

  test("voices that cannot start leave the booth quiet", async ({ page, context }) => {
    const { panel } = await studioGame(page, context, { starts: "crashes" });
    await pressIn(panel, /^Download \(/);
    await expect(panel).toContainText("The voice model could not start on this device.", {
      timeout: 60_000,
    });
    await voiceInUse(panel, "No voice available");
    await expectQuietBooth(page);
  });

  test("voices that stop working during the game leave the booth quiet", async ({
    page,
    context,
  }) => {
    const { panel } = await studioGame(page, context, { clipsBeforeCrash: 8 });
    await pressIn(panel, /^Download \(/);
    await hearMore(page, 1, "studio");
    await expect(panel).toContainText("The voice model stopped unexpectedly.", {
      timeout: 120_000,
    });
    await voiceInUse(panel, "No voice available");
    await expectQuietBooth(page);
  });

  test("voices that never finish loading leave the booth quiet", async ({ page, context }) => {
    const { panel } = await studioGame(page, context, { starts: "never" });
    await pressIn(panel, /^Download \(/);
    await expect(panel.getByTestId("broadcast-voices")).toContainText("are downloaded");
    await expectQuietBooth(page);
    await voiceInUse(panel, "No voice available");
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
