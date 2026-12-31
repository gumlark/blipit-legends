import * as React from "react";

import type { TeamGame } from "@blipit/league";
import { type PlayerRecord, usePlayerRecord } from "@feat/careerStats/hooks/usePlayerRecord";
import { careerParts } from "@feat/careerStats/utils/gameChoices";
import type { SeasonRecord, SeasonTeamRecord } from "@feat/league/storage/types";
import { useSeasonContext } from "@feat/leagues/context/SeasonContext";
import { useStoredRecords } from "@feat/leagues/hooks/useStoredRecords";
import type { SeasonPlayerLocationState } from "@feat/leagues/utils/leaguePaths";
import { seasonPlayerPath, seasonTeamPath } from "@feat/leagues/utils/leaguePaths";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BatterGameStatRecord, PitcherGameStatRecord } from "@storage/types";

import SeasonPlayerPage from "./index";

vi.mock(import("@feat/leagues/context/SeasonContext"), () => ({
  SeasonContextProvider: ({ children }: React.PropsWithChildren) => children,
  useSeasonContext: vi.fn(),
}));
vi.mock(import("@feat/leagues/hooks/useStoredRecords"), () => ({ useStoredRecords: vi.fn() }));
vi.mock(import("@feat/careerStats/hooks/usePlayerRecord"), () => ({ usePlayerRecord: vi.fn() }));
vi.mock(import("@shared/hooks/useTeamDisplayNames"), () => {
  const none = new Map<string, string>();
  return { useTeamDisplayNames: () => none };
});

const SEASON = "s_1";
const TEAM = "st_us";

const season: SeasonRecord = {
  id: SEASON,
  name: "Tomato Ball",
  status: "active",
  createdAt: 1,
  preset: "mini",
  seasonLength: "sprint",
  masterSeed: "seed",
  leagues: [],
  currentGameDay: 3,
  rulesetVersion: 1,
};

const player = (id: string, name: string, role: "batter" | "pitcher", rest: object) => ({
  id,
  name,
  role,
  ...rest,
});
const team = (
  id: string,
  customTeamId: string,
  rosterSnapshot: Record<string, unknown>,
): SeasonTeamRecord => ({
  id,
  seasonId: SEASON,
  leagueId: "lg",
  customTeamId,
  rosterSnapshot,
  wins: 0,
  losses: 0,
  ties: 0,
  runDifferential: 0,
});
const seasonTeams = [
  team(TEAM, "ct_us", {
    city: "Gumbo",
    name: "Nibblers",
    lineup: [player("p_zion", "Zion Ellis", "batter", { position: "C" })],
    bench: [player("p_hayes", "Morgan Hayes", "batter", { position: "IF" })],
    pitchers: [player("p_west", "Indy West", "pitcher", { position: "P", pitchingRole: "SP" })],
  }),
  team("st_them", "ct_them", { city: "Harbor", name: "Gulls" }),
];

/** A game that is over: of the season on that day, or an exhibition. */
const game = (id: string, gameDay: number | null = null): TeamGame => ({
  id,
  kind: gameDay === null ? "exhibition" : "season",
  seasonId: gameDay === null ? null : SEASON,
  gameDay,
  playedAt: 1 + (gameDay ?? 0),
  runsFor: 3,
  runsAgainst: 1,
  isForfeit: false,
  decision: null,
  boxscore: null,
});

const lineOf = (gameId: string, playerId: string) => ({
  id: `${gameId}:${playerId}`,
  gameId,
  teamId: "ct_us",
  opponentTeamId: "ct_them",
  playerId,
  nameAtGameTime: playerId,
  createdAt: 1,
  schemaVersion: 1,
});
const batted = (gameId: string, hits: number): BatterGameStatRecord => ({
  ...lineOf(gameId, "p_zion"),
  role: "batter",
  batting: {
    atBats: 10,
    hits,
    walks: 0,
    strikeouts: 0,
    rbi: 0,
    singles: hits,
    doubles: 0,
    triples: 0,
    homers: 0,
    sacFlies: 0,
  },
});
const pitched = (gameId: string): PitcherGameStatRecord => ({
  ...lineOf(gameId, "p_west"),
  outsPitched: 27,
  battersFaced: 30,
  pitchesThrown: 100,
  hitsAllowed: 5,
  walksAllowed: 1,
  strikeoutsRecorded: 7,
  homersAllowed: 0,
  runsAllowed: 1,
  earnedRuns: 1,
  saves: 0,
  holds: 0,
  blownSaves: 0,
});

/** What the player did, with the games oldest first. */
const have = (games: TeamGame[], lines: Partial<Pick<PlayerRecord, "batting" | "pitching">>) => {
  const record: PlayerRecord = {
    batting: [],
    pitching: [],
    ...lines,
    seasonTeams,
    parts: careerParts({ games, seasons: [season], seasonTeams, playoffSeasonIds: new Set() }),
    teamGameCounts: new Map(),
  };
  vi.mocked(usePlayerRecord).mockReturnValue({ loading: false, record });
};

const PAGE_BEFORE = "/leagues/s_1/games/sg_1";

const open = (path: string, state: SeasonPlayerLocationState = null) => {
  const router = createMemoryRouter(
    [
      {
        path: "/leagues/:seasonId/teams/:seasonTeamId/players/:playerId",
        element: <SeasonPlayerPage />,
      },
      { path: "*", element: <p>Elsewhere</p> },
    ],
    { initialEntries: [PAGE_BEFORE, { pathname: path, state }], initialIndex: 1 },
  );
  render(<RouterProvider router={router} />);
  return router;
};

/** What each table on the page shows, as rows of cell texts under the header row. */
const tables = () =>
  screen.getAllByRole("table").map((table) =>
    within(table)
      .getAllByRole("row")
      .map((row) => [...row.children].map((cell) => cell.textContent)),
  );

const zion = seasonPlayerPath(SEASON, TEAM, "p_zion");

describe("SeasonPlayerPage", () => {
  beforeEach(() => {
    vi.mocked(useSeasonContext).mockReturnValue({ season, seasonTeams, loading: false });
    vi.mocked(useStoredRecords).mockReturnValue({ records: [], error: null, loading: false });
    have([], {});
  });

  it.each([
    ["Zion Ellis", "C", "p_zion"],
    ["Morgan Hayes", "IF", "p_hayes"],
    ["Indy West", "SP", "p_west"],
  ])("shows %s before the first game, and Back returns to the team", async (name, position, id) => {
    const router = open(seasonPlayerPath(SEASON, TEAM, id));
    expect(screen.getByRole("heading", { name })).toBeInTheDocument();
    expect(screen.getByText(position)).toBeInTheDocument();
    expect(screen.getByText(/No games yet/)).toBeInTheDocument();
    expect(usePlayerRecord).toHaveBeenLastCalledWith(id);

    fireEvent.click(screen.getByRole("button", { name: "Back to Gumbo Nibblers" }));
    await waitFor(() => expect(router.state.location.pathname).toBe(seasonTeamPath(SEASON, TEAM)));
  });

  it("shows the number the player wears now", () => {
    const saved = { id: "p_zion", teamId: "ct_us", section: "lineup", jerseyNumber: 7 };
    vi.mocked(useStoredRecords).mockImplementation((collection) => ({
      records: (collection === "players" ? [saved] : []) as never[],
      error: null,
      loading: false,
    }));
    open(zion);
    expect(screen.getByTestId("shirt-number")).toHaveTextContent("7");
  });

  it("starts with this season's games, on a card with the whole career", async () => {
    have([game("game_1"), game("sg_early", 0), game("sg_late", 2)], {
      batting: [batted("game_1", 9), batted("sg_early", 1), batted("sg_late", 3)],
    });
    open(zion);

    await screen.findByText("Career");
    expect(screen.getByRole("status")).toHaveTextContent("Tomato Ball, Season 1: 2 games");
    const [card, log] = tables();
    // Exhibitions stand apart.
    expect(card.slice(1).map((row) => [row[0], ...row.slice(1, 4), row.at(-1)])).toEqual([
      ["Tomato Ball", "Tomato Ball"],
      ["Season 1Playing now", "2", "20", "4", ".200"],
      ["CareerRegular seasons", "2", "20", "4", ".200"],
      ["Exhibitions", "1", "10", "9", ".900"],
    ]);
    expect(log[0][0]).toBe("Day");
    // The latest first, with the name of a team that no longer exists.
    expect(log.slice(1).map((row) => row.slice(0, 2))).toEqual([
      ["3", "Harbor Gulls"],
      ["1", "Harbor Gulls"],
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Exhibitions" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Exhibitions: 1 game"),
    );
    expect(tables()[1][0][0]).toBe("Date");
  });

  it("says so when the player has no games this season", async () => {
    have([game("game_1")], { batting: [batted("game_1", 9)] });
    open(zion);
    await screen.findByText("Exhibitions");
    expect(screen.getByRole("status")).toHaveTextContent(
      "No regular-season games this season. All games: 1 game",
    );
  });

  it("never says that nothing is there while it is still looking for the season", () => {
    vi.mocked(useSeasonContext).mockReturnValue({ season: null, seasonTeams: [], loading: true });
    open(zion);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByText(/not found|no games yet/i)).toBeNull();
  });

  it("never says that nothing is there while it is still looking for the games", () => {
    const { record } = usePlayerRecord("p_zion");
    vi.mocked(usePlayerRecord).mockReturnValue({ loading: true, record });
    open(zion);
    expect(screen.getByRole("button", { name: "Next player" })).toBeEnabled();
    expect(screen.queryByText(/not found|no games yet/i)).toBeNull();
  });

  it("shows a pitcher's pitching", async () => {
    have([game("sg_1", 0)], { pitching: [pitched("sg_1")] });
    open(seasonPlayerPath(SEASON, TEAM, "p_west"));

    expect(await screen.findByRole("table", { name: "Pitching by season" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Batting" })).not.toBeInTheDocument();
    const [header, , season] = tables()[0];
    expect(header.slice(0, 3)).toEqual(["Season", "G", "IP"]);
    expect(season.slice(1, 3)).toEqual(["1", "9.0"]);
  });

  it("goes through the team without adding steps to Back", async () => {
    const router = open(zion, { openedFrom: "Box score" });
    expect(await screen.findByRole("button", { name: "Previous player" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next player" }));
    fireEvent.click(await screen.findByRole("button", { name: "Next player" }));

    expect(await screen.findByRole("heading", { name: /Indy West/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next player" })).toBeDisabled();
    expect(router.state.historyAction).toBe("REPLACE");

    fireEvent.click(screen.getByRole("button", { name: "Back to Box score" }));
    await waitFor(() => expect(router.state.location.pathname).toBe(PAGE_BEFORE));
    // Not a new visit, which would open at the top.
    expect(router.state.historyAction).toBe("POP");
  });

  it("says so when the player isn't on the team", async () => {
    open(seasonPlayerPath(SEASON, TEAM, "nobody"));
    expect(await screen.findByText("Player not found")).toBeInTheDocument();
  });
});
