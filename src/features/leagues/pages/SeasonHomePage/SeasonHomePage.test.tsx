import * as React from "react";

import { drawDivisions, HEAD_TO_HEAD_RULESET } from "@blipit/league";
import {
  advanceSeason,
  manageTeam,
  playAhead,
  simulateGame,
  simulateNextDay,
} from "@feat/league/storage/leagueStore";
import { keptLeagueGame } from "@feat/leagues/storage/keptLeagueGame";
import { rememberLeagueOpenedFrom } from "@feat/leagues/utils/leagueWayBack";
import { mayReplayLeftGames } from "@feat/leagues/utils/leftGames";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SeasonHomePage from "./index";

vi.mock("@feat/leagues/hooks/useStoredRecords", async () => {
  const { useReducer } = await import("react");
  return {
    useStoredRecords: () => {
      refreshGames = useReducer((count: number) => count + 1, 0)[1];
      return { records: games, error: gamesError, loading: false };
    },
  };
});
vi.mock("@feat/leagues/context/SeasonContext", () => ({
  SeasonContextProvider: ({ children }: React.PropsWithChildren) => children,
  useSeasonContext: () => ({ season, seasonTeams, loading: false, error: null }),
}));
vi.mock("@feat/league/storage/leagueStore", () => ({
  advanceSeason: vi.fn(),
  manageTeam: vi.fn(),
  renameSeason: vi.fn(),
  playAhead: vi.fn(),
  simulateGame: vi.fn(),
  simulateNextDay: vi.fn(),
}));
vi.mock("@feat/leagues/hooks/usePlayoffs", () => ({ usePlayoffs: () => [] }));
vi.mock("@feat/leagues/storage/keptLeagueGame", () => ({ keptLeagueGame: vi.fn() }));
// These read the database themselves. LeaguesHubPage.integration.test.tsx shows them on this page for real.
vi.mock("@feat/leagues/components/SeasonRecap", () => ({ default: () => <p>Recap</p> }));
vi.mock("@feat/leagues/components/LeagueChampions", () => ({ default: () => null }));
vi.mock("@feat/leagues/utils/leftGames", () => ({ mayReplayLeftGames: vi.fn() }));

const makeTeam = (id: string, name: string) => ({
  id,
  customTeamId: `ct_${id}`,
  rosterSnapshot: { name },
});
let seasonTeams = [makeTeam("mine", "Mine")];
let games: Record<string, unknown>[] = [];
let gamesError: string | null = null;
/** Shows the page the games as they are now, as the database does. */
let refreshGames = () => {};
const makeOwnGame = (id: string, gameDay: number, overrides: Record<string, unknown> = {}) => ({
  ...{ id, gameDay, status: "scheduled", derivedSeed: `seed-${id}` },
  ...{ homeSeasonTeamId: "mine", awaySeasonTeamId: "other" },
  ...overrides,
});
let season: Record<string, unknown> = {};

const openSeason = (
  userCustomTeamId: string | null,
  rulesetVersion = 1,
  overrides: Record<string, unknown> = {},
) => {
  season = {
    id: "s_1",
    name: "Spring",
    status: "active",
    currentGameDay: 0,
    userCustomTeamId,
    rulesetVersion,
    ...overrides,
  };
  return render(
    <MemoryRouter initialEntries={["/leagues/s_1"]}>
      <Routes>
        <Route path="/leagues/:seasonId" element={<SeasonHomePage />} />
      </Routes>
    </MemoryRouter>,
  );
};
const click = (testId: string) => act(async () => fireEvent.click(screen.getByTestId(testId)));

const playToEnd = async () => {
  await click("play-to-end-button");
  const dialog = screen.getByRole("alertdialog", { name: "Play to the end?" });
  await act(async () => {
    fireEvent.click(within(dialog).getByRole("button", { name: "Play to the end" }));
  });
};

describe("SeasonHomePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seasonTeams = [makeTeam("mine", "Mine")];
    games = [];
    gamesError = null;
    vi.mocked(mayReplayLeftGames).mockResolvedValue(true);
    vi.mocked(keptLeagueGame).mockReturnValue(null);
    vi.mocked(advanceSeason).mockResolvedValue({ nextGameId: "sg_1", gamesSimulated: 1 } as never);
    vi.mocked(simulateGame).mockResolvedValue({ status: "completed" } as never);
  });

  it.each(["active", "complete"])(
    "offers a separate way back only when opened from Leagues (%s)",
    (status) => {
      rememberLeagueOpenedFrom("home");
      openSeason(null, 1, { status });
      expect(screen.queryByRole("button", { name: "Back to home" })).not.toBeInTheDocument();
      expect(screen.getByTestId("season-nav-schedule")).toBeVisible();
      cleanup();
      rememberLeagueOpenedFrom("leagues");
      openSeason(null, 1, { status });
      expect(screen.getByRole("button", { name: "Back to leagues" })).toHaveTextContent("Leagues");
    },
  );

  it("simulates a single day, however often the button is pressed", async () => {
    openSeason(null);
    const button = screen.getByTestId("simulate-day-button");
    fireEvent.click(button);
    fireEvent.click(button);
    await act(async () => {});
    expect(simulateNextDay).toHaveBeenCalledOnce();
  });

  it("simulates nothing when the player would rather finish a game", async () => {
    vi.mocked(mayReplayLeftGames).mockResolvedValue(false);
    openSeason(null);
    await click("simulate-day-button");
    expect(simulateNextDay).not.toHaveBeenCalled();
    expect(screen.getByTestId("simulate-day-button")).toBeEnabled();
  });

  describe.each([
    ["simulate-day-button", advanceSeason],
    ["auto-sim-next-game-button", simulateGame],
  ])("when a game was left partway (%s)", (button, simulation) => {
    const question = () => screen.queryByRole("alertdialog", { name: "Restart unfinished game?" });
    const answer = (name: string) =>
      act(async () => fireEvent.click(within(question()!).getByRole("button", { name })));

    beforeEach(async () => {
      vi.mocked(mayReplayLeftGames).mockImplementation((_, ask) =>
        ask({
          title: "Restart unfinished game?",
          message: "Simulating plays it again from the start.",
          confirmLabel: "Restart and simulate",
        }),
      );
      games = [makeOwnGame("sg_1", 0), makeOwnGame("sg_2", 1)];
      openSeason("ct_mine");
      screen.getByTestId(button).focus();
      await click(button);
    });

    it("simulates nothing when the player cancels, and stays at the button", async () => {
      await click(button);
      expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
      await answer("Cancel");
      expect(question()).toBeNull();
      expect(simulation).not.toHaveBeenCalled();
      expect(screen.getByTestId(button)).toBeEnabled();
      expect(screen.getByTestId(button)).toHaveFocus();
      expect(screen.getByTestId(button)).not.toHaveAttribute("aria-disabled");
      expect(screen.getByTestId("play-next-game-button")).toBeEnabled();
    });

    it("simulates once when the player agrees", async () => {
      await answer("Restart and simulate");
      expect(question()).toBeNull();
      expect(simulation).toHaveBeenCalledOnce();
      expect(screen.getByTestId(button)).toBeEnabled();
    });

    it("takes the question back when the game is finished in another tab", async () => {
      games = [makeOwnGame("sg_1", 0, { status: "completed" }), makeOwnGame("sg_2", 1)];
      await act(async () => refreshGames());
      expect(question()).toBeNull();
      expect(simulation).not.toHaveBeenCalled();
      expect(screen.getByTestId("simulate-day-button")).toBeEnabled();
      expect(document.activeElement).not.toBe(document.body);
    });
  });

  it("says why nothing was simulated when the games changed under the question", async () => {
    vi.mocked(mayReplayLeftGames).mockRejectedValueOnce(new Error("Your games changed"));
    games = [makeOwnGame("sg_1", 0), makeOwnGame("sg_2", 1)];
    openSeason("ct_mine");
    await click("simulate-day-button");
    expect(screen.getByText(/Your games changed/)).toBeInTheDocument();
    expect(advanceSeason).not.toHaveBeenCalled();
    expect(screen.getByTestId("simulate-day-button")).toBeEnabled();
  });

  it("still advances when results come in while the left games are looked up", async () => {
    let found = (_: boolean) => {};
    vi.mocked(mayReplayLeftGames).mockReturnValueOnce(new Promise((resolve) => (found = resolve)));
    games = [makeOwnGame("sg_1", 0), makeOwnGame("sg_2", 1)];
    openSeason("ct_mine");
    await click("simulate-day-button");
    games = [makeOwnGame("sg_1", 0, { status: "completed" }), makeOwnGame("sg_2", 1)];
    await act(async () => refreshGames());
    await act(async () => found(true));
    expect(advanceSeason).toHaveBeenCalledOnce();
  });

  it("cancels the second question without losing the managed team's next game", async () => {
    games = [makeOwnGame("sg_1", 0)];
    openSeason("ct_mine");
    vi.mocked(mayReplayLeftGames).mockImplementationOnce((_, ask) =>
      ask({
        title: "Restart unfinished game?",
        message: "Simulating plays it again from the start.",
        confirmLabel: "Restart and simulate",
      }),
    );
    await playToEnd();
    const dialog = screen.getByRole("alertdialog", { name: "Restart unfinished game?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await act(async () => {});
    expect(playAhead).not.toHaveBeenCalled();
    expect(screen.getByTestId("play-next-game-button")).toBeEnabled();
  });

  it("offers the player's next game right away, and asks before simulating it", async () => {
    seasonTeams = [makeTeam("mine", "Mine"), makeTeam("other", "Others")];
    games = [makeOwnGame("sg_2", 1), makeOwnGame("sg_1", 0)];
    openSeason("ct_mine");
    expect(advanceSeason).not.toHaveBeenCalled();
    expect(screen.getByTestId("next-game-ready-msg")).toHaveTextContent("Your next game is ready!");
    expect(screen.getByTestId("next-game-matchup")).toHaveTextContent(/Others.*at.*Mine/);
    expect(screen.getByTestId("next-game-matchup")).toHaveAttribute("data-game-id", "sg_1");
    expect(screen.getByTestId("play-next-game-button")).toHaveTextContent("Play");

    vi.mocked(mayReplayLeftGames).mockResolvedValue(false);
    await click("auto-sim-next-game-button");
    expect(mayReplayLeftGames).toHaveBeenLastCalledWith(
      { seasonId: "s_1", userSeasonTeamId: "mine", ownGameId: "sg_1" },
      expect.any(Function),
    );
    expect(simulateGame).not.toHaveBeenCalled();
    expect(screen.getByTestId("auto-sim-next-game-button")).toBeEnabled();

    vi.mocked(mayReplayLeftGames).mockResolvedValue(true);
    await click("auto-sim-next-game-button");
    expect(simulateGame).toHaveBeenCalledWith("s_1", "sg_1");
  });

  it.each([
    ["manage", "play-next-game-button"],
    ["watch", "watch-next-game-button"],
  ] as const)("continues a next game that was left (%s)", async (choice, button) => {
    vi.mocked(keptLeagueGame).mockReturnValue({ inning: 5, score: [2, 1], choice });
    games = [makeOwnGame("sg_1", 0)];
    openSeason("ct_mine");
    expect(screen.getByTestId("next-game-ready-msg")).toHaveTextContent("waits in inning 5");
    expect(screen.getByTestId(button)).toHaveTextContent("Continue");
    expect(screen.getAllByText(/Continue/)).toHaveLength(1);
  });

  it("puts the next game before the standings, and the standings first without a team", () => {
    const isBefore = (a: HTMLElement, b: HTMLElement) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    games = [makeOwnGame("sg_1", 0)];
    openSeason("ct_mine");
    expect(isBefore(screen.getByTestId("next-game"), screen.getByRole("table"))).toBe(true);
    cleanup();
    openSeason(null);
    const button = screen.getByTestId("simulate-day-button");
    expect(isBefore(screen.getByRole("table"), button)).toBe(true);
  });

  it("names a game on a later day, which can't be played yet", async () => {
    games = [makeOwnGame("sg_0", 0, { status: "completed" }), makeOwnGame("sg_1", 2)];
    openSeason("ct_mine", 1, { currentGameDay: 1 });
    expect(screen.getByRole("region", { name: /Your next game/ })).toHaveTextContent("Day 3");
    expect(screen.getByTestId("next-game-ready-msg")).toHaveTextContent("Other games come first.");
    expect(screen.queryByTestId("play-next-game-button")).toBeNull();
    expect(screen.getByTestId("simulate-day-button")).toHaveAccessibleDescription(
      "Simulate other games until your team plays next.",
    );
    await click("simulate-day-button");
    expect(advanceSeason).toHaveBeenCalledExactlyOnceWith({
      seasonId: "s_1",
      userSeasonTeamId: "mine",
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says so when the games before the player's could not be played", async () => {
    vi.mocked(advanceSeason).mockResolvedValue({ nextGameId: "sg_1", gamesSimulated: 0 } as never);
    games = [makeOwnGame("sg_1", 2)];
    openSeason("ct_mine", 1, { currentGameDay: 1 });
    await click("simulate-day-button");
    expect(screen.getByRole("alert")).toHaveTextContent("could not be played");
  });

  it("has no complaint when the player's game is already next", async () => {
    vi.mocked(advanceSeason).mockResolvedValue({ nextGameId: "sg_1", gamesSimulated: 0 } as never);
    games = [makeOwnGame("sg_1", 0)];
    openSeason("ct_mine");
    await click("simulate-day-button");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByTestId("next-game")).toHaveFocus();
    expect(screen.getByTestId("play-next-game-button")).toBeEnabled();
  });

  it("says when the player's team has played all its games", () => {
    games = [makeOwnGame("sg_1", 0, { status: "completed" })];
    openSeason("ct_mine", 1, { currentGameDay: 1 });
    expect(screen.getByTestId("next-game-ready-msg")).toHaveTextContent(
      "Your team has played all its regular season games.",
    );
    expect(screen.queryByTestId("next-game-matchup")).toBeNull();
    expect(screen.getByTestId("simulate-day-button")).toHaveAccessibleDescription(
      "Simulate the games that are left for other teams.",
    );
  });

  it("says that the final is still to come after the team's last regular game", () => {
    games = [makeOwnGame("sg_1", 0, { status: "completed" })];
    openSeason("ct_mine", 1, { currentGameDay: 1, playoffFormat: "final" });
    expect(screen.getByTestId("next-game-ready-msg")).toHaveTextContent("The final can start once");
  });

  it("doesn't say that all games are played when there are none, or they can't be read", () => {
    openSeason("ct_mine");
    expect(screen.queryByTestId("next-game")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    cleanup();
    gamesError = "disk";
    openSeason("ct_mine");
    expect(screen.queryByTestId("next-game")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("could not be read");
  });

  it.each([
    ["another game follows", [makeOwnGame("sg_2", 1)]],
    ["it was the last one", []],
  ])("shows that it simulates until it is done (%s)", async (_, following) => {
    let finish = () => {};
    vi.mocked(advanceSeason).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => resolve({ nextGameId: null, gamesSimulated: 3 } as never);
      }),
    );
    vi.mocked(simulateGame).mockImplementation(async () => {
      games = [makeOwnGame("sg_1", 0, { status: "completed" }), ...following];
      refreshGames();
      return { status: "completed" } as never;
    });
    games = [makeOwnGame("sg_1", 0), ...following];
    openSeason("ct_mine");
    await click("auto-sim-next-game-button");
    const busyButton = following.length > 0 ? "auto-sim-next-game-button" : "simulate-day-button";
    expect(screen.getByTestId(busyButton)).toHaveTextContent("Simulating…");
    expect(screen.getByTestId(busyButton)).toBeDisabled();
    await act(async () => finish());
    expect(screen.getByTestId("simulate-day-button")).toHaveTextContent("Advance Season");
  });

  it("has no next game for somebody who only watches", () => {
    games = [makeOwnGame("sg_1", 0)];
    openSeason(null);
    expect(screen.queryByTestId("next-game")).toBeNull();
    expect(screen.getByRole("button", { name: "Simulate Next Day" })).toHaveAccessibleDescription(
      "Simulate every game of the day.",
    );
  });

  it("keeps the next game on offer when the player would rather finish it than play ahead", async () => {
    games = [makeOwnGame("sg_1", 0)];
    openSeason("ct_mine");
    vi.mocked(mayReplayLeftGames).mockResolvedValue(false);
    await playToEnd();
    expect(playAhead).not.toHaveBeenCalled();
    expect(screen.getByTestId("play-next-game-button")).toBeEnabled();

    vi.mocked(mayReplayLeftGames).mockResolvedValue(true);
    let finish = () => {};
    vi.mocked(playAhead).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => resolve({ gamesSimulated: 4 });
      }),
    );
    await playToEnd();
    expect(playAhead).toHaveBeenCalledOnce();
    expect(screen.queryByTestId("next-game")).toBeNull();
    await act(async () => finish());
    expect(screen.getByTestId("next-game")).toBeVisible();
  });

  describe("teams with the same record", () => {
    const makeGame = (home: string, homeScore: number, awayScore: number, away: string) => ({
      id: `${home}-${away}`,
      status: "completed",
      homeSeasonTeamId: home,
      awaySeasonTeamId: away,
      boxscore: { homeScore, awayScore },
    });
    const teamOrder = () =>
      screen.getAllByTitle("View team").map((row) => row.querySelector("td")!.textContent);

    // The Owls beat the Foxes, who have by far the better runs.
    beforeEach(() => {
      seasonTeams = [
        makeTeam("f", "Foxes"),
        makeTeam("o", "Owls"),
        makeTeam("c", "Crows"),
        makeTeam("x", "Larks"),
      ];
      games = [makeGame("o", 2, 1, "f"), makeGame("f", 20, 0, "c"), makeGame("x", 1, 0, "o")];
    });

    it("are ordered by their games against each other, and the page says how", () => {
      openSeason(null, HEAD_TO_HEAD_RULESET);
      expect(teamOrder()).toEqual(["Larks", "Owls", "Foxes", "Crows"]);
      expect(screen.getByText(/ordered by their games against each other/)).toBeInTheDocument();
    });

    it("keep the order by runs in an older season", () => {
      openSeason(null, HEAD_TO_HEAD_RULESET - 1);
      expect(teamOrder()).toEqual(["Larks", "Foxes", "Owls", "Crows"]);
      expect(
        screen.queryByText(/ordered by their games against each other/),
      ).not.toBeInTheDocument();
    });
  });

  it("has one table for a season without divisions", () => {
    openSeason(null);
    expect(screen.getAllByRole("table")).toEqual([
      screen.getByRole("table", { name: "Standings" }),
    ]);
    expect(screen.queryByText(/Division|League$/)).toBeNull();
  });

  it("shows a table for each division under the name of its league", () => {
    const ids = Array.from({ length: 16 }, (_, i) => `ct_${i}`);
    seasonTeams = ids.map((id) => ({ id, customTeamId: id, rosterSnapshot: { name: `T${id}` } }));
    const { leagues, divisions } = drawDivisions(ids, { masterSeed: "s", dhEnabled: true });
    openSeason(null, 1, { leagues, featureFlags: { divisions } });

    expect(screen.getByRole("heading", { name: "East League" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "West League" })).toBeVisible();
    const table = screen.getByRole("table", { name: "West League, North Division standings" });
    const names = within(table)
      .getAllByTitle("View team")
      .map((row) => row.firstElementChild!.textContent);
    expect(names.sort()).toEqual(divisions[2].teamIds.map((id) => `T${id}`).sort());
    expect(screen.getAllByRole("table")).toHaveLength(4);

    const button = screen.getByTestId("simulate-day-button");
    const isBeforeTables = button.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(isBeforeTables).toBeTruthy();
  });

  describe("the managed team", () => {
    const pick = async (value: string) => {
      fireEvent.change(screen.getByTestId("pick-team-select"), { target: { value } });
      await click("pick-team-button");
    };

    it("is named, and marked in the standings", () => {
      openSeason("ct_mine");
      expect(screen.getByTitle("View team")).toHaveTextContent("Mine Your team");
      expect(screen.getByTestId("managed-team")).toHaveTextContent("Your team: Mine");
      expect(screen.queryByTestId("pick-team-form")).toBeNull();
    });

    it("can be picked in a season that was only watched", async () => {
      openSeason(null);
      expect(screen.getByTestId("simulate-day-button")).toHaveTextContent("Simulate Next Day");
      expect(screen.getByTestId("pick-team-button")).toBeDisabled();
      await pick("mine");
      expect(manageTeam).toHaveBeenCalledExactlyOnceWith("s_1", "mine");
    });

    it("can't be picked while games are simulated", async () => {
      let finish = () => {};
      vi.mocked(simulateNextDay).mockReturnValueOnce(
        new Promise((resolve) => {
          finish = () => resolve({ gamesSimulated: 4, seasonComplete: false });
        }),
      );
      openSeason(null);
      fireEvent.change(screen.getByTestId("pick-team-select"), { target: { value: "mine" } });
      await click("simulate-day-button");
      expect(screen.getByTestId("pick-team-select")).toBeDisabled();
      expect(screen.getByTestId("pick-team-button")).toBeDisabled();
      await act(async () => finish());
      expect(screen.getByTestId("pick-team-button")).toBeEnabled();
    });

    it("can't be picked while games are played ahead", async () => {
      let finish = () => {};
      vi.mocked(playAhead).mockReturnValueOnce(
        new Promise((resolve) => {
          finish = () => resolve({ gamesSimulated: 4 });
        }),
      );
      openSeason(null);
      fireEvent.change(screen.getByTestId("pick-team-select"), { target: { value: "mine" } });
      await playToEnd();
      expect(screen.getByTestId("pick-team-button")).toBeDisabled();
      await act(async () => finish());
      expect(screen.getByTestId("pick-team-button")).toBeEnabled();
    });

    it("says why it could not be picked, and can be tried again", async () => {
      vi.mocked(manageTeam).mockRejectedValueOnce(new Error("Reload the page"));
      openSeason(null);
      await pick("mine");
      expect(screen.getByRole("alert")).toHaveTextContent("Reload the page");
      await click("pick-team-button");
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("is not offered once the season is over", () => {
      openSeason(null, 1, { status: "complete" });
      expect(screen.getByText("Recap")).toBeVisible();
      expect(screen.queryByTestId("pick-team-form")).toBeNull();
    });
  });
});
