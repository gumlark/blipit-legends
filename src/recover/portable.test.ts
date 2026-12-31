import { encodeBackup } from "@gumlark/blipit-core/progress";
import { encodeFile } from "@gumlark/blipit-saves";
import { afterEach, describe, expect, it, vi } from "vitest";

import { COLLECTION_CONFIGS } from "@storage/db";
import { markEraseStarted } from "@storage/eraseMark";

import { backupFile, prepareHandoff, restore, review, reviewFile } from "./portable";
const make = () => ({
  prefs: { local: {}, tab: {} },
  tables: Object.fromEntries(
    Object.entries(COLLECTION_CONFIGS).map(([key, { schema }]) => [
      key,
      { version: schema.version, records: [] as object[] },
    ]),
  ),
});
const inspect = async (data: object) => review(await encodeBackup("legends", data));
describe("portable data review before opening a database", () => {
  it("matches file and handoff fingerprints and checks the baseball collection version", async () => {
    const data = make();
    const stamp = { game: "legends", kind: "progress", schemaVersion: 1, data } as const;
    const file = await encodeFile(stamp);
    expect((await reviewFile(file.buffer)).fingerprint).toBe((await inspect(data)).fingerprint);
    data.tables.seasons.version++;
    await expect(reviewFile((await encodeFile(stamp)).buffer)).rejects.toThrow(/version/);
  });
  it("checks each collection and ignores the time when comparing copies", async () => {
    const data = make();
    expect(Object.keys(data.tables)).toHaveLength(13);
    const first = await inspect(data);
    expect((await inspect(data)).fingerprint).toBe(first.fingerprint);
    data.tables.seasons.version++;
    await expect(inspect(data)).rejects.toThrow(/version/);
    delete data.tables.seasons;
    await expect(inspect(data)).rejects.toThrow(/incomplete/);
  });
  it("rejects malformed records and duplicate ids even when the checksum matches", async () => {
    const data = make();
    data.tables.engineGames.records.push({ id: "test" });
    await expect(inspect(data)).rejects.toThrow(/engineGames/);
    const row = {
      id: "test",
      seasonGameId: "sg",
      status: "live",
      updated: 10,
      format: 1,
      body: {},
    };
    data.tables.engineGames.records = [row];
    await expect(inspect(data)).resolves.toBeTruthy();
    data.tables.engineGames.records.push(row);
    await expect(inspect(data)).rejects.toThrow(/duplicate/);
  });
});

describe("after an erase that stopped halfway", () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("makes no copy of what is left, restores nothing, and creates no database", async () => {
    const request = await inspect(make());
    const open = vi.fn();
    vi.stubGlobal("indexedDB", { open, databases: vi.fn().mockResolvedValue([]) });
    markEraseStarted([]);
    await expect(backupFile()).rejects.toThrow("finish that first");
    await expect(prepareHandoff()).rejects.toThrow("finish that first");
    await expect(restore(request)).rejects.toThrow(/finish that first|Web Locks/);
    expect(open).not.toHaveBeenCalled();
  });
});
