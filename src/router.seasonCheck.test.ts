import "fake-indexeddb/auto";

import type { HeadlessGameOptions } from "@feat/gameplay/sim/headless";
import { LeagueStore } from "@feat/league/storage/leagueStore";
import { withSeasonLock } from "@feat/league/utils/seasonLock";
import { sendEvent } from "@shared/utils/analytics";
import type { LoaderFunction } from "react-router";
import { matchRoutes } from "react-router";
import { expect, it, vi } from "vitest";

import { newDevice, readRows, startSeason } from "@test/helpers/wholeSeason";

vi.mock("@shared/utils/analytics", async (importActual) => ({
  ...(await importActual<object>()),
  sendEvent: vi.fn(),
}));
vi.mock("@storage/db", async (importActual) => ({
  ...(await importActual<typeof import("@storage/db")>()),
  getDb: vi.fn(),
}));
vi.mock("@feat/gameplay/engineAdapter", async (importActual) => ({
  ...(await importActual<typeof import("@feat/gameplay/engineAdapter")>()),
  runEngineGameSim: async (options: HeadlessGameOptions) =>
    (await import("./test/safetyNet/madeUpGame")).playMadeUpGame(options),
}));

const { router } = await import("./router");

/** Loads the page of a season as the app does, and waits for the check that runs beside it. */
const open = async (id: string) => {
  const { route, params } = matchRoutes(router.routes, `/leagues/${id}`)!.at(-1)!;
  await (route.loader as LoaderFunction)({ params } as never, undefined);
};
const checked = () => withSeasonLock(async () => {});
const problems = () =>
  vi.mocked(sendEvent).mock.calls.filter(([name]) => name === "league_problem");

it("finishes what the app was closed on before it looks for a problem", async () => {
  const db = await newDevice();
  const { id } = await startSeason("closed");
  for (const { id: gameId, gameDay } of await LeagueStore.getSeasonGames(id)) {
    if (gameDay === 0) await LeagueStore.simulateGame(id, gameId);
  }
  // The results were stored, and then the app was closed.
  await (await db.seasons.findOne(id).exec())!.incrementalPatch({ currentGameDay: 0 });
  const teams = await db.seasonTeams.find().exec();
  await Promise.all(teams.map((team) => team.incrementalPatch({ wins: 0, losses: 0 })));

  // Somebody else is playing: too early to tell.
  await withSeasonLock(() => open(id));
  await checked();
  expect(problems()).toEqual([]);

  await open(id);
  await vi.waitFor(async () => {
    await checked();
    expect((await readRows(db)).seasons[0].currentGameDay).toBe(1);
  });
  expect(problems()).toEqual([]);

  // Nothing repairs this one.
  await (await db.seasons.findOne(id).exec())!.incrementalPatch({ currentGameDay: 500 });
  await open(id);
  await vi.waitFor(() => expect(problems()).toHaveLength(1));
  expect(problems()[0][1]).toMatchObject({ problem: "stuck", status: "active", settled: "yes" });
});
