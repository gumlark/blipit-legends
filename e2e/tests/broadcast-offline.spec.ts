import { type BrowserContext, expect, type Locator, type Page } from "@playwright/test";

import {
  enter3D,
  fastForward,
  importTeamsFixture,
  loadFixture,
  loadLocalSaveByName,
  openSettingsPage,
  pauseGame,
  preferClassic,
  resetAppState,
  seedSaveFixture,
  setFixturePacing,
  SOFTWARE_3D,
  waitForLogLines,
  waitForPicture as picture,
} from "../utils/helpers";
import { type Cable, test } from "../utils/helpers.network";
import {
  installVoices,
  serveStudioVoices,
  skipDrawing,
  spokenLines,
  STUDIO_FILES,
} from "../utils/helpers.voices";

/**
 * What 3D downloads, when, and whether it is enough. Offline here means that the browser has no
 * network at all, for the page and for the service worker.
 */
test.use({
  viewport: { width: 1000, height: 760 },
  video: "off",
  launchOptions: SOFTWARE_3D,
});
test.describe.configure({ timeout: 180_000 });

const SAVED = "3D is saved on this device and works offline.";

/** All broadcast assets, including the shared Radio sound library. */
const FOR_3D = /^\/(assets\/)?broadcast\/|\.worker-/;
// Radio uses stadium clips and looks up the lists of voices. It must not
// download TV code, graphics, optional voice packs or muted commentary clips.
const sharedRadioSound = (path: string) =>
  /^\/broadcast\/(?:audio\/[a-z0-9_]+\.mp3|(?:voices|booth)\/manifest\.json|booth\/starter\.json)$/.test(
    path,
  );
// The Radio background ticker worker is shared with Classic and is not 3D code. The play planner is
// for 3D, and Classic downloads it on purpose: whoever switches then has it at once.
const sharedRadioAsset = (path: string) =>
  sharedRadioSound(path) ||
  /^\/assets\/(?:ticker|planPlays)\.worker-[^.]+\.js(?:\.map)?$/.test(path);
/** The list of what a download holds. */
const LIST = "/broadcast/offline.json";

/** Asked for in case there is something newer. Offline, the saved copy answers instead. */
const NEWER = [LIST, "/broadcast/voices/manifest.json"];

/** Every request for something only 3D needs, whoever makes it. */
const watch3DRequests = (context: BrowserContext): string[] => {
  const seen: string[] = [];
  context.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (FOR_3D.test(pathname)) seen.push(pathname);
  });
  return seen;
};

/** Requests for 3D that the saved copy could not answer. Listen once the old page is gone. */
const watchMissing = (page: Page): string[] => {
  const missing: string[] = [];
  const note = (url: string) => {
    const { pathname } = new URL(url);
    if (FOR_3D.test(pathname) && !NEWER.includes(pathname)) missing.push(pathname);
  };
  page.on("requestfailed", (request) => note(request.url()));
  page.on("response", (response) => response.status() >= 400 && note(response.url()));
  return missing;
};

/** How every opening of the broadcast greets the audience. */
const WELCOME =
  /welcome to the ballpark|it is time for baseball|glad you could join us|Walt Brannigan/i;

const prepare = async (page: Page, view?: "broadcast", speed = "150"): Promise<void> => {
  await skipDrawing(page);
  if (view) await enter3D(page, { pacing: "fast" });
  await page.addInitScript((value) => localStorage.setItem("speed", value), speed);
  await resetAppState(page);
  if (!view) await preferClassic(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
};

const playBall = async (page: Page): Promise<void> => {
  await page.getByTestId("home-new-game-button").click();
  await page.getByTestId("seed-input").fill("offline");
  await expect(page.getByTestId("new-game-custom-home-team-select")).not.toHaveValue("", {
    timeout: 20_000,
  });
  await page.getByTestId("play-ball-button").click();
};

const startGame = async (page: Page): Promise<void> => {
  await importTeamsFixture(page, "fixture-teams.json", { minTeams: 2 });
  await playBall(page);
};

/** A click, not a check: offline, the choice is back on Classic before a check could see it. */
const choose3D = async (page: Page): Promise<void> => {
  await page.getByRole("radio", { name: /3D/ }).click({ force: true });
  if (await page.evaluate(() => navigator.onLine)) {
    // The stage exists on Radio too. The actual picture must replace the field.
    await expect(page.getByTestId("field-view")).toHaveCount(0, { timeout: 120_000 });
    await expect(page.getByTestId("broadcast-stage").locator("canvas:not([hidden])")).toBeVisible({
      timeout: 120_000,
    });
  }
};

const openSettings = async (page: Page): Promise<Locator> => {
  // The controls may fade out again before a slow machine gets to the click.
  const settings = page.getByTestId("broadcast-settings");
  await expect(async () => {
    // A slow click may have opened them all the same, and another would close them.
    if (await settings.isVisible()) return;
    await page.keyboard.press("Shift");
    const button = page.getByRole("button", { name: "Broadcast settings", exact: true });
    await button.click({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  return settings;
};

const openPictureQuality = async (page: Page): Promise<Locator> => {
  await openSettings(page);
  return openSettingsPage(page, "Picture quality");
};

/** Cuts the connection. `setOffline` is what tells the page about it, as a real browser would. */
const goOffline = async (page: Page, context: BrowserContext, cable: Cable): Promise<void> => {
  await cable.unplug();
  await context.setOffline(true);
  const reachable = await page.evaluate(() =>
    Promise.all(
      // One the service worker passes on, and one it fetches itself.
      ["/robots.txt", "/broadcast/audio/not-a-sound.mp3"].map((url) =>
        fetch(url, { cache: "no-store" }).then(
          () => true,
          () => false,
        ),
      ),
    ),
  );
  expect(reachable, "the network should be gone").toEqual([false, false]);
};

const goOnline = async (context: BrowserContext, cable: Cable): Promise<void> => {
  await cable.plugIn();
  await context.setOffline(false);
};

test.describe("3D offline", { tag: "@desktop-only" }, () => {
  test("a visitor who stays in Classic downloads nothing for 3D but the play planner", async ({
    page,
    context,
  }) => {
    const requests = watch3DRequests(context);
    await prepare(page);
    await startGame(page);
    await expect(page.getByTestId("field-view")).toBeVisible();
    // The app looks for updates of a saved 3D fifteen seconds after it opens.
    await page.waitForTimeout(18_000);
    await waitForLogLines(page, 3);
    expect(requests.filter((path) => !sharedRadioAsset(path))).toEqual([]);
    // Radio shares the worker's caches with TV. Check every entry, even outside /broadcast/.
    const stores = await page.evaluate(async () =>
      Promise.all(
        (await caches.keys()).map(async (name) => {
          const store = await caches.open(name);
          const paths = (await store.keys()).map(({ url }) => new URL(url).pathname);
          return { name, paths };
        }),
      ),
    );
    for (const { name, paths } of stores) {
      if (!name.includes("broadcast")) continue;
      expect([
        "ballgame-broadcast-booth",
        "ballgame-broadcast-media",
        "ballgame-broadcast-code",
      ]).toContain(name);
      expect(
        paths.filter((path) => !sharedRadioAsset(path)),
        name,
      ).toEqual([]);
    }
    const kept = stores.flatMap(({ paths }) => paths);
    expect(kept).toContain("/index.html");
    expect(kept.filter((file) => FOR_3D.test(file) && !sharedRadioAsset(file))).toEqual([]);
    // The same watcher does see 3D once it is asked for.
    await choose3D(page);
    await picture(page);
    expect(requests.filter((path) => !sharedRadioAsset(path))).not.toEqual([]);
  });

  test("after one visit, a game opens and plays in 3D offline", async ({
    page,
    context,
    cable,
  }) => {
    // Any route turns off the browser's own cache, which could hide a file that was not saved.
    await context.route("**/no-such-file", (route) => route.continue());
    await prepare(page, "broadcast");
    await startGame(page);
    await picture(page);
    const settings = await openPictureQuality(page);
    await expect(settings).toContainText(SAVED, { timeout: 60_000 });

    await goOffline(page, context, cable);
    await page.goto("/");
    const missing = watchMissing(page);
    await startGame(page);
    await picture(page);
    await waitForLogLines(page, 4, 90_000);
    await expect(await openPictureQuality(page)).toContainText(SAVED);
    expect(missing).toEqual([]);
  });

  test("a saved game opens in 3D offline", async ({ page, context, cable }) => {
    await prepare(page, "broadcast");
    await startGame(page);
    await picture(page);
    await expect(await openPictureQuality(page)).toContainText(SAVED, { timeout: 60_000 });
    const saveName = await seedSaveFixture(page, "mid-game-with-rbi.json");
    await goOffline(page, context, cable);
    const missing = watchMissing(page);
    await loadLocalSaveByName(page, saveName);
    await picture(page);
    await expect(page.getByTestId("bug-inning")).toHaveText("5");
    await waitForLogLines(page, 3, 90_000);
    expect(missing).toEqual([]);
  });

  test("a download that is cut off can be finished later", async ({ page, context, cable }) => {
    let cut = true;
    await context.route("**/broadcast/audio/**", (route) =>
      cut ? route.abort("connectionreset") : route.continue(),
    );
    await prepare(page, "broadcast");
    await startGame(page);
    await picture(page);
    const settings = await openPictureQuality(page);
    await expect(settings.getByRole("alert")).toContainText("3D could not be saved", {
      timeout: 60_000,
    });
    await expect(settings).not.toContainText(SAVED);
    cut = false;
    await settings.getByRole("button", { name: "Try again" }).click();
    await expect(settings).toContainText(SAVED, { timeout: 60_000 });
    await goOffline(page, context, cable);
    await page.goto("/");
    await startGame(page);
    await picture(page);
  });

  for (const [missing, prefix] of [
    ["3D itself", "/assets/broadcast/"],
    ["the players and ballpark", "/broadcast/"],
  ]) {
    test(`when ${missing} cannot be downloaded, the game plays in Classic and says why`, async ({
      page,
      context,
    }) => {
      let cut = true;
      await context.route(
        ({ pathname }) => pathname.startsWith(prefix) && pathname !== LIST,
        (route) => (cut ? route.abort("connectionreset") : route.continue()),
      );
      await prepare(page, "broadcast");
      await startGame(page);
      await expect(page.getByTestId("broadcast-unavailable")).toContainText("3D didn't download", {
        timeout: 30_000,
      });
      await expect(page.getByTestId("field-view")).toBeVisible();
      await waitForLogLines(page, 3);
      cut = false;
      // Trying again shows that something is coming, however slow it is.
      await context.route("**/broadcast/characters/**", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        await route.continue();
      });
      await page.getByRole("radio", { name: /3D/ }).click({ force: true });
      await expect(page.getByTestId("broadcast-loading")).toBeVisible({ timeout: 60_000 });
      await choose3D(page);
      await picture(page);
      await expect(page.getByTestId("broadcast-stage")).toHaveAttribute("data-picture", "live", {
        timeout: 60_000,
      });
      await expect(page.getByTestId("broadcast-loading")).toHaveCount(0);
    });
  }

  test("downloaded studio voices speak offline too", async ({ page, context, cable }) => {
    const download = await serveStudioVoices(context);
    await installVoices(page);
    await prepare(page, "broadcast");
    await startGame(page);
    await picture(page);
    const settings = await openSettings(page);
    await openSettingsPage(page, "Captions and voices");
    await settings.getByRole("button", { name: /^Download \(/ }).click();
    await expect(settings).toContainText("Studio voices are downloaded");
    await openSettingsPage(page, "Picture quality");
    await expect(settings).toContainText(SAVED, { timeout: 60_000 });
    download.disconnect();
    await goOffline(page, context, cable);
    await page.goto("/");
    await startGame(page);
    await picture(page);
    await expect
      .poll(async () => (await spokenLines(page)).filter(({ by }) => by === "studio").length, {
        timeout: 60_000,
      })
      .toBeGreaterThan(1);
    expect(download.requested).toEqual([...STUDIO_FILES]);
  });

  test("the recorded announcers do the talking, and still do offline", async ({
    page,
    context,
    cable,
  }) => {
    test.setTimeout(480_000);
    // They save themselves once twelve lines were heard, one small file at a time.
    await fastForward(page, 6);
    await installVoices(page, undefined, { recordings: true });
    await prepare(page, "broadcast");
    await startGame(page);
    await picture(page);
    const { clips, names } = await page.evaluate(() =>
      fetch("/broadcast/booth/manifest.json").then(
        (list) =>
          list.json() as Promise<{
            clips: Record<string, Record<string, string>>;
            names: string[];
          }>,
      ),
    );
    // Names, great catches and the like are saved only once they are said.
    const files = new Set(Object.values(clips).flatMap((lines) => Object.values(lines)));
    names.forEach((name) => files.delete(name));
    expect(files.size).toBeGreaterThan(400);
    const unsaved = () =>
      page.evaluate(
        async (wanted) => {
          const store = await caches.open("ballgame-broadcast-booth");
          const urls = new Set((await store.keys()).map(({ url }) => new URL(url).pathname));
          return wanted.filter((name) => !urls.has(`/broadcast/booth/${name}.mp3`)).length;
        },
        [...files],
      );
    await expect.poll(unsaved, { timeout: 330_000, intervals: [2000] }).toBe(0);
    expect(new Set((await spokenLines(page)).map(({ by }) => by))).toEqual(new Set(["recorded"]));

    await goOffline(page, context, cable);
    await page.goto("/");
    const missing = watchMissing(page);
    await startGame(page);
    await picture(page);
    const heard = async () => (await spokenLines(page)).map(({ by }) => by);
    await expect.poll(async () => (await heard()).length, { timeout: 60_000 }).toBeGreaterThan(5);
    expect(new Set(await heard())).toEqual(new Set(["recorded"]));
    expect(missing).toEqual([]);
  });

  /** 3D was never opened on this device, so there is nothing to open it from. */
  const expectClassicWithMessage = async (page: Page): Promise<void> => {
    await expect(page.getByTestId("field-view")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("broadcast-unavailable")).toContainText(
      "You're offline and 3D isn't saved",
      { timeout: 120_000 },
    );
    // The player's choice is kept for when there is a connection again.
    expect(await page.evaluate(() => localStorage.getItem("gameView"))).toBe('"broadcast"');
    await waitForLogLines(page, 3);
  };

  test("opened offline for the first time, the game plays in Classic and says why", async ({
    page,
    context,
    cable,
  }) => {
    await prepare(page, "broadcast");
    // The fixture navigates twice and writes to IndexedDB between loads. Finish setup
    // before disconnecting so the offline visit opens once with both teams in place.
    await importTeamsFixture(page, "fixture-teams.json", { minTeams: 2 });
    await goOffline(page, context, cable);
    const home = await page.goto("/");
    expect(home?.fromServiceWorker()).toBe(true);
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 15_000 });
    await playBall(page);
    await expectClassicWithMessage(page);
    await goOnline(context, cable);
    await choose3D(page);
    await picture(page);
  });

  test("choosing 3D offline for the first time during a game keeps the game", async ({
    page,
    context,
    cable,
  }) => {
    await prepare(page);
    await startGame(page);
    await expect(page.getByTestId("field-view")).toBeVisible();
    await waitForLogLines(page, 3);
    const log = page.getByTestId("play-by-play-log").locator("[data-log-index]");
    const firstLine = page.getByTestId("play-by-play-log").locator('[data-log-index="0"]');
    const opening = await firstLine.textContent();
    const lines = await log.count();
    await goOffline(page, context, cable);
    await choose3D(page);
    await expectClassicWithMessage(page);
    await waitForLogLines(page, lines + 3);
    await expect(firstLine).toHaveText(opening!);
    await goOnline(context, cable);
    await choose3D(page);
    await picture(page);
  });
});

test.describe("Saved games in 3D", { tag: "@desktop-only" }, () => {
  test("a saved game opens where it was left, and plays on", async ({ page }) => {
    await installVoices(page, undefined, { recordings: true });
    // Set the legacy delay once. Both views then share a live, audible broadcast pace.
    await prepare(page, undefined, "1200");
    await setFixturePacing(page, "fast");
    await loadFixture(page, "mid-game-with-rbi.json");
    await pauseGame(page);
    // A switch during a play intentionally waits for its ruling, even while paused.
    // Finish only that play before taking the exact count across to TV.
    const finish = page.getByRole("button", { name: "Skip to the end of this play" });
    if (await finish.isEnabled()) await finish.click();
    await expect(finish).toBeDisabled();
    const oldCount = page.getByRole("status", { name: /^Count:/ });
    const [balls, strikes, outs] = (await oldCount.isVisible())
      ? (await oldCount.getAttribute("aria-label"))!.match(/\d/g)!
      : [
          ...(await page.getByTestId("bug-count").innerText()).split("-"),
          (await page.getByTestId("bug-outs").getAttribute("data-outs"))!,
        ];
    const saidInClassic = (await spokenLines(page)).length;
    await choose3D(page);
    await picture(page);
    const bug = page.getByTestId("broadcast-scorebug");
    await expect(bug.getByTestId("bug-inning")).toHaveText("5");
    await expect(bug.getByTestId("bug-score-0")).toHaveText("3");
    await expect(bug.getByTestId("bug-score-1")).toHaveText("2");
    await expect(bug.getByTestId("bug-count")).toHaveText(`${balls}-${strikes}`);
    await expect(bug.getByTestId("bug-outs")).toHaveAttribute("data-outs", outs);
    // Joined in the fifth inning, nobody welcomes the audience to the ballpark.
    await page.getByRole("button", { name: "Resume", exact: true }).click();
    await expect
      .poll(async () => (await spokenLines(page)).length, { timeout: 60_000 })
      .toBeGreaterThan(saidInClassic + 2);
    // Recorded lines identify the played file, including any alternate take.
    const response = await page.request.get("/broadcast/booth/manifest.json");
    const list = (await response.json()) as {
      clips: Record<string, Record<string, string>>;
      alternates?: Record<string, Record<string, string[]>>;
    };
    const welcomes = new Set<string>();
    for (const [speaker, lines] of Object.entries(list.clips)) {
      for (const [words, file] of Object.entries(lines)) {
        if (!WELCOME.test(words)) continue;
        welcomes.add(file);
        for (const take of list.alternates?.[speaker]?.[words] ?? []) welcomes.add(take);
      }
    }
    expect(welcomes.size).toBeGreaterThan(0);
    for (const line of (await spokenLines(page)).slice(saidInClassic)) {
      expect(line.by).toBe("recorded");
      expect(welcomes.has(line.recording!.file)).toBe(false);
    }
  });
});
