/**
 * The demo teams have to be the same on every device and in every version, so everything that is
 * saved about them is recorded here. New faces, another way to draw bodies or other ids must not
 * change it. Record it again only when a demo team is meant to change, and then think of the
 * devices that have it already: see `updateDemoTeams`.
 */
import { demoTeamInput } from "@feat/customTeams/generation/demoRoster";
import { DEMO_TEAMS } from "@feat/customTeams/generation/demoTeams";
import { makeCustomTeamStore } from "@feat/customTeams/storage/customTeamStore";
import path from "node:path";
import { getRxStorageMemory } from "rxdb/plugins/storage-memory";
import { afterEach, beforeEach, expect, it } from "vitest";

import type { BallgameDb } from "@storage/db";
import { createTestDb } from "@test/helpers/db";

let db: BallgameDb;

beforeEach(async () => {
  db = await createTestDb(getRxStorageMemory());
});
afterEach(async () => {
  await db.close();
});

const withoutTimes = (record: object) => ({ ...record, createdAt: "", updatedAt: "" });

it("saves both demo teams just as recorded", async () => {
  const store = makeCustomTeamStore(() => Promise.resolve(db));
  for (const def of DEMO_TEAMS)
    await store.createCustomTeam(demoTeamInput(def), { id: def.demoId });
  const teams = await db.teams.find({ sort: [{ id: "asc" }] }).exec();
  const players = await db.players.find({ sort: [{ id: "asc" }] }).exec();
  const lines = [...teams, ...players].map((doc) => JSON.stringify(withoutTimes(doc.toJSON())));
  expect(lines).toHaveLength(2 + 2 * 26);
  await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot(
    path.join(__dirname, "demoTeams-now.jsonl"),
  );
});
