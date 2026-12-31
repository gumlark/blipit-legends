import type { TeamGame } from "@blipit/league";
import { type CareerGames, loadCareerGames } from "@feat/careerStats/storage/careerGames";
import { withDecisions } from "@feat/careerStats/storage/decisions";
import { GameHistoryStore } from "@feat/careerStats/storage/gameHistoryStore";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BatterGameStatRecord, PitcherGameStatRecord } from "@storage/types";

import { usePlayerRecord } from "./usePlayerRecord";

vi.mock(import("@feat/careerStats/storage/careerGames"), () => ({ loadCareerGames: vi.fn() }));
vi.mock(import("@feat/careerStats/storage/decisions"), () => ({ withDecisions: vi.fn() }));
vi.mock("@feat/careerStats/storage/gameHistoryStore", () => ({
  GameHistoryStore: {
    getPlayerCareerBatting: vi.fn(),
    getPlayerCareerPitching: vi.fn(),
  } satisfies Partial<typeof GameHistoryStore>,
}));

const game = (id: string, seasonId: string | null, playedAt: number): TeamGame => ({
  ...{ id, seasonId, playedAt, kind: seasonId ? "season" : "exhibition", gameDay: 0 },
  ...{ runsFor: 1, runsAgainst: 0, isForfeit: false, decision: null, boxscore: null },
});
const playoffGame: TeamGame = { ...game("s_1:final:1", "s_1", 3), kind: "playoffs" };
const batted = (gameId: string, teamId: string) => ({ gameId, teamId }) as BatterGameStatRecord;
const pitched = (gameId: string, teamId: string) => ({ gameId, teamId }) as PitcherGameStatRecord;
const idsOf = (lines: { gameId: string }[]) => lines.map(({ gameId }) => gameId);

const season = { id: "s_1", name: "Spring", status: "complete", championTeamId: "st_new" };
/** The player was on "old" in the season, which "new" won, and went there afterwards. */
const career = {
  seasons: [{ ...season, createdAt: 1, leagues: [] }],
  seasonTeams: [
    { id: "st_old", seasonId: "s_1", customTeamId: "old" },
    { id: "st_new", seasonId: "s_1", customTeamId: "new" },
  ],
  // The newer team first, so that the order isn't right by itself.
  gamesOf: new Map([
    ["new", [game("sg_2", "s_1", 2), game("sg_3", "s_1", 3), game("game_1", null, 4)]],
    ["old", [game("sg_1", "s_1", 1), game("sg_2", "s_1", 2), playoffGame]],
  ]),
} as unknown as CareerGames;

const open = async () => {
  const { result } = renderHook(() => usePlayerRecord("ace"));
  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.loading).toBe(false));
  return result.current.record;
};

describe("usePlayerRecord", () => {
  beforeEach(() => {
    vi.mocked(loadCareerGames).mockResolvedValue(career);
    vi.mocked(withDecisions).mockImplementation(async (games) => games);
    vi.mocked(GameHistoryStore.getPlayerCareerBatting).mockResolvedValue([
      batted("game_1", "new"),
      batted("sg_open", "new"),
      batted("sg_1", "old"),
    ]);
    vi.mocked(GameHistoryStore.getPlayerCareerPitching).mockResolvedValue([pitched("sg_1", "old")]);
  });

  it("has the lines of finished games only, oldest first", async () => {
    const { batting, pitching, parts } = await open();
    expect(loadCareerGames).toHaveBeenCalledWith(["new", "old"]);
    expect(idsOf(batting)).toEqual(["sg_1", "game_1"]);
    expect(idsOf(pitching)).toEqual(["sg_1"]);
    expect(parts.all.games.map(({ id }) => id)).toEqual(["sg_1", "game_1"]);
    // Only a pitcher can win or lose a game.
    const [, asked] = vi.mocked(withDecisions).mock.lastCall!;
    expect([...asked]).toEqual(["sg_1"]);
  });

  it("judges a season by the team the player was on, not by a later one", async () => {
    const { parts, teamGameCounts } = await open();
    // The game of the playoffs isn't one of the season's.
    expect(Object.fromEntries(teamGameCounts)).toEqual({ s_1: 2 });
    expect(parts.leagues[0].seasons[0].isChampion).toBe(false);
  });

  it("is empty when the stats can't be read", async () => {
    vi.mocked(loadCareerGames).mockRejectedValue(new Error("disk"));
    expect(await open()).toMatchObject({ batting: [], pitching: [], seasonTeams: [] });
  });

  it("never shows one player's record for the next, and has none without a player", async () => {
    const { result, rerender } = renderHook(({ id }) => usePlayerRecord(id), {
      initialProps: { id: "ace" as string | undefined },
    });
    await waitFor(() => expect(result.current.record.batting).toHaveLength(2));
    rerender({ id: "next" });
    expect(result.current).toMatchObject({ loading: true, record: { batting: [] } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    rerender({ id: undefined });
    expect(result.current).toMatchObject({ loading: false, record: { batting: [] } });
  });
});
