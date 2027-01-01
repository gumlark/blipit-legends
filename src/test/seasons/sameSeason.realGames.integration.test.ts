/**
 * One season on two devices that have only its seed in common. One plays it straight through. The
 * other plays the games of each day backwards and is closed and opened again along the way.
 * Everything must be the same: scores, stat lines, pitchers' rest, standings, playoffs and champion.
 * Three days in a row and the playoffs are played pitch by pitch, on each device anew. The other
 * days, which add nothing new, are made up. sameSeason.integration.test.ts tells sooner which of
 * them goes wrong.
 */
import type { HeadlessGameOptions } from "@feat/gameplay/sim/headless";
import { LeagueStore } from "@feat/league/storage/leagueStore";
import { expect, it, vi } from "vitest";

import {
  describeSeason,
  expectSameSeason,
  newDevice,
  playInOtherOrder,
  startSeason,
} from "@test/helpers/wholeSeason";

vi.mock("@storage/db", async (importActual) => ({
  ...(await importActual<typeof import("@storage/db")>()),
  getDb: vi.fn(),
}));

/** The seeds of the made-up games. They are the same on every device. */
const madeUp = vi.hoisted(() => new Set<string>());
const played = vi.hoisted(() => ({ really: 0 }));
vi.mock("@feat/gameplay/engineAdapter", async (importActual) => {
  const actual = await importActual<typeof import("@feat/gameplay/engineAdapter")>();
  return {
    ...actual,
    runEngineGameSim: async (options: HeadlessGameOptions) => {
      if (madeUp.has(options.setup.seed))
        return (await import("../safetyNet/madeUpGame")).playMadeUpGame(options);
      played.really += 1;
      return actual.runEngineGameSim(options);
    },
  };
});

/** The app is closed and opened again during day 3. */
const REAL_DAYS = [2, 3, 4];

it("is the same season on two devices, whatever happens in between", async () => {
  const one = await newDevice();
  const { id } = await startSeason("two devices");
  for (const { gameDay, derivedSeed } of await LeagueStore.getSeasonGames(id))
    if (!REAL_DAYS.includes(gameDay)) madeUp.add(derivedSeed);
  await LeagueStore.playAhead({ seasonId: id, withPlayoffs: true });
  const straight = await describeSeason(one);
  expect(straight.champion).toBeTruthy();
  const really = played.really;
  // Three days of four games, and two or three of the final.
  expect(really).toBeGreaterThanOrEqual(14);
  const statLines = straight.rows.filter((row) => row.startsWith("batterGameStats"));
  expect(statLines.length).toBeGreaterThan(really * 17);

  const other = await newDevice();
  const { id: otherId } = await startSeason("two devices");
  expect(otherId).not.toBe(id);
  expectSameSeason(await describeSeason(await playInOtherOrder(other)), straight);
  expect(played.really).toBe(2 * really);
}, 240_000);
