import { CURRENT_RULESET_VERSION } from "@blipit/league";
import type { SeasonPlayerStateRecord, SeasonTeamRecord } from "@feat/league/storage/types";
import { readStored } from "@feat/league/utils/seasonLock";
import { describe, expect, it, vi } from "vitest";

import type { BallgameDb } from "@storage/db";
import type { TeamPitcherPlayer } from "@storage/types";
import { makePlayer, makeTeam } from "@test/helpers/customTeams";

import { seasonPitching, starterChoices } from "./starterChoices";

vi.mock(import("@feat/league/utils/seasonLock"), () => ({ readStored: vi.fn() }));

const db = {
  seasonPlayerState: "states",
  seasonGames: "games",
  pitcherGameStats: "lines",
} as unknown as BallgameDb;

const pitcher = (id: string, pitchingRole: TeamPitcherPlayer["pitchingRole"]) =>
  makePlayer({ id, name: `Name ${id}`, role: "pitcher", pitchingRole });
const rested = (playerId: string, days: number, availability: number, starts = 0) =>
  ({
    playerId,
    pitcherDaysRest: days,
    pitcherAvailability: availability,
    pitcherStartsThisSeason: starts,
  }) as SeasonPlayerStateRecord;

const choicesOf = async (pitchers: TeamPitcherPlayer[], states: SeasonPlayerStateRecord[]) => {
  vi.mocked(readStored).mockResolvedValue(states);
  const team = makeTeam({ roster: { schemaVersion: 1, lineup: [], bench: [], pitchers } });
  return starterChoices(db, "st_1", team, CURRENT_RULESET_VERSION);
};

describe("starterChoices", () => {
  it("lists the starters in roster order: who is next, and when a tired one is ready", async () => {
    const choices = await choicesOf(
      [
        pitcher("ace", "SP"),
        pitcher("one", "SP"),
        pitcher("two", "SP"),
        pitcher("closer", "RP"),
        pitcher("rp", "RP"),
      ],
      [
        rested("ace", 1, 0.2, 1),
        rested("one", 9, 1, 2),
        rested("two", 9, 1),
        rested("closer", 9, 1),
        rested("rp", 9, 1),
      ],
    );
    expect(readStored).toHaveBeenLastCalledWith(db.seasonPlayerState, { seasonTeamId: "st_1" });
    expect(choices).toEqual([
      // A starter is rested after three days.
      {
        ...{ id: "ace", name: "Name ace", daysSincePitching: 2 },
        ...{ readyIn: 2, isRested: false, isNext: false },
      },
      {
        ...{ id: "one", name: "Name one", daysSincePitching: 10 },
        ...{ readyIn: 0, isRested: true, isNext: false },
      },
      // Of the rested ones, the one with the fewest starts is next.
      {
        ...{ id: "two", name: "Name two", daysSincePitching: 10 },
        ...{ readyIn: 0, isRested: true, isNext: true },
      },
    ]);
  });

  it("offers one who does both beside a full rotation, once rested enough to start", async () => {
    const rotation = ["a", "b", "c", "d", "e"].map((id) => pitcher(id, "SP"));
    const states = rotation.map(({ id }) => rested(id, 9, 1));
    const both = pitcher("both", "SP/RP");
    const afterRest = async (days: number) =>
      (await choicesOf([...rotation, both], [...states, rested("both", days, 1)])).at(-1);
    // Ready to relieve again, but not to start.
    expect(await afterRest(2)).toMatchObject({ id: "both", isRested: false, readyIn: 1 });
    expect(await afterRest(3)).toMatchObject({ id: "both", isRested: true, readyIn: 0 });
  });

  it("is empty without a record of anyone's rest", async () => {
    expect(await choicesOf([pitcher("ace", "SP")], [])).toEqual([]);
  });
});

it("seasonPitching adds up what each pitcher did for the team, without the playoffs", async () => {
  const line = (playerId: string, outsPitched: number) => ({
    ...{ playerId, outsPitched, earnedRuns: 1, strikeoutsRecorded: 4 },
  });
  vi.mocked(readStored).mockImplementation(async (collection) =>
    (collection as unknown) === "games"
      ? [{ id: "sg_1" }, { id: "sg_2" }, { id: "s_1:final:1" }]
      : [line("ace", 18), line("closer", 3), line("ace", 21)],
  );
  const entry = { id: "st_1", seasonId: "s_1", customTeamId: "owls" } as SeasonTeamRecord;
  expect(Object.fromEntries(await seasonPitching(db, entry))).toEqual({
    ace: { outsPitched: 39, earnedRuns: 2, strikeouts: 8 },
    closer: { outsPitched: 3, earnedRuns: 1, strikeouts: 4 },
  });
  expect(readStored).toHaveBeenCalledWith(db.seasonGames, { seasonId: "s_1", status: "completed" });
  expect(readStored).toHaveBeenLastCalledWith(db.pitcherGameStats, {
    gameId: { $in: ["sg_1", "sg_2"] },
    teamId: "owls",
  });
});
