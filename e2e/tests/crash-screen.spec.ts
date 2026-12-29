import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const AXE = readFileSync(createRequire(__filename).resolve("axe-core/axe.min.js"), "utf8");

test("a crash can be reported, also after a reload", async ({ page }) => {
  await page.goto("/teams");
  await expect(page.getByTestId("manage-teams-screen")).toBeVisible();
  // As a browser's translation does, with elements that React wants to take away.
  await page.evaluate(() => {
    const root = document.getElementById("game")!;
    for (const element of [...root.querySelectorAll("*")])
      if (element.parentElement !== root && element.tagName !== "STYLE")
        element.replaceWith(element.cloneNode(true));
  });
  await page.evaluate(() => {
    history.pushState(null, "", "/contact");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  const screen = page.getByTestId("crash-screen");
  await expect(screen.getByRole("heading", { name: "Something went wrong" })).toBeFocused();
  await screen.getByText("See the report").click();
  const report = screen.getByRole("region", { name: "Crash report" });
  await expect(report).toContainText(/Error: NotFoundError: .+/);
  await expect(report).toContainText("before: page /teams");
  await page.evaluate(AXE);
  const violations = await page.evaluate(async () => {
    const { axe } = window as unknown as { axe: typeof import("axe-core") };
    return (await axe.run(document)).violations.map(({ id, nodes }) => [id, nodes[0].html]);
  });
  expect(violations).toEqual([]);

  await screen.getByRole("button", { name: /^Erase my data/ }).click();
  await page.getByRole("button", { name: "Keep my data" }).click();
  await screen.getByRole("button", { name: "Go to the home page" }).click();
  await expect(page.getByTestId("home-screen")).toBeVisible();

  await page.goto("/contact");
  const kept = page.getByRole("region", { name: "The game crashed on this device" });
  await expect(kept.getByRole("button", { name: "Copy crash report" })).toBeVisible();
  await kept.getByText("See the report").click();
  await expect(kept).toContainText("NotFoundError");
});
