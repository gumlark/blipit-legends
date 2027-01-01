import { createFreshGameState } from "@feat/gameplay/context/initialState";
import { setUpGame } from "@feat/gameplay/sim/headless";
import { expect, it, vi } from "vitest";

import { makePlayer, makeTeam, rosterOf } from "@test/helpers/customTeams";

import { looksOfBoth, stateFor } from "./matchup";

vi.mock("@feat/gameplay/sim/headless", () => ({
  setUpGame: vi.fn<typeof setUpGame>(({ awayTeam, homeTeam }) =>
    createFreshGameState([awayTeam, homeTeam]),
  ),
}));

it("gives the chosen pitcher the mound and copies only the visiting hitter's roster", () => {
  const team = makeTeam({ id: "home", roster: rosterOf("home") });
  const battingTeam = makeTeam({ id: "visitors", roster: rosterOf("visitors") });
  const pitcherId = team.roster.pitchers[2]!.id;
  const batterId = battingTeam.roster.lineup[4]!.id;
  const before = structuredClone([team, battingTeam]);
  const state = stateFor({ team, battingTeam, pitcherId, batterId });
  expect(state.teams).toEqual(["visitors~2", "home"]);
  const { playerOverrides } = vi.mocked(setUpGame).mock.calls.at(-1)![0];
  expect(playerOverrides?.homePitchers?.[0]).toBe(pitcherId);
  expect(playerOverrides?.awayOrder?.[0]).toBe(batterId + "~2");
  expect(playerOverrides?.homeOrder).toEqual(team.roster.lineup.map(({ id }) => id));
  expect([team, battingTeam]).toEqual(before);
});

it("keeps the original batter in batting practice and copies the fielding side", () => {
  const team = makeTeam({ id: "club", roster: rosterOf("club") });
  team.roster.bench = [makePlayer({ id: "replacement" })];
  const pitcherId = team.roster.pitchers[1]!.id;
  const batterId = team.roster.lineup[3]!.id;
  const state = stateFor({ team, pitcherId, batterId });
  expect(state.teams).toEqual(["club", "club~2"]);
  const { playerOverrides } = vi.mocked(setUpGame).mock.calls.at(-1)![0];
  expect(playerOverrides?.awayOrder?.[0]).toBe(batterId);
  expect(playerOverrides?.homePitchers?.[0]).toBe(pitcherId + "~2");
  expect(playerOverrides?.homeOrder).not.toContain(batterId + "~2");
  expect(playerOverrides?.homeOrder).toContain("replacement~2");
});

it("finds the hitter's shirt number under the copied team and player IDs", () => {
  const team = makeTeam({ id: "club" });
  const saved = { club: { numbers: { batter: 17 }, abbreviation: "CLB" } };
  const looks = looksOfBoth(saved, team);
  expect(looks["club~2"]?.numbers?.["batter~2"]).toBe(17);
  expect(looks.club?.numbers?.batter).toBe(17);
  expect(looks["club~2"]?.abbreviation).toBe("CLB");
  expect(saved.club.numbers).toEqual({ batter: 17 });
});
