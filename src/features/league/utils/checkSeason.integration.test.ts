import "fake-indexeddb/auto";

import { withSeasonLock } from "@feat/league/utils/seasonLock";
import { sendEvent } from "@shared/utils/analytics";
import { beforeEach, expect, it, vi } from "vitest";

import { newDevice, startSeason } from "@test/helpers/wholeSeason";

import { checkOpenedSeason } from "./checkSeason";

vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn() }));
vi.mock("@storage/db", async (importActual) => ({
  ...(await importActual<typeof import("@storage/db")>()),
  getDb: vi.fn(),
}));

const start = async (seed: string) => {
  const db = await newDevice();
  const { id } = await startSeason(seed);
  vi.mocked(sendEvent).mockClear();
  return { db, id };
};

beforeEach(() => vi.mocked(sendEvent).mockClear());

it("reports a broken season once, by its size and what is wrong with it", async () => {
  const { db, id } = await start("broken");
  await (await db.seasons.findOne(id).exec())!.incrementalPatch({ currentGameDay: 5 });

  await checkOpenedSeason(db, id, true);
  await checkOpenedSeason(db, id, true);

  expect(vi.mocked(sendEvent).mock.calls).toEqual([
    [
      "league_problem",
      { teams: 8, games: expect.any(Number), problem: "stuck", status: "active", settled: "yes" },
    ],
  ]);
});

it("says nothing about a season in order, one that was given up or one that isn't there", async () => {
  const { db, id } = await start("fine");
  await checkOpenedSeason(db, id, true);
  await checkOpenedSeason(db, "s_none", true);
  const other = await start("given up");
  const season = (await other.db.seasons.findOne(other.id).exec())!;
  await season.incrementalPatch({ status: "abandoned", currentGameDay: 5 });
  await checkOpenedSeason(other.db, other.id, true);
  expect(sendEvent).not.toHaveBeenCalled();
});

it("waits for the next visit while games are being played", async () => {
  const { db, id } = await start("busy");
  await (await db.seasons.findOne(id).exec())!.incrementalPatch({ currentGameDay: 5 });

  await withSeasonLock(() => checkOpenedSeason(db, id, true));
  expect(sendEvent).not.toHaveBeenCalled();

  await checkOpenedSeason(db, id, true);
  expect(sendEvent).toHaveBeenCalledOnce();
});

it("looks again at a season that was in order the last time", async () => {
  const { db, id } = await start("breaks later");
  await checkOpenedSeason(db, id, true);
  expect(sendEvent).not.toHaveBeenCalled();
  await (await db.seasons.findOne(id).exec())!.incrementalPatch({ currentGameDay: 5 });
  await checkOpenedSeason(db, id, false);
  expect(sendEvent).toHaveBeenCalledExactlyOnceWith(
    "league_problem",
    expect.objectContaining({ problem: "stuck", settled: "no" }),
  );
});
