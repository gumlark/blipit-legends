import { expect, test } from "@playwright/test";
import { existsSync } from "node:fs";
import { resolve, sep } from "node:path";

// Exercise the real origins in a fresh browser context. All requests, including
// cross-origin ones, resolve to the local build or are aborted before the network.
test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: "block" });
test("a new address verifies the copy and preserves earlier progress", async ({
  context,
  page,
}, info) => {
  test.skip(!["desktop", "pixel-5"].includes(info.project.name), "Desktop and touch coverage.");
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
  await page.evaluate(() => {
    localStorage.setItem("speed", "3");
    localStorage.setItem("other", "never-transfer");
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
  const file = await link.evaluate((a) =>
    fetch((a as HTMLAnchorElement).href).then((r) => r.text()),
  );
  expect(file).not.toContain("never-transfer");
  expect(Object.keys(JSON.parse(file).body.data.tables)).toHaveLength(13);
  const opened = context.waitForEvent("page");
  const action = page.getByRole("button", { name: /Copy to/ });
  if (info.project.use.hasTouch) await action.tap();
  else await action.click();
  const receiver = await opened;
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
      sessionStorage.getItem("teamDraft:7"),
    ]),
  ).toEqual(["3", "{}"]);
  await receiver.goto(to + "/recover/");
  const upload = (content: string) =>
    receiver.locator("input[type=file]").setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(content),
    });
  await upload(file.replace("teamDraft:7", "teamDraft:8"));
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
});
