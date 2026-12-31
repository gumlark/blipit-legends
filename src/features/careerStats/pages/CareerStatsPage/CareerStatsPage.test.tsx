import * as React from "react";

import { teamGames } from "@blipit/league";
import { loadCareerGames, loadTeamLines } from "@feat/careerStats/storage/careerGames";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { of } from "rxjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { type BallgameDb, getDb } from "@storage/db";
import type {
  BatterGameStatRecord,
  CompletedGameRecord,
  PitcherGameStatRecord,
  SeasonGameRecord,
  SeasonRecord,
  SeasonTeamRecord,
  TeamPlayer,
  TeamWithRoster,
} from "@storage/types";
import { addGame, addLongCareer, addSeason } from "@test/helpers/careers";

import CareerStatsPage from "./index";

vi.mock(import("@storage/db"), () => ({ getDb: vi.fn() }));
vi.mock(import("@feat/careerStats/storage/careerGames"), () => ({
  loadCareerGames: vi.fn(),
  loadTeamLines: vi.fn(),
}));
vi.mock(import("@shared/hooks/useCustomTeams"), () => ({ useCustomTeams: vi.fn() }));

/** What is stored, as plain rows. */
const emptyRows = () => ({
  seasons: [] as SeasonRecord[],
  seasonTeams: [] as SeasonTeamRecord[],
  seasonGames: [] as SeasonGameRecord[],
  completedGames: [] as CompletedGameRecord[],
  batterGameStats: [] as BatterGameStatRecord[],
  pitcherGameStats: [] as PitcherGameStatRecord[],
});
let rows = emptyRows();

/** Takes what the helpers put into a database, and keeps it in `rows`. */
const collector = Object.fromEntries(
  (Object.keys(rows) as (keyof typeof rows)[]).map((name) => {
    const add = async (added: object[]) => void (rows[name] as object[]).push(...added);
    return [name, { insert: (row: object) => add([row]), bulkInsert: add }];
  }),
) as unknown as BallgameDb;

const team = (id: string, name: string): TeamWithRoster => ({
  id,
  name,
  nameLowercase: name.toLowerCase(),
  schemaVersion: 1,
  createdAt: "2024-01-01T00:00:00.000Z",
  updatedAt: "2024-01-01T00:00:00.000Z",
  roster: { schemaVersion: 1, lineup: [], bench: [], pitchers: [] },
  metadata: { archived: false },
});

const haveTeams = (...teams: TeamWithRoster[]) =>
  vi.mocked(useCustomTeams).mockReturnValue({
    teams,
    loading: false,
  } as unknown as ReturnType<typeof useCustomTeams>);

const open = (path = "/stats/us") => {
  const router = createMemoryRouter(
    [
      { path: "/stats", element: <CareerStatsPage /> },
      { path: "/stats/:teamId", element: <CareerStatsPage /> },
      { path: "*", element: <p>Elsewhere</p> },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return router;
};

const rowsOf = (table: HTMLElement) =>
  within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) => [...row.children].map((cell) => cell.textContent));

const names = (label: string) =>
  rowsOf(screen.getByRole("table", { name: label })).map(([name]) => name);

const seasonTable = () => screen.findByTestId("season-by-season");
const pressed = () => screen.getByTestId("season-by-season").querySelector("[aria-pressed=true]");

describe("CareerStatsPage", () => {
  beforeEach(() => {
    rows = emptyRows();
    // The page also follows which teams have a finished game.
    const finished = () => of(rows.completedGames.map((row) => ({ toJSON: () => row })));
    vi.mocked(getDb).mockResolvedValue({
      completedGames: { find: () => ({ $: finished() }) },
    } as unknown as BallgameDb);
    vi.mocked(loadCareerGames).mockImplementation(async (teamIds) => ({
      seasons: rows.seasons,
      seasonTeams: rows.seasonTeams.filter(({ customTeamId }) => teamIds.includes(customTeamId)),
      gamesOf: new Map(teamIds.map((id) => [id, teamGames(id, rows)])),
    }));
    const ofTeam = (id: string) => (line: { teamId: string }) => line.teamId === id;
    vi.mocked(loadTeamLines).mockImplementation(async (teamId) => ({
      batting: rows.batterGameStats.filter(ofTeam(teamId)),
      pitching: rows.pitcherGameStats.filter(ofTeam(teamId)),
    }));
    haveTeams(team("us", "Nibblers"), team("them", "Gulls"));
  });

  describe("without games", () => {
    it("says so when there are no teams", async () => {
      haveTeams();
      open("/stats");
      expect(await screen.findByTestId("career-stats-no-teams")).toBeInTheDocument();
    });

    it("offers a game when the team hasn't played, with no zeros and nothing to pick", async () => {
      const router = open();
      expect(await screen.findByTestId("career-stats-empty-no-games")).toBeInTheDocument();
      expect(screen.queryByTestId("team-summary-section")).not.toBeInTheDocument();
      expect(screen.queryByTestId("season-by-season")).not.toBeInTheDocument();
      expect(screen.queryByTestId("career-games-select")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Play a game" }));
      await waitFor(() => expect(router.state.location.pathname).toBe("/exhibition/new"));
    });
  });

  it("opens the editor and another team, leaving Home to the header", async () => {
    const router = open();
    fireEvent.change(await screen.findByTestId("career-stats-team-select"), {
      target: { value: "them" },
    });
    await waitFor(() => expect(router.state.location.pathname).toBe("/stats/them"));
    fireEvent.click(await screen.findByTestId("career-stats-edit-team-button"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/teams/them/edit"));
    await router.navigate("/stats/us");
    expect(await screen.findByTestId("career-stats-page")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /go back to home/i })).not.toBeInTheDocument();
  });

  it("shows a renamed player's new name, and the last name of one who left", async () => {
    const us = team("us", "Nibblers");
    us.roster.lineup = [{ id: "stays", name: "Ann Stone" } as TeamPlayer];
    haveTeams(us);
    const line = { atBats: 4, hits: 2 };
    await addGame(collector, { id: "game_1", batting: { stays: line, left: line } });
    open();
    const table = await screen.findByRole("table", { name: "Batting by player" });
    const shown = rowsOf(table).map(([name]) => name);
    expect(shown).toHaveLength(2);
    expect(shown).toEqual(
      expect.arrayContaining([expect.stringMatching(/Ann Stone$/), "Name left"]),
    );
  });

  it("opens on a team that has played", async () => {
    haveTeams(team("a_new", "Newcomers"), team("us", "Nibblers"));
    await addGame(collector, { id: "game_1", home: "us", away: "Mets" });
    const router = open("/stats");
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/stats\/(us|Mets)$/));
  });

  it("offers teams that are only in the history", async () => {
    await addGame(collector, { id: "game_1", home: "us", away: "Mets" });
    open();
    const select = await screen.findByTestId("career-stats-team-select");
    await waitFor(() => expect(select.querySelector('option[value="Mets"]')).toBeInTheDocument());
  });

  describe("with exhibitions only", () => {
    beforeEach(() =>
      addGame(collector, {
        id: "game_1",
        batting: {
          ann: { atBats: 4, hits: 1, homers: 1 },
          bob: { atBats: 4, hits: 3 },
        },
        pitching: {
          cy: { outsPitched: 0, strikeoutsRecorded: 1 },
          dee: { outsPitched: 27, strikeoutsRecorded: 9 },
        },
      }),
    );

    it("shows no table of seasons and no picker", async () => {
      open();
      expect(await screen.findByRole("table", { name: "Batting by player" })).toBeInTheDocument();
      expect(screen.queryByTestId("season-by-season")).not.toBeInTheDocument();
      expect(screen.queryByTestId("career-games-select")).not.toBeInTheDocument();
    });

    it.each(["click", "keyboard"])("sorts both tables by %s", async (way) => {
      const sort = (name: RegExp) => {
        const header = screen.getByRole("columnheader", { name });
        if (way === "click") fireEvent.click(header);
        else fireEvent.keyDown(header, { key: "Enter" });
      };
      open();
      await screen.findByRole("table", { name: "Batting by player" });
      sort(/^HR/);
      expect(names("Batting by player")).toEqual(["Name ann", "Name bob"]);
      sort(/^H($|\W)/);
      expect(names("Batting by player")).toEqual(["Name bob", "Name ann"]);

      fireEvent.click(screen.getByTestId("career-stats-pitching-tab"));
      sort(/^K/);
      const [first, second] = rowsOf(screen.getByRole("table", { name: "Pitching by player" }));
      expect(first[0]).toBe("Name dee");
      // Nobody has an ERA without getting an out.
      expect(second).toContain("—");
    });

    it("opens a player, from the table and from the leaders", async () => {
      const router = open();
      fireEvent.click(await screen.findByRole("button", { name: "Name bob" }));
      await waitFor(() => expect(router.state.location.pathname).toBe("/stats/us/players/bob"));
      await router.navigate(-1);
      fireEvent.click(await screen.findByTestId("hr-leader-card"));
      await waitFor(() => expect(router.state.location.pathname).toBe("/stats/us/players/ann"));
    });
  });

  it("says so when the picked games have no player stats", async () => {
    await addGame(collector, { id: "game_1" });
    open();
    expect(await screen.findByTestId("career-stats-empty-headless-only")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("1 game, 1 of them without player stats");
  });

  describe("with a long career", () => {
    beforeEach(() => addLongCareer(collector));

    it("breaks the record down by league and season, and it adds up", async () => {
      open();
      const table = await seasonTable();
      fireEvent.click(screen.getByRole("button", { name: "Show all 17 seasons" }));
      const rows = rowsOf(table);
      const wins = (label: string) =>
        rows.filter(([name]) => name === label).map(([, record]) => record);

      // The league that played last comes first, and its latest season.
      expect(rows.slice(0, 5).map(([name]) => name)).toEqual([
        "Gamma League",
        "Season 3Playing now",
        "Season 2",
        "Season 1",
        "All seasons",
      ]);
      expect(wins("All seasons")).toEqual(["3-3", "4-4", "11-10"]);
      expect(wins("Season 10Champions")).toEqual(["1-1"]);
      expect(wins("Playoffs")).toEqual(["1-0"]);
      expect(wins("Season 2Abandoned")).toEqual(["1-1"]);
      expect(wins("Season 3")).toEqual(["1-1", "2-1"]);
      expect(wins("Older league gamesTheir season isn't on this device")).toEqual(["1-0"]);
      expect(wins("Exhibitions")).toEqual(["1-1"]);
      expect(rows.at(-1)![1]).toBe("21-18");
      expect(screen.getByTestId("summary-gp")).toHaveTextContent("39");
    });

    it("starts short, and opens up", async () => {
      open();
      const table = await seasonTable();
      const count = () => rowsOf(table).filter(([name]) => /^Season/.test(name!)).length;
      expect(count()).toBe(3);
      fireEvent.click(screen.getByRole("button", { name: "Show all 17 seasons" }));
      expect(count()).toBe(17);
      fireEvent.click(screen.getByRole("button", { name: "Show fewer seasons" }));
      expect(count()).toBe(3);
    });

    it("changes every number with the games, from the table and from the picker", async () => {
      const router = open();
      await seasonTable();
      expect(pressed()).toHaveTextContent("All games");
      fireEvent.click(screen.getByRole("button", { name: /^Gamma League, Season 2/ }));

      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("Gamma League, Season 2: 2 games"),
      );
      expect(router.state.location.search).toBe("?games=season%3AGamma2");
      expect(screen.getByTestId("career-games-select")).toHaveValue("season:Gamma2");
      const [bat] = rowsOf(screen.getByRole("table", { name: "Batting by player" }));
      expect(bat.slice(0, 4)).toEqual(["Name bat", "2", "8", "3"]);

      fireEvent.change(screen.getByTestId("career-games-select"), {
        target: { value: "playoffs:Alpha10" },
      });
      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(
          "Alpha League, Season 10, playoffs: 1 game",
        ),
      );
      expect(screen.getByTestId("summary-wl")).toHaveTextContent("1-0");
      // A row that was folded away shows when it is picked.
      expect(pressed()).toHaveTextContent("Playoffs");

      fireEvent.change(screen.getByTestId("career-games-select"), { target: { value: "all" } });
      await waitFor(() => expect(router.state.location.search).toBe(""));
    });

    it("counts a forfeit, and doesn't call its stats missing", async () => {
      open("/stats/us?games=season:Alpha3");
      await seasonTable();
      expect(screen.getByRole("status")).toHaveTextContent(/^Alpha League, Season 3: 3 games$/);
    });

    it("falls back to all games when the address names a season of another team", async () => {
      open("/stats/us?games=season:nobody");
      await seasonTable();
      expect(screen.getByRole("status")).toHaveTextContent("All games: 39 games");
    });
  });

  it("tells two leagues of the same name apart", async () => {
    for (const [id, createdAt] of [
      ["s_1", Date.UTC(2026, 4, 5, 12)],
      ["s_2", Date.UTC(2026, 6, 9, 12)],
    ] as const) {
      await addSeason(collector, { id, name: "Summer", createdAt, teamIds: ["us", "them"] });
      await addGame(collector, { id: `sg_${id}`, seasonId: id });
    }
    open();
    const table = await seasonTable();
    expect(within(table).getByText("Summer (May 5, 2026)")).toBeInTheDocument();
    expect(within(table).getByText("Summer (Jul 9, 2026)")).toBeInTheDocument();
  });

  it("names a league after its first season, also when only a later one is known", async () => {
    const name = "Coast League · Season 2";
    const teamIds = ["us", "them"];
    await addSeason(collector, { id: "s_2", name, number: 2, firstSeasonId: "s_1", teamIds });
    await addGame(collector, { id: "sg_1", seasonId: "s_2" });
    await addGame(collector, { id: "s_gone:final:1" });
    open("/stats/us?games=season:s_2");
    const table = await seasonTable();
    expect(screen.getByRole("status")).toHaveTextContent("Coast League, Season 2: 1 game");
    expect(within(table).getByText("Older playoffs")).toBeInTheDocument();
  });

  it("says that the teams could not be read, instead of that there are none", async () => {
    vi.mocked(useCustomTeams).mockReturnValue({
      teams: [],
      loading: false,
      failed: true,
    } as unknown as ReturnType<typeof useCustomTeams>);
    open("/stats");
    expect(await screen.findByTestId("could-not-read")).toBeVisible();
    expect(screen.queryByTestId("career-stats-no-teams")).toBeNull();
  });
});
