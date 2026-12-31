import { expect, type Page, test as base } from "@playwright/test";
import { existsSync } from "node:fs";
import { resolve, sep } from "node:path";

import { seedSaveFixture } from "../utils/helpers";

const test = base.extend<{ seedGame: boolean }>({ seedGame: [true, { option: true }] });

const from = "https://staging.blipit.net";
const to = "https://staging.legends.blipit.net";
const root = resolve("dist");
const timeout = 30_000;
const useCopy = (page: Page) => page.getByRole("button", { name: "Use this copy" });
const speed = (page: Page) => page.evaluate(() => localStorage.getItem("speed"));

// Only these two simulated origins can load, both exclusively from the local production build.
test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: "block" });
test.beforeEach(async ({ page, context, seedGame }) => {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (![from, to].includes(url.origin)) return route.abort();
    const pathname = url.pathname
      .replace(/^\/$/, "/index.html")
      .replace(/^\/recover\/?$/, "/recover/index.html");
    const file = resolve(root, "." + pathname);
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

async function copy(page: Page, touch = false) {
  const popup = page.waitForEvent("popup");
  const send = page.getByRole("button", { name: /Copy to/ });
  if (touch) await send.tap();
  else await send.click();
  const receiver = await popup;
  await expect(receiver).toHaveURL(to + "/recover/#receive");
  await useCopy(receiver).click({ timeout });
  await expect(page.getByRole("status")).toContainText(/verified your copy/i, { timeout });
  return receiver;
}

test("the old address offers no way to remove the original", async ({ page }) => {
  const receiver = await copy(page);
  await expect(page.getByText("Your original stays here.")).toBeVisible();
  for (const side of [page, receiver])
    await expect(side.getByRole("button", { name: /remove|delete/i })).toHaveCount(0);
  await page.reload();
  expect(await speed(page)).toBe("3");
});

test("a copy whose answer got lost can be confirmed by trying again", async ({ page }) => {
  // The old window is gone at the moment the new one answers.
  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: /Copy to/ }).click();
  const first = await popup;
  await expect(useCopy(first)).toBeVisible({ timeout });
  await page.reload();
  await useCopy(first).click();
  await expect(first.getByRole("status")).toContainText("saved and verified", { timeout });
  await expect(page.getByRole("button", { name: /Copy to/ })).toBeVisible();
  // Played on since, so the copy must not come back over it.
  await first.evaluate(() => localStorage.setItem("speed", "8"));
  await first.close();

  const second = await copy(page);
  await expect(second.getByRole("status")).toContainText("already here");
  expect(await speed(second)).toBe("8");
  await second.reload();
  await expect(second.getByRole("button", { name: /Switch to/ })).toHaveCount(1);
});

test.describe("without a second window", () => {
  const notice = (page: Page) => page.getByRole("heading", { name: /You have games on/ });
  const bring = (page: Page) => page.getByRole("link", { name: "Bring my games here" });
  // Safari's engine shows the frame none of the old address's databases, so the player is sent there.
  const apart = (browserName: string) => browserName === "webkit";
  const sentThere = async (page: Page) => {
    await expect(page.getByRole("heading", { name: /Played on/ })).toBeVisible({ timeout });
    await expect(page.getByRole("link", { name: "Open staging.blipit.net" })).toHaveAttribute(
      "href",
      from + "/recover/",
    );
    await expect(page).toHaveURL(to + "/");
  };

  const arrived = async (page: Page) => {
    await expect(page.getByRole("status")).toContainText("saved and verified", { timeout });
    await expect(page.getByRole("heading", { name: /Did you install BlipIt/ })).toBeVisible();
    expect(await speed(page)).toBe("3");
  };

  test("a first visit copies the games by itself, and the old address hears of it", async ({
    page,
    browserName,
  }) => {
    await page.goto(to + "/");
    if (apart(browserName)) return sentThere(page);
    await expect(page).toHaveURL(to + "/recover/#first-visit", { timeout });
    await arrived(page);
    await expect(page.getByText(/1 saved game/).first()).toBeVisible();
    // The game goes on here, and nobody asks again.
    await page.getByRole("link", { name: "Continue to Legends" }).click();
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout });
    await page.waitForTimeout(4000);
    await expect(notice(page)).toBeHidden();

    await page.goto(from + "/recover/");
    expect(await page.evaluate(() => localStorage.getItem("blipit:verified-destination"))).toBe(to);
    expect(await speed(page)).toBe("3");
    await page.getByRole("button", { name: "Prepare backup" }).click();
    await expect(page.getByRole("link", { name: "Download backup" })).toBeVisible({ timeout });
  });

  test("a game already on the new address is never replaced by itself", async ({
    page,
    browserName,
  }) => {
    await page.goto(to + "/recover/");
    await page.getByRole("button", { name: "Prepare backup" }).click();
    await expect(page.getByRole("link", { name: "Download backup" })).toBeVisible({ timeout });
    await seedSaveFixture(page, "sample-save.json");
    await page.goto(to + "/");
    if (apart(browserName)) return sentThere(page);
    await expect(notice(page)).toContainText("staging.blipit.net", { timeout });
    await bring(page).click();
    await expect(page.getByText("Here now:")).toBeVisible({ timeout });
    await useCopy(page).click();
    await arrived(page);
  });

  test("the dates of past visits come along, so that nobody counts as new", async ({
    page,
    browserName,
  }) => {
    const note = { first: "2026-07-06", made: "2026-07-08", day: "2026-12-01" };
    await page.evaluate(
      (note) => localStorage.setItem("blipit:visitDates", JSON.stringify(note)),
      note,
    );
    // With nothing here yet, the games come along by themselves as well.
    await page.goto(to + "/");
    if (apart(browserName)) await sentThere(page);
    else await arrived(page);
    expect(
      await page.evaluate(() => JSON.parse(localStorage.getItem("blipit:visitDates")!)),
    ).toMatchObject({ first: note.first, made: note.made });
    expect(
      await page.evaluate(() => localStorage.getItem("blipit:old-address-told")),
    ).not.toBeNull();
  });

  test("an old version that says nothing about the player is asked again", async ({ page }) => {
    // Answers the question about games, as the version before this one does.
    await page.route(from + "/recover/", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<script>parent.postMessage({ protocol: "blipit-transfer/1", type: "here", payload: "yes" }, "${to}")</script>`,
      }),
    );
    await page.goto(to + "/");
    await expect(page).toHaveURL(to + "/recover/#first-visit", { timeout });
    expect(await page.evaluate(() => localStorage.getItem("blipit:old-address-told"))).toBeNull();
  });

  test("a game open on the old address is no reason to lose anything", async ({
    page,
    browserName,
  }) => {
    const playing = await page.context().newPage();
    await playing.goto(from + "/");
    await expect(playing.getByTestId("home-screen")).toBeVisible({ timeout });
    await page.goto(to + "/recover/#bring");
    if (apart(browserName)) {
      await expect(page.getByRole("link", { name: "Get your original progress" })).toBeVisible();
      return;
    }
    await expect(page.getByRole("status")).toContainText("Close the other Legends tabs", {
      timeout,
    });
    await playing.close();
    await page.getByRole("button", { name: /Bring my games from/ }).click();
    await expect(useCopy(page)).toBeVisible({ timeout });
  });

  test("no other site gets an answer, nor a page to press on", async ({ page }) => {
    for (const other of ["https://dynasty.blipit.net/", "https://example.com/"]) {
      await page.route(other, (route) =>
        route.fulfill({ contentType: "text/html", body: "<h1>Other</h1>" }),
      );
      await page.goto(other);
      const heard = await page.evaluate(async (src) => {
        const messages: unknown[] = [];
        window.addEventListener("message", ({ data }) => messages.push(data));
        const frame = document.createElement("iframe");
        frame.src = src;
        const loaded = new Promise((done) => (frame.onload = done));
        document.body.append(frame);
        await loaded;
        for (let i = 0; i < 20; i++) {
          frame.contentWindow!.postMessage({ protocol: "blipit-transfer/1", type: "ready" }, "*");
          await new Promise((next) => setTimeout(next, 100));
        }
        return messages;
      }, from + "/recover/");
      expect(heard).toEqual([]);
      await expect(page.frames()[1].getByRole("button")).toHaveCount(0);
    }
  });

  test.describe("with nothing played there", () => {
    test.use({ seedGame: false });
    test("says nothing, and doesn't ask at every visit", async ({ page, browserName }) => {
      await page.goto(to + "/");
      // Safari's engine can't tell an unplayed old address from a played one.
      if (apart(browserName)) return sentThere(page);
      await expect
        .poll(() => page.evaluate(() => localStorage.getItem("blipit:ask-old-address-after")))
        .not.toBeNull();
      await expect(notice(page)).toBeHidden();
      await expect(page.locator("iframe")).toHaveCount(0);
    });
  });
});

test("Don't count me goes to the window that Copy to opens", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("blipit:countingOff", "1"));
  const receiver = await copy(page);
  expect(await receiver.evaluate(() => localStorage.getItem("blipit:countingOff"))).toBe("1");
});

test("shows what is already on the new address beside the copy", async ({ page }) => {
  const other = await page.context().newPage();
  await other.goto(to + "/recover/");
  await other.getByRole("button", { name: "Prepare backup" }).click();
  await expect(other.getByRole("link", { name: "Download backup" })).toBeVisible({ timeout });
  await seedSaveFixture(other, "sample-save.json");
  await other.close();
  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: /Copy to/ }).click();
  const receiver = await popup;
  await expect(useCopy(receiver)).toBeVisible({ timeout });
  await expect(receiver.getByText(/Here now: .*1 saved game.*last played/)).toBeVisible();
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
    test("a verified shortcut can forward", async ({ page }) => {
      const receiver = await copy(page);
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

test.describe("a device that is out of room", () => {
  const leftovers = (page: Page) =>
    page.evaluate(async () =>
      (await indexedDB.databases()).flatMap(({ name }) => (name?.includes("import") ? [name] : [])),
    );
  /** From now on nothing more fits into the databases of this collection. */
  const fill = (page: Page, collection: string) =>
    page.evaluate((ending) => {
      for (const method of ["add", "put"] as const) {
        const write = IDBObjectStore.prototype[method];
        IDBObjectStore.prototype[method] = function (...args) {
          if (this.transaction.db.name.endsWith(ending))
            throw new DOMException("Encountered full disk", "QuotaExceededError");
          return write.apply(this, args);
        };
      }
    }, "--" + collection);

  test("a copy that can't fit is refused up front", async ({ page }) => {
    const popup = page.waitForEvent("popup");
    await page.getByRole("button", { name: /Copy to/ }).click();
    const receiver = await popup;
    await expect(useCopy(receiver)).toBeVisible({ timeout });
    await receiver.evaluate(() => {
      // Playwright's build of Safari's engine has no `navigator.storage` of its own.
      const estimate = async () => ({ quota: 1000, usage: 0 });
      if (navigator.storage) navigator.storage.estimate = estimate;
      else Object.defineProperty(navigator, "storage", { value: { estimate } });
    });
    await useCopy(receiver).click();
    await expect(receiver.getByRole("status")).toContainText("isn't enough room", { timeout });
    expect(await leftovers(receiver)).toEqual([]);
    expect(await speed(receiver)).toBeNull();
    expect(await speed(page)).toBe("3");
  });

  // The first is written to while the copy is only being opened.
  for (const collection of ["_rxdb_internal", "saves"])
    test(`running out at ${collection} leaves no half copy behind`, async ({ page }) => {
      const popup = page.waitForEvent("popup");
      await page.getByRole("button", { name: /Copy to/ }).click();
      const receiver = await popup;
      await expect(useCopy(receiver)).toBeVisible({ timeout });
      await fill(receiver, collection);
      await useCopy(receiver).click();
      await expect(receiver.getByRole("status")).toContainText("ran out of room", { timeout });
      await expect.poll(() => leftovers(receiver)).toEqual([]);
      expect(await speed(receiver)).toBeNull();
      expect(await speed(page)).toBe("3");

      // With room again, the same copy works.
      await receiver.close();
      await page.reload();
      const second = await copy(page);
      expect(await speed(second)).toBe("3");
    });
});

/** Makes the saved game on the old address as large as a long history would. */
const grow = (page: Page) =>
  page.evaluate(async () => {
    const info = (await indexedDB.databases()).find(({ name }) => /--\d+--saves$/.test(name!))!;
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open(info.name!);
      open.onsuccess = () => resolve(open.result);
    });
    const [row] = await new Promise<{ id: string }[]>((resolve) => {
      const all = db.transaction("docs").objectStore("docs").getAll();
      all.onsuccess = () => resolve(all.result);
    });
    const write = db.transaction("docs", "readwrite");
    for (let i = 0; i < 800; i++)
      write
        .objectStore("docs")
        .put({ ...row, id: `${row.id}_${i}`, name: "a long name ".repeat(600) });
    await new Promise((resolve) => (write.oncomplete = resolve));
    db.close();
  });

test("a large copy is saved as a file before it can be used", async ({ page }) => {
  await grow(page);
  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: /Copy to/ }).click();
  const receiver = await popup;
  await useCopy(receiver).click({ timeout });
  await expect(receiver.getByRole("status")).toContainText("Save a file of it first");
  expect(await speed(receiver)).toBeNull();

  await receiver.getByRole("button", { name: "Save a file of this copy" }).click();
  const download = receiver.waitForEvent("download");
  await receiver.getByRole("link", { name: "Download the file of this copy" }).click();
  expect((await download).suggestedFilename()).toMatch(/-copy\.blipit$/);
  await useCopy(receiver).click();
  await expect(receiver.getByRole("status")).toContainText("saved and verified", { timeout });
});

test("the warning about a game here is not lost to another open tab", async ({ page, context }) => {
  const there = await context.newPage();
  await there.goto(to + "/recover/");
  await there.getByRole("button", { name: "Prepare backup" }).click();
  await expect(there.getByRole("link", { name: "Download backup" })).toBeVisible({ timeout });
  await seedSaveFixture(there, "sample-save.json");
  await there.goto(to + "/robots.txt");
  // Stands for a game open in another tab.
  await there.evaluate(
    () =>
      new Promise<void>((held) => {
        void navigator.locks.request("blipit-legends-progress", () => {
          held();
          return new Promise(() => {});
        });
      }),
  );

  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: /Copy to/ }).click();
  const receiver = await popup;
  await expect(useCopy(receiver)).toBeVisible({ timeout });
  await expect(receiver.getByText("couldn’t be checked")).toBeVisible();
  await useCopy(receiver).click();
  await expect(receiver.getByRole("status")).toContainText("Close the other Legends tabs");
  await there.close();

  await useCopy(receiver).click();
  await expect(receiver.getByRole("status")).toContainText("already a game on this address");
  await expect(receiver.getByText("Here now:")).toBeVisible();
  await useCopy(receiver).click();
  await expect(receiver.getByRole("status")).toContainText("saved and verified", { timeout });
});
