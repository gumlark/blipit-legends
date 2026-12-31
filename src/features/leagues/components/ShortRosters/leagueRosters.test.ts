import { findPlayingTeams } from "@feat/league/storage/playingTeams";
import { storedRosters, storedTeams } from "@feat/league/storage/storedTeams";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeTeam, rosterOf } from "@test/helpers/customTeams";

import { leagueRosters, needsPlayers } from "./leagueRosters";

vi.mock(import("@storage/db"), () => ({ getDb: vi.fn() }));
vi.mock(import("@feat/league/storage/playingTeams"), () => ({ findPlayingTeams: vi.fn() }));
vi.mock(import("@feat/league/storage/storedTeams"), () => ({
  storedRosters: vi.fn(),
  storedTeams: vi.fn(),
}));

const owls = makeTeam({ id: "owls", city: "Reno", name: "Owls", updatedAt: "yesterday" });
const suns = makeTeam({ id: "suns", city: "Reno", name: "Suns" });
const rosters = new Map([owls, suns].map(({ id }) => [id, rosterOf(id)]));

describe("leagueRosters", () => {
  beforeEach(() => {
    vi.mocked(storedTeams).mockResolvedValue(new Map([owls, suns].map((team) => [team.id, team])));
    vi.mocked(storedRosters).mockResolvedValue(rosters);
    vi.mocked(findPlayingTeams).mockResolvedValue({ playingIds: [], problem: null });
  });

  it("gives every team with the players it has now, in the order asked for", async () => {
    const teams = await leagueRosters(["suns", "owls"]);
    expect(teams.map(({ id, name }) => [id, name])).toEqual([
      ["suns", "Reno Suns"],
      ["owls", "Reno Owls"],
    ]);
    expect(teams[1]).toMatchObject({ updatedAt: "yesterday", roster: rosters.get("owls") });
  });

  it("gives none when a team was deleted or is playing, which comes first", async () => {
    expect(await leagueRosters(["owls", "gone"])).toEqual([]);
    vi.mocked(findPlayingTeams).mockResolvedValue({ playingIds: ["suns"], problem: "Busy" });
    expect(await leagueRosters(["owls", "suns"])).toEqual([]);
  });
});

it("needsPlayers is true below 26 players, and for 26 who can't play a game", () => {
  expect(needsPlayers({ roster: rosterOf("a") })).toBe(false);
  expect(needsPlayers({ roster: rosterOf("a", 12) })).toBe(true);
  const { lineup, bench = [], ...rest } = rosterOf("a");
  const noPitchers = { ...rest, lineup, bench: [...bench, ...bench, ...lineup, ...lineup] };
  expect(needsPlayers({ roster: { ...noPitchers, pitchers: [] } })).toBe(true);
});
