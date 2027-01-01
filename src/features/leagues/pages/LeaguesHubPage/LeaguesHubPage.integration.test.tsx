import "fake-indexeddb/auto";

import * as React from "react";

import { GameHistoryStore } from "@feat/careerStats/storage/gameHistoryStore";
import SeasonHomePage from "@feat/leagues/pages/SeasonHomePage";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { getRxStorageMemory } from "rxdb/plugins/storage-memory";
import { throwError } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type BallgameDb, getDb } from "@storage/db";
import type { SeasonRecord } from "@storage/types";
import { createTestDb } from "@test/helpers/db";

import LeaguesHubPage from "./index";

vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn() }));
vi.mock("@storage/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@storage/db")>()),
  getDb: vi.fn(),
}));

// The pages read what the stores wrote, and hear of a change. What they show otherwise is in
// LeaguesHubPage.test.tsx.
let db: BallgameDb;

const TEAMS = { owls: "Owls", suns: "Suns", kings: "Kings" };
type TeamKey = keyof typeof TEAMS;

/** A season in which only the given games were played. */
const addSeason = async (id: string, overrides: Partial<SeasonRecord> = {}) => {
  await db.seasons.insert({
    id,
    name: `Season ${id}`,
    status: "complete",
    createdAt: 1,
    completedAt: Date.UTC(2026, 11, 22, 12),
    championTeamId: `${id}_owls`,
    preset: "mini",
    seasonLength: "sprint",
    masterSeed: "seed",
    leagues: [],
    currentGameDay: 14,
    rulesetVersion: 1,
    ...overrides,
  });
  await db.seasonTeams.bulkInsert(
    Object.entries(TEAMS).map(([key, name]) => ({
      id: `${id}_${key}`,
      seasonId: id,
      leagueId: "lg",
      customTeamId: `ct_${key}`,
      rosterSnapshot: { city: "Reno", name, abbreviation: key.slice(0, 3).toUpperCase() },
      wins: 0,
      losses: 0,
      ties: 0,
      runDifferential: 0,
    })),
  );
};

type Side = [team: TeamKey, runs: number];

const addGame = (
  season: string,
  gameDay: number,
  [away, a]: Side,
  [home, h]: Side,
  { line = true, id = `${season}_g${gameDay}` } = {},
) =>
  db.seasonGames.insert({
    id,
    seasonId: season,
    gameDay,
    homeSeasonTeamId: `${season}_${home}`,
    awaySeasonTeamId: `${season}_${away}`,
    seriesId: "ser",
    status: "completed",
    boxscore: {
      homeScore: h,
      awayScore: a,
      ...(line && { lineScore: [[a, ...Array(8).fill(0)], [h]] }),
    },
    derivedSeed: "x",
  });

const addHomer = (gameId: string) =>
  GameHistoryStore.commitCompletedGame(
    gameId,
    {
      playedAt: 1,
      seed: "x",
      rngState: 1,
      homeTeamId: "ct_owls",
      awayTeamId: "ct_suns",
      homeScore: 1,
      awayScore: 0,
      innings: 9,
    },
    [
      {
        gameId,
        teamId: "ct_owls",
        opponentTeamId: "ct_suns",
        playerId: "p_zion",
        nameAtGameTime: "Zion Ellis",
        role: "batter",
        batting: {
          atBats: 4,
          hits: 1,
          walks: 0,
          strikeouts: 0,
          rbi: 1,
          singles: 0,
          doubles: 0,
          triples: 0,
          homers: 1,
          sacFlies: 0,
        },
      },
    ],
    [],
  );

const open = (path = "/leagues") => {
  const router = createMemoryRouter(
    [
      { path: "/leagues", element: <LeaguesHubPage /> },
      { path: "/leagues/:seasonId", element: <SeasonHomePage /> },
      { path: "*", element: <p>Elsewhere</p> },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return router;
};

describe("LeaguesHubPage, with a real database", () => {
  beforeEach(async () => {
    db = await createTestDb(getRxStorageMemory());
    vi.mocked(getDb).mockResolvedValue(db);
  });

  afterEach(async () => {
    cleanup();
    await db.close();
  });

  it.each([
    ["/leagues", "seasons", "Your leagues could not be read", "Who wins the pennant?"],
    ["/leagues/a", "seasonTeams", "This season could not be read", "Season not found"],
  ] as const)("on %s, doesn't take unread %s for none", async (path, unread, title, wrong) => {
    vi.spyOn(db[unread], "find").mockReturnValue({
      $: throwError(() => new Error("unreadable")),
    } as unknown as never);
    open(path);
    expect(await screen.findByRole("alert")).toHaveTextContent(title);
    expect(screen.queryByText(wrong)).toBeNull();
  });

  it("links the leaders to their season, and admits which games kept no stats", async () => {
    await addSeason("a");
    await addGame("a", 0, ["suns", 0], ["owls", 1]);
    await addGame("a", 1, ["suns", 0], ["owls", 9], { line: false });
    await addHomer("a_g0");
    const router = open();

    const leader = await screen.findByTestId("leader-hr");
    expect(leader).toHaveTextContent("Home runs1Zion EllisOWL");
    expect(screen.getByText("1 older game isn’t in these numbers.")).toBeVisible();
    // The game without a line score was never played, so it is no game to remember.
    expect(screen.getByTestId("best-game-biggest-win")).toHaveTextContent("Won by 1");
    fireEvent.click(leader);
    expect(router.state.location.pathname).toBe("/leagues/a/teams/a_owls/players/p_zion");
    expect(router.state.location.state).toEqual({ openedFrom: "Leagues" });
  });

  it("updates only the league that advanced, with its own season length", async () => {
    await addSeason("a", { status: "active", name: "Coast League", currentGameDay: 0 });
    await addSeason("b", {
      status: "active",
      name: "Hill League",
      currentGameDay: 0,
      seasonLength: "standard",
    });
    open();
    const card = (name: string) => screen.getByRole("region", { name });
    await screen.findByRole("region", { name: "Hill League" });
    expect(card("Hill League")).toHaveTextContent("Day 1 / 28");
    expect(card("Hill League")).toHaveTextContent("8 teams, 28 games each");
    expect(card("Coast League")).toHaveTextContent("Day 1 / 14");
    const hill = await db.seasons.findOne("b").exec();
    if (!hill) throw new Error("Missing league");
    await React.act(async () => {
      await hill.incrementalPatch({ currentGameDay: 1 });
    });
    await waitFor(() => expect(card("Hill League")).toHaveTextContent("Day 2 / 28"));
    expect(card("Coast League")).toHaveTextContent("Day 1 / 14");
  });

  it("moves the focus to a notice once an abandoned league's card is gone", async () => {
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function () {
      this.removeAttribute("open");
    };
    await addSeason("a", { status: "active", name: "Coast League" });
    await addSeason("b", { status: "active", name: "Hill League", createdAt: 2 });
    open();
    const coast = await screen.findByRole("region", { name: "Coast League" });
    fireEvent.click(within(coast).getByTestId("abandon-season-button"));
    const dialog = screen.getByRole("alertdialog", { name: "Abandon 'Coast League'?" });
    fireEvent.click(within(dialog).getByTestId("confirm-abandon-season"));
    const notice = await screen.findByText(/^You abandoned Coast League\./);
    await waitFor(() => expect(notice).toHaveFocus());
    expect(screen.getAllByTestId("hub-continue-card")).toHaveLength(1);
  });
});
