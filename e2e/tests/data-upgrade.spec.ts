import { expect, type Page, test } from "@playwright/test";

import { importTeamsFixture, resetAppState } from "../utils/helpers";

/**
 * Turns the teams on this device back into teams of the previous database version, so that the
 * next load has to upgrade them. With `breakOne` the upgrade of one team throws, and `copies`
 * adds that many copies of the first team, to make the upgrade take longer.
 * Returns the original database name and the ids of all teams.
 */
const downgradeTeams = async (page: Page, options: { breakOne?: boolean; copies?: number }) => {
  // The game may still be opening its database. It would upgrade the teams halfway through this,
  // so do it from a file of the site that runs no code.
  await page.goto("/robots.txt");
  return page.evaluate(async ({ breakOne = false, copies = 0 }) => {
    const done = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const finished = (tx: IDBTransaction) =>
      new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });

    const internal = await done(indexedDB.open("rxdb-dexie-ballgame--0--_rxdb_internal"));
    const meta = internal.transaction("docs", "readwrite").objectStore("docs");
    const current = (await done(meta.getAll())).find((doc) => /\|teams-\d+$/.test(doc.id));
    const version = current.data.version;
    const old = JSON.parse(JSON.stringify(current).replaceAll(`teams-${version}`, "teams-1"));
    old.data.version = 1;
    old.data.schema.version = 1;
    await done(meta.put(old));
    await done(meta.delete(current.id));
    internal.close();

    const source = await done(indexedDB.open(`rxdb-dexie-ballgame--${version}--teams`));
    const opening = indexedDB.open("rxdb-dexie-ballgame--1--teams", source.version);
    opening.onupgradeneeded = () => {
      for (const name of source.objectStoreNames) {
        const from = source.transaction(name).objectStore(name);
        const { keyPath, autoIncrement } = from;
        const to = opening.result.createObjectStore(name, { keyPath, autoIncrement });
        for (const index of from.indexNames) {
          const { keyPath: path, unique, multiEntry } = from.index(index);
          to.createIndex(index, path, { unique, multiEntry });
        }
      }
    };
    const target = await done(opening);

    const teams = await done(source.transaction("docs").objectStore("docs").getAll());
    for (let i = 0; i < copies; i++) {
      const name = `Copy ${i}`;
      const _meta = { lwt: teams[0]._meta.lwt + i / 100 };
      teams.push({
        ...teams[0],
        id: `ct_copy_${i}`,
        name,
        nameLowercase: name.toLowerCase(),
        _meta,
      });
    }
    const write = target.transaction("docs", "readwrite");
    teams.forEach((team, i) => {
      write.objectStore("docs").put(breakOne && i === 0 ? { ...team, autogen: "broken" } : team);
    });
    await finished(write);
    const clear = source.transaction([...source.objectStoreNames], "readwrite");
    for (const name of source.objectStoreNames) clear.objectStore(name).clear();
    await finished(clear);
    const name = source.name;
    source.close();
    target.close();
    return { name, ids: teams.map((team) => String(team.id)).sort() };
  }, options);
};

/** Repairs the team that `downgradeTeams` broke, as an app version with a fix would cope. */
const repairTeam = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open("rxdb-dexie-ballgame--1--teams");
      request.onsuccess = () => resolve(request.result);
    });
    const tx = db.transaction("docs", "readwrite");
    const all = tx.objectStore("docs").getAll();
    all.onsuccess = () =>
      all.result.forEach(({ autogen, ...team }) =>
        tx.objectStore("docs").put(autogen === "broken" ? team : { ...team, autogen }),
      );
    await new Promise((resolve) => (tx.oncomplete = resolve));
    db.close();
  });

const teamsShown = (page: Page) => page.getByTestId("custom-team-list-item");

test.describe("Database upgrades", () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
    await importTeamsFixture(page, "fixture-teams.json", { minTeams: 2 });
  });

  test("a failed upgrade keeps the data, hides JSON download, and recovers when fixed", async ({
    page,
  }) => {
    const { ids } = await downgradeTeams(page, { breakOne: true });

    await page.goto("/teams");
    await expect(page.getByTestId("data-upgrade-failed")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("download-data-copy")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /download/i })).toHaveCount(0);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("data-upgrade-failed")).toBeVisible({ timeout: 15_000 });

    await expect(page.getByTestId("data-upgrade-failed").getByRole("status")).toContainText(
      "Your data hasn't changed",
    );

    await repairTeam(page);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(teamsShown(page)).toHaveCount(ids.length, { timeout: 15_000 });
    await expect(teamsShown(page).getByText("Visitors")).toBeVisible();
    await expect(teamsShown(page).getByText("Locals")).toBeVisible();
  });

  test("starting over needs a confirmation and then works", async ({ page }) => {
    await downgradeTeams(page, { breakOne: true });
    await page.goto("/teams");

    await page.getByTestId("erase-data").click();
    await page.getByRole("button", { name: "Keep my data" }).click();
    await expect(page.getByTestId("confirm-erase-data")).toHaveCount(0);

    await page.getByTestId("erase-data").click();
    await page.getByTestId("confirm-erase-data").click();
    await page.waitForURL("/");
    await page.goto("/teams");
    await expect(page.getByTestId("manage-teams-create-button")).toBeVisible({ timeout: 15_000 });
    // resetAppState keeps the starter teams away.
    await expect(teamsShown(page)).toHaveCount(0);
  });

  test("another game blocks starting over, then all profiles and drafts are erased", async ({
    page,
    context,
  }) => {
    const older = "ballgameimport" + "a".repeat(32);
    const copy = `rxdb-dexie-${older}--0--engineGames`;
    await page.evaluate(
      async ({ older, copy }) => {
        const game = { setup: { seasonGameId: "g1" }, stateSnapshot: { state: { pitchKey: 24 } } };
        const draft = JSON.stringify({
          teamId: "ct1",
          state: { lineup: [], pitchers: [], bench: [] },
        });
        const prefs = { local: {}, tab: { "teamDraft:ct1": draft } };
        localStorage.setItem(
          "blipit:legends:profiles",
          JSON.stringify({
            active: { name: "ballgame" },
            previous: [{ name: older, prefs, left: "2026-01-01" }],
          }),
        );
        localStorage.setItem("seasonGameInProgress:g1", JSON.stringify(game));
        localStorage.setItem("seasonGameWasLast", "g1");
        sessionStorage.setItem("teamDraft:new", draft);
        sessionStorage.setItem("gameLeft", JSON.stringify(game));
        localStorage.setItem("blipit:countingOff", "1");
        await new Promise<void>((resolve, reject) => {
          const request = indexedDB.open(copy);
          request.onupgradeneeded = () => request.result.createObjectStore("docs").put(game, "g1");
          request.onsuccess = () => {
            request.result.close();
            resolve();
          };
          request.onerror = () => reject(request.error);
        });
      },
      { older, copy },
    );

    const present = () =>
      page.evaluate(
        async (name) => [
          (await indexedDB.databases()).some((db) => db.name === name),
          localStorage.getItem("blipit:legends:profiles") !== null,
          localStorage.getItem("seasonGameInProgress:g1") !== null,
          localStorage.getItem("seasonGameWasLast") !== null,
          sessionStorage.getItem("teamDraft:new") !== null,
          sessionStorage.getItem("gameLeft") !== null,
        ],
        copy,
      );
    const intact = Array(6).fill(true);
    await page.goto("/teams");
    await expect(teamsShown(page).getByText("Visitors")).toBeVisible();
    expect(await present()).toEqual(intact);
    await downgradeTeams(page, { breakOne: true });
    await page.goto("/teams");
    const erase = page.getByTestId("erase-data");
    await erase.click();
    await expect(page.getByRole("button", { name: "Keep my data" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(erase).toBeFocused();
    expect(await present()).toEqual(intact);

    const other = await context.newPage();
    await other.goto("/teams");
    await expect(other.getByTestId("data-upgrade-failed")).toBeVisible();
    await erase.click();
    await page.getByTestId("confirm-erase-data").click();
    await expect(page.getByTestId("data-upgrade-failed").getByRole("status")).toContainText(
      "Close other tabs",
    );
    expect(await present()).toEqual(intact);
    await other.close();

    await erase.click();
    await page.getByTestId("confirm-erase-data").click();
    await page.waitForURL("/");
    await page.goto("/teams");
    await expect(page.getByTestId("manage-teams-create-button")).toBeVisible();
    await expect(teamsShown(page)).toHaveCount(0);
    expect(await present()).toEqual(Array(6).fill(false));
    expect(await page.evaluate(() => localStorage.getItem("blipit:countingOff"))).toBe("1");
  });

  test("a blocked deletion stays on the warning even if the browser finishes it later", async ({
    page,
  }) => {
    await downgradeTeams(page, { breakOne: true });
    await page.goto("/teams");
    const screen = page.getByTestId("data-upgrade-failed");
    await expect(screen).toBeVisible();
    // An older app without the shared profile lock can still have a connection open.
    const name = "rxdb-dexie-ballgame--1--teams";
    const blocked = await page.evaluateHandle(
      (database) =>
        new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open(database);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        }),
      name,
    );
    const confirm = async () => {
      await screen.getByTestId("erase-data").click();
      await screen.getByTestId("confirm-erase-data").click();
    };
    await confirm();
    const warning = screen.getByRole("status");
    await expect(warning).toContainText("Not everything could be erased");
    await blocked.evaluate((db) => db.close());
    await expect
      .poll(() =>
        page.evaluate(
          async (database) => (await indexedDB.databases()).some((db) => db.name === database),
          name,
        ),
      )
      .toBe(false);
    await expect(warning).toContainText("Not everything could be erased");
    await confirm();
    await page.waitForURL("/");
  });

  for (const [what, name] of [
    ["the data that can't be upgraded", "rxdb-dexie-ballgame--1--teams"],
    ["another collection", "rxdb-dexie-ballgame--0--saves"],
  ]) {
    test(`a blocked deletion of ${what} is remembered after a reload`, async ({
      page,
      context,
    }) => {
      await downgradeTeams(page, { breakOne: true });
      await page.goto("/teams");
      const screen = page.getByTestId("data-upgrade-failed");
      await expect(screen).toBeVisible();
      await page.evaluate(() => localStorage.setItem("seasonGameInProgress:g1", "{}"));
      const blocked = await page.evaluateHandle(
        (database) =>
          new Promise<IDBDatabase>((resolve, reject) => {
            const request = indexedDB.open(database);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          }),
        name,
      );
      await screen.getByTestId("erase-data").click();
      await screen.getByTestId("confirm-erase-data").click();
      await expect(screen.getByRole("status")).toContainText("Not everything could be erased");
      await blocked.evaluate((db) => db.close());

      // Whether the rest could be opened now or not, the player is told, on any page.
      for (const path of ["/teams", "/"]) {
        await page.goto(path);
        await expect(screen.getByRole("heading")).toHaveText("Some data may remain");
        await expect(screen.getByRole("status")).toContainText("Some data may already be gone");
        await expect(screen.getByText(/Nothing was deleted|data is safe/)).toHaveCount(0);
        await expect(screen.getByRole("button", { name: "Try again" })).toHaveCount(0);
      }
      const later = await context.newPage();
      await later.goto("/teams");
      await expect(later.getByRole("heading", { name: "Some data may remain" })).toBeVisible();
      await later.close();

      await screen.getByRole("button", { name: "Try erasing again" }).click();
      await screen.getByTestId("confirm-erase-data").click();
      await page.waitForURL("/");
      await expect(screen).toHaveCount(0);
      expect(await page.evaluate(() => localStorage.getItem("seasonGameInProgress:g1"))).toBeNull();
      await page.goto("/teams");
      await expect(page.getByTestId("manage-teams-create-button")).toBeVisible();
      await expect(teamsShown(page)).toHaveCount(0);
      await page.reload();
      await expect(page.getByTestId("manage-teams-create-button")).toBeVisible();
    });
  }

  test("two tabs that upgrade at the same time lose nothing", async ({ page, context }) => {
    const { ids, name } = await downgradeTeams(page, { copies: 400 });
    const other = await context.newPage();

    await page.goto("/teams", { waitUntil: "commit" });
    await other.goto("/teams", { waitUntil: "commit" });
    // Both tabs must see the full collection before either reloads. Only the
    // first page of clubs is mounted, so also check the stored IDs below.
    const checkList = async (tab: Page) => {
      await expect(tab.getByText(`${ids.length} teams`, { exact: true })).toBeVisible({
        timeout: 30_000,
      });
      await expect(teamsShown(tab)).toHaveCount(8);
    };
    for (const tab of [page, other]) await checkList(tab);
    await other.close();
    await page.reload();

    await checkList(page);
    const stored = await page.evaluate(async (database) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(database);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      const keys = db.transaction("docs").objectStore("docs").getAllKeys();
      db.close();
      return new Promise<string[]>((resolve, reject) => {
        keys.onsuccess = () => resolve(keys.result.map(String).sort());
        keys.onerror = () => reject(keys.error);
      });
    }, name);
    expect(stored).toEqual(ids);
    const pages = page.getByRole("navigation", { name: "Team pages" });
    await pages.getByRole("button", { name: /Next/ }).click();
    await expect(pages).toContainText("2 of 51");
    await page.getByRole("searchbox", { name: "Find a team" }).fill("Copy 399");
    await expect(teamsShown(page)).toHaveCount(1);
    await expect(teamsShown(page)).toContainText("Copy 399");
  });
});
