import { decodeFile, encodeFile } from "@gumlark/blipit-saves";
import { expect, test } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";

import {
  createMixedManagedSeason,
  gameScore,
  pitchesKept,
  resetAppState,
  seedRxdbDocuments,
  setFixturePacing,
} from "../utils/helpers";

// Exercise the real origins in a fresh browser context. All requests, including
// cross-origin ones, resolve to the local build or are aborted before the network.
test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: "block" });
test(
  "a new address verifies the copy and preserves earlier progress",
  { tag: "@desktop-only" },
  async ({ context, page }) => {
    const from = "https://staging.blipit.net",
      to = "https://staging.legends.blipit.net";
    const root = resolve("dist");
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (![from, to].includes(url.origin)) return route.abort();
      const pathname =
        url.pathname === "/"
          ? "/index.html"
          : url.pathname.replace(/^\/recover\/?$/, "/recover/index.html");
      const file = resolve(root, "." + pathname);
      if (!file.startsWith(root + sep) || !existsSync(file)) return route.abort();
      return route.fulfill({ path: file });
    });
    await page.goto(from + "/recover/");
    await expect(page).not.toHaveTitle(/Staging/);
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      "href",
      "/manifest.webmanifest",
    );
    await page.evaluate(() => {
      localStorage.setItem("speed", "3");
      localStorage.setItem("other", "never-transfer");
      localStorage.setItem("teamDraft:new", '{"teamId":"t1"}');
      sessionStorage.setItem("teamDraft:7", "{}");
    });
    const another = await context.newPage();
    await another.goto(from + "/recover/");
    await another.evaluate(
      () =>
        new Promise<void>((ready) => {
          void navigator.locks.request(
            "blipit-legends-progress",
            { mode: "shared" },
            () => new Promise<void>(() => ready()),
          );
        }),
    );
    const prepare = page.getByRole("button", { name: "Prepare backup" });
    await prepare.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("status")).toContainText("Close the other");
    await expect(prepare).toBeFocused();
    await another.close();
    await prepare.click();
    const link = page.getByText("Download backup");
    await expect(link).toBeFocused();
    const waiting = page.waitForEvent("download");
    await link.click();
    const download = await waiting;
    expect(download.suggestedFilename()).toMatch(/BlipIt-Legends-.*[.]blipit$/);
    const file = readFileSync(await download.path());
    const expected = { game: "legends", kind: "progress", schemaVersion: 1 } as const;
    const { data } = await decodeFile(file, expected);
    expect(JSON.stringify(data)).not.toContain("never-transfer");
    expect(Object.keys((data as { tables: object }).tables)).toHaveLength(13);
    await download.delete();
    const opened = context.waitForEvent("page");
    const action = page.getByRole("button", { name: /Copy to/ });
    await action.click();
    const receiver = await opened;
    await expect(receiver).toHaveTitle(/^Staging · Move your progress/);
    await expect(receiver.locator('link[rel="manifest"]')).toHaveAttribute(
      "href",
      "/staging.webmanifest",
    );
    const confirm = receiver.getByRole("button", { name: "Use this copy" });
    await expect(confirm).toBeVisible();
    await expect(receiver.getByRole("heading", { name: "Check your backup" })).toBeFocused();
    await receiver.evaluate(() => localStorage.setItem("speed", "8"));
    await confirm.click();
    await expect(page.getByRole("status")).toContainText("verified your copy");
    await expect(receiver.getByRole("link", { name: "Continue to Legends" })).toBeFocused();
    expect(
      await receiver.evaluate(() => [
        localStorage.getItem("speed"),
        localStorage.getItem("teamDraft:new"),
        sessionStorage.getItem("teamDraft:7"),
      ]),
    ).toEqual(["3", '{"teamId":"t1"}', "{}"]);
    await receiver.goto(to + "/recover/");
    const upload = (content: Uint8Array) =>
      receiver.locator("input[type=file]").setInputFiles({
        name: "backup.blipit",
        mimeType: "application/octet-stream",
        buffer: Buffer.from(content),
      });
    await upload(await encodeFile({ ...expected, game: "dynasty", data: {} }));
    await expect(receiver.getByRole("status")).toContainText("different BlipIt game");
    await upload(await encodeFile({ ...expected, kind: "team", data: {} }));
    await expect(receiver.getByRole("status")).toContainText("different type");
    const broken = Buffer.from(file);
    broken[broken.length - 1] ^= 1;
    await upload(broken);
    await expect(receiver.getByRole("status")).toContainText("damaged");
    await upload(file);
    await confirm.click();
    await expect(receiver.getByRole("status")).toContainText("already in use");
    await expect(confirm).toBeFocused();
    await receiver.getByRole("button", { name: "Cancel" }).click();
    await expect(receiver.locator("input[type=file]")).toBeFocused();
    await receiver.getByRole("button", { name: /Switch to/ }).click();
    await expect(receiver.getByRole("status")).toContainText("Earlier progress selected");
    expect(await receiver.evaluate(() => localStorage.getItem("speed"))).toBe("8");
    expect(await page.evaluate(() => localStorage.getItem("speed"))).toBe("3");
  },
);

test("a .blipit file restores on its own and leaves the previous profile available", async ({
  page,
}) => {
  await page.goto("/recover/");
  await page.evaluate(() => localStorage.setItem("speed", "3"));
  await page.getByRole("button", { name: "Prepare backup" }).click();
  const ready = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download backup" }).click();
  const download = await ready;
  const file = readFileSync(await download.path());
  await download.delete();
  expect(file.subarray(0, 6).toString()).toBe("BLIPIT");
  await page.evaluate(() => localStorage.setItem("speed", "8"));
  await page.reload();
  const picker = page.locator("input[type=file]");
  await picker.setInputFiles({
    name: "invalid.blipit",
    mimeType: "application/json",
    buffer: Buffer.from('{"speed":1}'),
  });
  await expect(page.getByRole("status")).toContainText("supported .blipit");
  expect(await page.evaluate(() => localStorage.getItem("speed"))).toBe("8");
  await picker.setInputFiles({
    name: "game.blipit",
    mimeType: "application/octet-stream",
    buffer: file,
  });
  await expect(page.getByRole("heading", { name: "Check your backup" })).toBeFocused();
  // What is here now can go in a file first, without losing the place.
  await page.getByRole("button", { name: "Save current progress first" }).press("Enter");
  const keep = page.getByRole("link", { name: "Download current progress" });
  await expect(keep).toBeFocused();
  const saving = page.waitForEvent("download");
  await keep.click();
  const current = await saving;
  expect(current.suggestedFilename()).toMatch(/-before-restore[.]blipit$/);
  const { data } = await decodeFile(readFileSync(await current.path()), {
    game: "legends",
    kind: "progress",
    schemaVersion: 1,
  });
  await current.delete();
  expect((data as { prefs: { local: object } }).prefs.local).toMatchObject({ speed: "8" });
  await page.getByRole("button", { name: "Use this copy" }).press("Enter");
  // Restoring reopens every collection and reads it back before changing profiles.
  await expect(page.getByRole("status")).toContainText("saved and verified", { timeout: 30_000 });
  await expect(page.getByRole("link", { name: "Continue to Legends" })).toBeFocused();
  await page.reload();
  expect(await page.evaluate(() => localStorage.getItem("speed"))).toBe("3");
  await page.getByRole("button", { name: /Switch to/ }).click();
  await expect(page.getByRole("status")).toContainText("Earlier progress selected");
  expect(await page.evaluate(() => localStorage.getItem("speed"))).toBe("8");
});

test(
  "a team that an older version imported from a file can be backed up",
  { tag: "@desktop-only" },
  async ({ page }) => {
    await resetAppState(page);
    const now = new Date().toISOString();
    await seedRxdbDocuments(page, "teams", [
      {
        id: "ct_from_a_file",
        schemaVersion: 1,
        createdAt: now,
        updatedAt: now,
        name: "Harbor Seals",
        nameLowercase: "harbor seals",
        metadata: { archived: false },
        // Fields that teams no longer have.
        source: "custom",
        roster: { schemaVersion: 1, lineup: [], bench: [], pitchers: [] },
      },
    ]);
    await page.goto("/recover/");
    await page.getByRole("button", { name: "Prepare backup" }).click();
    const ready = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download backup" }).click();
    const { data } = await decodeFile(readFileSync(await (await ready).path()), {
      game: "legends",
      kind: "progress",
      schemaVersion: 1,
    });
    const { teams } = (data as { tables: { teams: { records: { name: string }[] } } }).tables;
    const team = teams.records.find(({ name }) => name === "Harbor Seals");
    expect(team).toBeDefined();
    expect(team).not.toHaveProperty("source");
    expect(team).not.toHaveProperty("roster");
  },
);

test(
  "a season and its half-played game go on after everything was cleared",
  {
    tag: ["@league", "@desktop-only"],
  },
  async ({ page, context }) => {
    test.setTimeout(180_000);
    await resetAppState(page);
    await setFixturePacing(page, "fast");
    await page.evaluate(() => localStorage.setItem("gameView", '"classic"'));
    await createMixedManagedSeason(page, { name: "Moved House" });
    const season = page.url();
    await page.getByTestId("simulate-day-button").click();
    await page.getByTestId("play-next-game-button").click();
    await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => pitchesKept(page), { timeout: 60_000 }).toBeGreaterThan(5);
    await page.getByTestId("back-to-home-button").click();
    await page.getByRole("button", { name: "Back to season" }).click();
    const waiting = page.getByTestId("next-game-ready-msg");
    await expect(waiting).toContainText("waits in inning");
    const card = page.getByTestId("next-game");
    const standings = page.getByRole("table", { name: "Standings" });
    const before = [await card.innerText(), await standings.innerText()];
    const left = await pitchesKept(page);

    await page.goto("/recover/");
    await page.getByRole("button", { name: "Prepare backup" }).click();
    const ready = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download backup" }).click();
    const download = await ready;
    const buffer = readFileSync(await download.path());
    await download.delete();

    const devtools = await context.newCDPSession(page);
    const { origin } = new URL(page.url());
    await devtools.send("Storage.clearDataForOrigin", { origin, storageTypes: "all" });
    await page.goto(season);
    await expect(page.getByText("Season not found")).toBeVisible();

    await page.goto("/recover/");
    await page
      .locator("input[type=file]")
      .setInputFiles({ name: "game.blipit", mimeType: "application/octet-stream", buffer });
    await page.getByRole("button", { name: "Use this copy" }).click();
    await expect(page.getByRole("status")).toContainText("saved and verified", { timeout: 30_000 });
    await page.goto(season);
    await expect(waiting).toContainText("waits in inning");
    expect([await card.innerText(), await standings.innerText()]).toEqual(before);
    await page.getByTestId("play-next-game-button").click();
    await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });
    expect(await pitchesKept(page)).toBeGreaterThanOrEqual(left);
  },
);
