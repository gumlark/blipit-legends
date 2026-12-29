import { decodeFile } from "@gumlark/blipit-saves";
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

import { resetAppState, seedRxdbDocuments } from "../utils/helpers";

test("a team that an older version imported from a file can be backed up", async ({ page }) => {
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
});
