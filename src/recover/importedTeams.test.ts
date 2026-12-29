import "fake-indexeddb/auto";

import { CustomTeamStore } from "@feat/customTeams/storage/customTeamStore";
import { readFileSync } from "fs";
import path from "path";
import { DecompressionStream } from "stream/web";
import { afterEach, expect, it, vi } from "vitest";

import { _resetDbSingletonForTests, getDb } from "@storage/db";

import { backupFile, reviewFile } from "./portable";

/** Made by an older version, whose teams also had a `source`. */
const TEAM_FILE = readFileSync(
  path.join(__dirname, "../../e2e/fixtures/full-squad-teams.json"),
  "utf8",
);

vi.stubGlobal("DecompressionStream", DecompressionStream);
Object.defineProperty(navigator, "locks", {
  configurable: true,
  value: {
    request: async (_: string, ...rest: unknown[]) =>
      (rest.at(-1) as (lock: object) => unknown)({}),
  },
});

const backUp = async () => {
  await _resetDbSingletonForTests();
  const { progress } = await reviewFile(new Uint8Array(await backupFile()).buffer);
  return progress.tables;
};
const visitors = async () => {
  const doc = await (await getDb()).teams.findOne("ct_fixture_away_00").exec();
  return doc!.toJSON() as unknown as Record<string, unknown>;
};

afterEach(_resetDbSingletonForTests);

it("backs up teams that came from a team file", async () => {
  await CustomTeamStore.importCustomTeams(TEAM_FILE);
  const team = await visitors();
  expect(team).not.toHaveProperty("source");
  expect(team).not.toHaveProperty("roster");
  const { teams, players } = await backUp();
  expect(teams.records).toContainEqual(team);
  const { lineup, bench, pitchers } = (await CustomTeamStore.getCustomTeam("ct_fixture_away_00"))!
    .roster;
  const own = players.records.filter((row) => "teamId" in row && row.teamId === team.id);
  expect(own).toHaveLength([lineup, bench ?? [], pitchers].flat().length);
});

it("backs up teams that an older version imported with fields of its own", async () => {
  await CustomTeamStore.importCustomTeams(TEAM_FILE);
  const team = await visitors();
  const leftOver = { source: "custom", roster: { schemaVersion: 1, lineup: [], pitchers: [] } };
  await (await getDb()).teams.upsert({ ...team, ...leftOver } as never);
  expect(await visitors()).toMatchObject(leftOver);
  expect((await backUp()).teams.records).toContainEqual(team);
});
