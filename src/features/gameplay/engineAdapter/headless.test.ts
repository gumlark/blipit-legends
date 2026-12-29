import { advance, createGame } from "@blipit/engine";
import { setUpGame } from "@feat/gameplay/sim/headless";
import { summarizeGame } from "@feat/gameplay/sim/summarizeGame";
import { buildSetTeamsPayload } from "@feat/gameplay/utils/buildSetTeamsPayload";
import { getRngState, getSeed, reinitSeed, restoreRng } from "@shared/utils/rng";
import { describe, expect, it } from "vitest";

import type { ExhibitionGameSetup } from "@storage/types";
import { makeEngineTeams, startEngineGame } from "@test/helpers/engine";

import { runEngineGameSim } from "./headless";
import { loadGameEngine } from "./session";
import { setupFrom } from "./teams";

const teams = makeEngineTeams();
const setup: ExhibitionGameSetup & { seed: string } = {
  homeTeam: "home",
  awayTeam: "away",
  homeTeamLabel: "Hosts",
  awayTeamLabel: "Visitors",
  managedTeam: null,
  seed: "a1",
  seasonGameId: "sg_1",
  playerOverrides: {
    away: teams.playerOverrides[0],
    home: teams.playerOverrides[1],
    awayOrder: teams.lineupOrder[0],
    homeOrder: teams.lineupOrder[1],
    awayBench: teams.rosterBench[0],
    homeBench: teams.rosterBench[1],
    awayPitchers: teams.rosterPitchers[0],
    homePitchers: teams.rosterPitchers[1],
    awayHandedness: {},
    homeHandedness: {},
    startingPitcherIdx: [0, 0],
  },
};

describe("runEngineGameSim", () => {
  it.each([
    ["season-7:semi1:1", false],
    ["season-7:east-final:4", false],
    ["season-7:final:7", false],
    ["sg_1", true],
    [undefined, true],
  ] as const)("starts extra innings with the right bases for %s", (seasonGameId, placed) => {
    const fixture = { ...setup, seasonGameId };
    const watched = startEngineGame(1, buildSetTeamsPayload(fixture)).session().running.game.setup;
    const skipped = setupFrom(setUpGame(fixture), 1);
    for (const sheet of [watched, skipped]) {
      expect(sheet.rules.extraInningRunner).toBe(placed);
      // Run the actual half-start step on either side of a tied game.
      for (const batting of [0, 1] as const) {
        const before = createGame(sheet);
        before.now.inning = batting === 0 ? 9 : 10;
        before.now.batting = batting === 0 ? 1 : 0;
        const { now } = advance(before, { until: "phase" }).game;
        expect([now.inning, now.batting]).toEqual([10, batting]);
        expect(now.bases).toEqual([
          null,
          placed ? expect.objectContaining({ earned: false }) : null,
          null,
        ]);
      }
    }
  });

  it("plays the game that somebody who watches it sees", async () => {
    reinitSeed(setup.seed);
    const watched = startEngineGame(
      getSeed()!,
      buildSetTeamsPayload(setup),
      await loadGameEngine(),
    );
    watched.playOut();

    const { finalState } = await runEngineGameSim({ setup });
    expect(finalState).toEqual(watched.view());

    const { teams: books } = watched.session().running.book;
    const { officialScore, hits, battingOrder } = summarizeGame(finalState);
    expect(hits).toEqual(books.map((team) => team.hits));
    expect(officialScore?.errors).toEqual(books.map((team) => team.errors));
    expect(battingOrder).toEqual(books.map((team) => team.order));
    const decided = (id = "") =>
      books.flatMap(({ pitchers }) => (pitchers[id] ? [pitchers[id].decision] : []));
    expect(decided(officialScore?.winnerId)).toEqual(["win"]);
    expect(decided(officialScore?.loserId)).toEqual(["loss"]);
  }, 60_000);

  it("throws when it can't play the teams", async () => {
    const nobody = { ...setup.playerOverrides, awayOrder: [] };
    const game = runEngineGameSim({ setup: { ...setup, playerOverrides: nobody } });
    await expect(game).rejects.toThrow("Visitors: A lineup needs nine batters");
  });

  it("gives the page turns, and leaves the generator of a game on screen alone", async () => {
    reinitSeed("on screen");
    restoreRng(1234);
    let turns = 0;
    let isOver = false;
    const page = setInterval(() => turns++, 0);
    const game = runEngineGameSim({ setup }).then(() => (isOver = true));
    expect([isOver, getRngState()]).toEqual([false, 1234]);
    await game;
    clearInterval(page);
    expect(turns).toBeGreaterThan(3);
    expect(getRngState()).toBe(1234);
  }, 60_000);
});
