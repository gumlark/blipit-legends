import { decodeFile, encodeFile } from "@gumlark/blipit-saves";
import { expect, type Page, test as base } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";

import { seedSaveFixture } from "../utils/helpers";

const test = base.extend<{ seedGame: boolean }>({ seedGame: [true, { option: true }] });

const from = "https://staging.blipit.net";
const to = "https://staging.legends.blipit.net";
const root = resolve("dist");
const stamp = { game: "legends", kind: "progress", schemaVersion: 1 } as const;
const timeout = 30_000;
const remove = (page: Page) => page.getByRole("button", { name: /^Remove original/i });
const erase = (page: Page) =>
  page.getByRole("button", { name: "Delete original from staging.blipit.net", exact: true });
async function acknowledge(page: Page) {
  const consent = page.getByRole("checkbox", { name: /I understand/ });
  await expect(consent).not.toBeChecked();
  await expect(erase(page)).toBeDisabled();
  await consent.check();
  await expect(erase(page)).toBeEnabled();
}
const checked = (page: Page) => page.getByRole("button", { name: "I checked my copy" });
const useCopy = (page: Page) => page.getByRole("button", { name: "Use this copy" });
const speed = (page: Page) => page.evaluate(() => localStorage.getItem("speed"));

// Only these two simulated origins can load, both exclusively from the local production build.
test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: "block" });
test.beforeEach(async ({ page, context, seedGame }) => {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (![from, to].includes(url.origin)) return route.abort();
    const file = resolve(root, "." + url.pathname.replace(/^\/recover\/?$/, "/recover/index.html"));
    if (!file.startsWith(root + sep) || !existsSync(file)) return route.abort();
    return route.fulfill({ path: file });
  });
  await page.goto(from + "/recover/");
  await page.evaluate(() => {
    localStorage.setItem("speed", "3");
    localStorage.setItem("unrelated", "leave alone");
  });
  // Initialize the source databases without starting the game or creating demonstration teams.
  await page.getByRole("button", { name: "Prepare backup" }).click();
  await expect(page.getByRole("link", { name: "Download backup" })).toBeVisible({ timeout });
  if (seedGame) await seedSaveFixture(page, "pr-regression-inning8-save.json");
  await page.reload();
});

type Progress = {
  prefs: { local: Record<string, string> };
  tables: {
    saves: { records: { id: string }[] };
    seasons: { records: object[] };
    engineGames: { records: object[] };
  };
};

// Verify the actual exported records, even when the old profile pointer still looks valid.
async function readProgress(page: Page) {
  await page.getByRole("button", { name: "Prepare backup" }).click();
  const waiting = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download backup" }).click();
  const download = await waiting;
  const file = readFileSync(await download.path());
  await download.delete();
  return (await decodeFile(file, stamp)).data as Progress;
}

async function copy(page: Page, touch = false) {
  const popup = page.waitForEvent("popup");
  const send = page.getByRole("button", { name: /Copy to/ });
  if (touch) await send.tap();
  else await send.click();
  const receiver = await popup;
  await expect(receiver).toHaveURL(to + "/recover/#receive");
  await useCopy(receiver).click({ timeout });
  await expect(page.getByRole("status")).toContainText(/verified your copy/i, { timeout });
  await expect(remove(page)).toBeHidden();
  return receiver;
}

async function requestRemoval(page: Page, touch = false) {
  const receiver = await copy(page, touch);
  if (touch) await checked(receiver).tap();
  else await checked(receiver).press("Enter");
  await remove(page).click();
  await expect(page.getByRole("button", { name: "Keep original" })).toBeFocused();
  return receiver;
}

test(
  "only the chosen original is removed, after two explicit decisions",
  { tag: ["@chromium-only", "@every-screen"] },
  async ({ page }, info) => {
    // Start with a real earlier profile, then select a different one with an active season.
    const progress = await readProgress(page);
    progress.tables.seasons.records.push({
      id: "s_harbor",
      name: "Harbor Summer",
      status: "active",
      createdAt: 1700000000000,
      preset: "mini",
      seasonLength: "sprint",
      masterSeed: "summer",
      leagues: [],
      currentGameDay: 3,
      rulesetVersion: 1,
    });
    // Only the summary reader uses this game. The live engine owns the rest of its snapshot.
    progress.tables.engineGames.records.push({
      id: "eg_harbor",
      seasonGameId: "",
      status: "live",
      updated: 1800000000000,
      format: 1,
      body: { app: { view: { inning: 6, teamLabels: ["Harbor", "East"], score: [7, 2] } } },
    });
    await page.evaluate(() => localStorage.setItem("speed", "8"));
    const earlierSave = await seedSaveFixture(page, "sample-save.json");
    await page.locator("input[type=file]").setInputFiles({
      name: "season.blipit",
      mimeType: "application/octet-stream",
      buffer: Buffer.from(await encodeFile({ ...stamp, data: progress })),
    });
    await useCopy(page).click();
    await expect(page.getByRole("status")).toContainText(/saved and verified/i, { timeout });
    await page.reload();
    const active = await page.evaluate(
      () => JSON.parse(localStorage.getItem("blipit:legends:profiles")!).active.name as string,
    );
    const hasOriginal = () =>
      page.evaluate(
        async (name) =>
          (await indexedDB.databases()).some(
            (db) => db.name?.startsWith("rxdb-dexie-" + name + "--") && db.name.endsWith("--saves"),
          ),
        active,
      );
    expect(await hasOriginal()).toBe(true);
    const receiver = await requestRemoval(page, info.project.use.hasTouch);
    const summary = /Harbor Summer.*Harbor vs East, inning 6, 7–2/;
    await expect(receiver.getByText(summary)).toBeVisible();
    await expect(page.getByRole("dialog").getByText(summary)).toBeVisible();
    await acknowledge(page);
    await page.keyboard.press("Escape");
    await expect(erase(page)).toBeHidden();
    await expect(remove(page)).toBeFocused();
    expect(await speed(page)).toBe("3");
    expect(await hasOriginal()).toBe(true);

    await remove(page).click();
    await acknowledge(page);
    await erase(page).click();
    await expect(page.getByRole("status")).toContainText("Original removed", { timeout });
    await expect(receiver.getByRole("status")).toContainText("Original removed");
    expect(await hasOriginal()).toBe(false);
    expect(await page.evaluate(() => localStorage.getItem("unrelated"))).toBe("leave alone");
    await receiver.reload();
    expect(await readProgress(receiver)).toEqual(progress);
    await page.reload();
    expect(await speed(page)).toBeNull();
    await page.getByRole("button", { name: /Switch to/ }).click();
    await expect(page.getByRole("status")).toContainText("Earlier progress selected");
    await page.reload();
    expect(await speed(page)).toBe("8");
    expect((await readProgress(page)).tables.saves.records).toContainEqual(
      expect.objectContaining({ name: earlierSave }),
    );
  },
);

test(
  "removing a first installation leaves a new empty profile",
  { tag: "@desktop-only" },
  async ({ page }) => {
    const original = await readProgress(page);
    const receiver = await requestRemoval(page);
    await acknowledge(page);
    await erase(page).press("Enter");
    await expect(page.getByRole("status")).toContainText("Original removed", { timeout });
    await page.reload();
    expect((await readProgress(page)).tables.saves.records).toEqual([]);
    await expect(page.getByRole("button", { name: /Switch to/ })).toBeHidden();
    await receiver.reload();
    expect(await readProgress(receiver)).toEqual(original);
  },
);

test.describe("When removing the original is unsafe", { tag: "@desktop-only" }, () => {
  for (const scenario of [
    "source changed",
    "destination changed",
    "destination busy",
    "receiver closed",
    "receiver reloaded",
  ] as const) {
    test(scenario + " during confirmation", async ({ page }) => {
      const before = await readProgress(page);
      const receiver = await requestRemoval(page);
      if (scenario === "receiver closed") await receiver.close();
      else if (scenario === "receiver reloaded") await receiver.reload();
      else if (scenario === "destination busy") {
        await receiver.evaluate(
          () =>
            new Promise<void>((locked) => {
              void navigator.locks.request(
                "blipit-legends-progress",
                { mode: "shared" },
                () => new Promise<void>(() => locked()),
              );
            }),
        );
      } else {
        const changed = scenario === "source changed" ? page : receiver;
        await changed.evaluate(() => localStorage.setItem("speed", "7"));
        if (changed === page) before.prefs.local.speed = "7";
      }
      const status = page.getByRole("status");
      const old = await status.innerText();
      await acknowledge(page);
      await erase(page).click();
      await expect(status).not.toHaveText(old, { timeout });
      await expect(status).toContainText(/original/i, { timeout });
      await expect(status).not.toContainText("Original removed");
      await expect(remove(page)).toBeHidden();
      await page.reload();
      expect(await readProgress(page)).toEqual(before);
      if (!receiver.isClosed())
        expect(await speed(receiver)).toBe(scenario === "destination changed" ? "7" : "3");
    });
  }

  test("a stored receipt cannot authorize cleanup after a reload", async ({ page }) => {
    const receiver = await copy(page);
    await checked(receiver).click();
    await expect(remove(page)).toBeVisible();
    await page.evaluate((to) => localStorage.setItem("blipit:verified-destination", to), to);
    await page.reload();
    await expect(page.getByRole("button", { name: /Copy to/ })).toBeVisible();
    await expect(remove(page)).toBeHidden();
    await expect(erase(page)).toBeHidden();
    expect(await speed(page)).toBe("3");
  });

  for (const key of ["teamDraft:7", "gameLeft"]) {
    test("session-only " + key + " keeps the original", async ({ page }) => {
      await page.evaluate((key) => sessionStorage.setItem(key, "{}"), key);
      const receiver = await copy(page);
      await expect(checked(receiver)).toBeHidden();
      expect(await receiver.evaluate((key) => sessionStorage.getItem(key), key)).toBe("{}");
      expect(await page.evaluate((key) => sessionStorage.getItem(key), key)).toBe("{}");
    });
  }
});

test.describe("Original installed icons after cutover", { tag: "@desktop-only" }, () => {
  const launch = from + "/recover/#installed";
  const install = async (page: Page, ios: boolean) => {
    await page.addInitScript((ios) => {
      if (ios) Object.defineProperty(navigator, "standalone", { value: true });
      else {
        const match = window.matchMedia.bind(window);
        window.matchMedia = (query) =>
          query === "(display-mode: standalone)" ? match("all") : match(query);
      }
    }, ios);
    await page.route(to + "/", (route) =>
      route.fulfill({ contentType: "text/html", body: "<h1>Legends destination</h1>" }),
    );
  };
  test.describe("Portable settings without games", () => {
    test.use({ seedGame: false });
    test("a verified shortcut can forward without enabling deletion", async ({ page }) => {
      const receiver = await copy(page);
      await expect(checked(receiver)).toBeHidden();
      await expect(remove(page)).toBeHidden();
      expect(await speed(receiver)).toBe("3");
      await receiver.close();
      await install(page, false);
      await page.goto(launch);
      await page.reload();
      await expect(page).toHaveURL(to + "/", { timeout });
      await page.goto(from + "/recover/");
      await page.evaluate(() => localStorage.setItem("speed", "4"));
      await page.goto(launch);
      await page.reload();
      await expect(page.getByRole("status")).toContainText("original Legends shortcut", {
        timeout,
      });
      expect(await speed(page)).toBe("4");
      await expect(remove(page)).toBeHidden();
    });
  });

  for (const ios of [true, false])
    test(
      (ios ? "iOS" : "display-mode") + " reopens a verified and unchanged copy only",
      async ({ page }) => {
        const receiver = await copy(page);
        await receiver.close();
        // Even a current receipt may not redirect an ordinary tab.
        await page.goto(launch);
        await page.reload();
        await expect(page.getByRole("button", { name: /Copy to/ })).toBeVisible();
        await install(page, ios);
        await page.goto(from + "/recover/");
        await page.reload();
        await expect(page.getByRole("button", { name: /Copy to/ })).toBeVisible();
        await page.goto(launch);
        await page.reload();
        await expect(page).toHaveURL(to + "/", { timeout });
        await page.goto(from + "/recover/");
        await page.evaluate(() => localStorage.setItem("speed", "4"));
        await page.goto(launch);
        await page.reload();
        await expect(page.getByRole("status")).toContainText("original Legends shortcut", {
          timeout,
        });
        expect(await speed(page)).toBe("4");
        await expect(remove(page)).toBeHidden();
      },
    );
  test("a stale hostname, interrupted draft or offline device stays at recovery", async ({
    page,
  }) => {
    await install(page, true);
    await page.evaluate((to) => localStorage.setItem("blipit:verified-destination", to), to);
    await page.goto(launch);
    await page.reload();
    await expect(page.getByRole("status")).toContainText("original Legends shortcut");
    const receiver = await copy(page);
    await receiver.close();
    await page.evaluate(() => sessionStorage.setItem("teamDraft:3", "{}"));
    await page.reload();
    await expect(page.getByRole("status")).toContainText("original Legends shortcut");
    await page.evaluate(() => sessionStorage.removeItem("teamDraft:3"));
    await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { value: false }));
    await page.reload();
    await expect(page.getByRole("status")).toContainText("original Legends shortcut");
    await expect(page.getByRole("button", { name: "Prepare backup" })).toBeVisible();
  });
});
