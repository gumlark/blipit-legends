import type { SeasonRecord } from "@feat/league/storage/types";
import { sendEvent } from "@shared/utils/analytics";
import { beforeEach, expect, it, vi } from "vitest";

import {
  reportLeagueAbandoned,
  reportLeagueFinished,
  reportLeagueProblem,
  reportLeagueStarted,
} from "./leagueReports";

vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn() }));
vi.mock("@blipit/league", async (original) => ({
  ...(await original<object>()),
  getTotalGameDays: () => 40,
}));

const SEASON = {
  id: "s_1",
  name: "My league",
  masterSeed: "secret",
  preset: "mini",
  seasonLength: "sprint",
  leagues: [
    { id: "l_1", name: "East", teamIds: ["a", "b", "c", "d"], dhEnabled: true },
    { id: "l_2", name: "West", teamIds: ["e", "f"], dhEnabled: true },
  ],
  currentGameDay: 10,
  userCustomTeamId: "a",
} as unknown as SeasonRecord;

beforeEach(() => vi.mocked(sendEvent).mockClear());

it("reports a league by its size only", () => {
  reportLeagueStarted(SEASON, "picked");
  reportLeagueStarted({ ...SEASON, userCustomTeamId: null }, "next");
  reportLeagueFinished(SEASON);
  reportLeagueAbandoned(SEASON);
  reportLeagueAbandoned({ ...SEASON, currentGameDay: 43 });
  reportLeagueProblem({ ...SEASON, status: "complete" }, "no_champion", true);
  expect(vi.mocked(sendEvent).mock.calls).toEqual([
    ["league_started", { teams: 6, games: 40, managed: "yes", how: "picked" }],
    ["league_started", { teams: 6, games: 40, managed: "no", how: "next" }],
    ["league_finished", { teams: 6, games: 40 }],
    ["league_abandoned", { teams: 6, games: 40, played_percent: 25 }],
    ["league_abandoned", { teams: 6, games: 40, played_percent: 100 }],
    [
      "league_problem",
      { teams: 6, games: 40, problem: "no_champion", status: "complete", settled: "yes" },
    ],
  ]);
});
