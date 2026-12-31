import * as React from "react";

import { FINAL_FORMAT, HEAD_TO_HEAD_RULESET } from "@blipit/league";
import { playNextSeason } from "@feat/league/storage/leagueStore";
import { useStoredRecords } from "@feat/leagues/hooks/useStoredRecords";
import SeasonHomePage from "@feat/leagues/pages/SeasonHomePage";
import { leagueWayBack, rememberLeagueOpenedFrom } from "@feat/leagues/utils/leagueWayBack";
import { sendEvent } from "@shared/utils/analytics";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { type BallgameDb, getDb } from "@storage/db";
import type {
  BatterGameStatRecord,
  SeasonGameRecord,
  SeasonRecord,
  SeasonTeamRecord,
} from "@storage/types";

import LeaguesHubPage from "./index";

vi.mock(import("@shared/utils/analytics"), () => ({ sendEvent: vi.fn() }));
vi.mock(import("@storage/db"), () => ({ getDb: vi.fn() }));
// It only takes a real database.
vi.mock("rxdb/plugins/react", () => ({
  RxDatabaseProvider: ({ children }: React.PropsWithChildren) => children,
}));
vi.mock(import("@feat/leagues/hooks/useStoredRecords"), () => ({ useStoredRecords: vi.fn() }));
vi.mock(import("@feat/league/storage/leagueStore"), () => ({ playNextSeason: vi.fn() }));
vi.mock(import("@feat/leagues/hooks/useShortRosters"), () => ({
  useShortRosters: () => ({ askAboutRosters: async () => true, question: null }),
}));
vi.mock(import("@feat/teamLogos/hooks/useSavedTeams"), () => {
  const none = new Map();
  return { useSavedTeams: () => none };
});

/** What is stored, by collection. Missing ones are empty. */
let stored: {
  seasons: SeasonRecord[];
  seasonTeams: SeasonTeamRecord[];
  seasonGames: SeasonGameRecord[];
  batterGameStats: BatterGameStatRecord[];
};
/** The collections that can't be read. */
let unreadable: string[];

type Selector = Record<string, string | { $in: string[] }>;
const isFound = (record: object, selector: Selector) =>
  Object.entries(selector).every(([key, wanted]) => {
    const value = (record as Record<string, unknown>)[key] as string;
    return typeof wanted === "string" ? value === wanted : wanted.$in.includes(value);
  });

/** The records that a page asks for, there at once. */
const useRecords: typeof useStoredRecords = <T,>(
  collection: string,
  { selector, sort }: Parameters<typeof useStoredRecords<T>>[1],
) => {
  const records = React.useMemo(() => {
    const all: object[] = stored[collection as keyof typeof stored] ?? [];
    const found = all.filter((record) => isFound(record, selector as Selector));
    const newestFirst = JSON.stringify(sort) === '[{"createdAt":"desc"}]';
    return newestFirst
      ? (found as SeasonRecord[]).sort((a, b) => b.createdAt - a.createdAt)
      : found;
  }, [collection, selector, sort]);
  const error = unreadable.includes(collection) ? "unreadable" : null;
  return { records: (error ? [] : records) as T[], error, loading: false };
};

beforeEach(() => {
  vi.clearAllMocks();
  stored = { seasons: [], seasonTeams: [], seasonGames: [], batterGameStats: [] };
  unreadable = [];
  vi.mocked(getDb).mockResolvedValue({} as BallgameDb);
  vi.mocked(useStoredRecords).mockImplementation(useRecords);
});

const TEAMS = { owls: "Owls", suns: "Suns", kings: "Kings" };
type TeamKey = keyof typeof TEAMS;

/** What the store answers when it has started season 2. */
const NEXT = {
  id: "next",
  preset: "mini",
  seasonLength: "sprint",
  leagues: [{ teamIds: ["ct_owls", "ct_suns", "ct_kings"] }],
} as SeasonRecord;

/** A season in which only the given games were played. */
const addSeason = (id: string, overrides: Partial<SeasonRecord> = {}) => {
  stored.seasons.push({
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
  stored.seasonTeams.push(
    ...Object.entries(TEAMS).map(([key, name]) => ({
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
  stored.seasonGames.push({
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
  stored.batterGameStats.push({
    id: `${gameId}:p_zion`,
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
    createdAt: 1,
    schemaVersion: 1,
  });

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

describe("LeaguesHubPage after a season", () => {
  it.each([
    ["/leagues", "Your leagues could not be read"],
    ["/leagues/a", "This season could not be read"],
  ])("says so when the database can't be opened (%s)", async (path, title) => {
    vi.mocked(getDb).mockRejectedValue(new Error("no space"));
    open(path);
    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent(title);
    expect(within(notice).getByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.queryByText("Loading…")).toBeNull();
  });

  it.each([
    ["/leagues", "seasons", "Your leagues could not be read", "Who wins the pennant?"],
    ["/leagues", "teams", "Your leagues could not be read", "Who wins the pennant?"],
    ["/leagues/a", "seasons", "This season could not be read", "Season not found"],
    ["/leagues/a", "seasonTeams", "This season could not be read", "Season not found"],
  ] as const)("on %s, doesn't take unread %s for none", async (path, unread, title, wrong) => {
    unreadable = [unread];
    open(path);
    expect(await screen.findByRole("alert")).toHaveTextContent(title);
    expect(screen.queryByText(wrong)).toBeNull();
  });

  it("becomes the way back from a league, instead of home", async () => {
    rememberLeagueOpenedFrom("home");
    open();
    await screen.findByRole("heading", { name: "Leagues" });
    expect(leagueWayBack().to).toBe("/leagues");
  });

  it("celebrates the champion and says how close it was", async () => {
    addSeason("a", { userCustomTeamId: "ct_kings" });
    addGame("a", 0, ["suns", 0], ["owls", 6]);
    addGame("a", 1, ["kings", 2], ["owls", 3]);
    addGame("a", 2, ["kings", 1], ["suns", 4]);
    open();

    const card = await screen.findByTestId("champion-card");
    expect(within(card).getByRole("heading", { name: "Reno Owls" })).toBeInTheDocument();
    expect(card).toHaveTextContent("Season a champions");
    expect(card).toHaveTextContent("2–0");
    expect(card).toHaveTextContent("1.000");
    expect(card).toHaveTextContent("+7");
    expect(card).toHaveTextContent("Finished 1 game ahead of Reno Suns.");
    expect(card).toHaveTextContent("Your team, Reno Kings, came 3rd at 0–2.");
    expect(screen.getByTestId("hub-start-new-season")).toHaveAttribute("href", "/leagues/new");
    expect(screen.getByTestId("best-game-biggest-win")).toHaveTextContent("Won by 6 · Day 1");
  });

  it("says when the player's team won on run differential", async () => {
    addSeason("a", { userCustomTeamId: "ct_owls" });
    addGame("a", 0, ["kings", 0], ["owls", 6]);
    addGame("a", 1, ["kings", 0], ["suns", 1]);
    open();
    const card = await screen.findByTestId("champion-card");
    expect(card).toHaveTextContent("Tied at 1–0 with Reno Suns, and won on run differential.");
    expect(card).toHaveTextContent("Your team won the title.");
  });

  it("says when the games between level teams decided it", async () => {
    addSeason("a", { rulesetVersion: HEAD_TO_HEAD_RULESET });
    addGame("a", 0, ["suns", 0], ["owls", 1]);
    addGame("a", 1, ["owls", 0], ["kings", 9]);
    addGame("a", 2, ["kings", 0], ["owls", 1]);
    addGame("a", 3, ["kings", 0], ["suns", 9]);
    addGame("a", 4, ["kings", 0], ["suns", 9]);
    open();
    expect(await screen.findByTestId("champion-card")).toHaveTextContent(
      "Tied at 2–1 with Reno Suns, and won on their games against each other.",
    );
    expect(await screen.findByText(/^Teams level on PCT are ordered/)).toBeVisible();
  });

  const addFinal = (userCustomTeamId: string) => {
    addSeason("a", {
      rulesetVersion: HEAD_TO_HEAD_RULESET,
      playoffFormat: FINAL_FORMAT,
      championTeamId: "a_suns",
      userCustomTeamId,
    });
    addGame("a", 0, ["suns", 0], ["owls", 1]);
    addGame("a", 1, ["kings", 0], ["suns", 1]);
    addGame("a", 14, ["suns", 5], ["owls", 4], { id: "a:final:1" });
    addGame("a", 15, ["owls", 2], ["suns", 5], { id: "a:final:2" });
  };

  it.each([
    ["ct_suns", "Your team won the title."],
    ["ct_kings", "Your team, Reno Kings, came 3rd in the regular season at 0–1."],
  ])("recaps the final for %s without guessing who managed the games", async (team, story) => {
    addFinal(team);
    open();

    const card = await screen.findByTestId("champion-card");
    expect(within(card).getByRole("heading", { name: "Reno Suns" })).toBeInTheDocument();
    expect(card).toHaveTextContent("Beat Reno Owls 2–0 in the final.");
    expect(card).toHaveTextContent(story);
    expect(card).not.toHaveTextContent(/managed/i);
    if (team === "ct_kings") expect(card).not.toHaveTextContent("Your team won the title.");
  });

  it("tells how the final went, apart from the regular season's numbers", async () => {
    addFinal("ct_owls");
    addHomer("a:final:1");
    const router = open();

    const card = await screen.findByTestId("champion-card");
    expect(card).toHaveTextContent("Reno Suns");
    expect(card).toHaveTextContent("1–1");
    expect(card).toHaveTextContent("Beat your team, Reno Owls, 2–0 in the final.");
    expect(card).not.toHaveTextContent(/came|ahead of|Tied/);
    expect(screen.queryByTestId("leader-hr")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Regular season" })).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /Reno Owls Your team 1 0/ })).toBeInTheDocument();
    expect(screen.getByTestId("best-game-biggest-win")).toHaveTextContent(/The final, game \d/);

    fireEvent.click(within(screen.getByTestId("final-card")).getAllByRole("link")[0]);
    expect(router.state.location.state).toEqual({ openedFrom: "Leagues" });
  });

  it("links the leaders to their season, and admits which games kept no stats", async () => {
    addSeason("a");
    addGame("a", 0, ["suns", 0], ["owls", 1]);
    addGame("a", 1, ["suns", 0], ["owls", 9], { line: false });
    addHomer("a_g0");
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

  it("hangs a banner for every champion, newest first", async () => {
    addSeason("a", { createdAt: 1 });
    addSeason("b", { createdAt: 2, championTeamId: "b_suns" });
    open();
    const banners = within(await screen.findByTestId("champion-banners"));
    await banners.findByRole("link", { name: "Season a: Reno Owls" });
    expect(banners.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/leagues/b",
      "/leagues/a",
    ]);
    expect(screen.queryByTestId("hub-past-seasons")).not.toBeInTheDocument();
  });

  it("lists the champions of its own league on a season's page", async () => {
    const line = { firstSeasonId: "a", number: 2 };
    addSeason("a", { createdAt: 1 });
    addSeason("other", { createdAt: 2 });
    addSeason("b", { createdAt: 3, championTeamId: "b_suns", featureFlags: { line } });
    open("/leagues/a");
    const banners = within(await screen.findByTestId("champion-banners"));
    expect(banners.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/leagues/b",
      "/leagues/a",
    ]);
  });

  it("explains a tie that even run differential left open", async () => {
    addSeason("a");
    addGame("a", 0, ["kings", 0], ["owls", 1]);
    addGame("a", 1, ["kings", 0], ["suns", 1]);
    open();
    expect(await screen.findByTestId("champion-card")).toHaveTextContent("so a draw decided it");
  });

  it("keeps earlier champions in view when the last season was abandoned", async () => {
    addSeason("a", { createdAt: 1 });
    addSeason("b", { createdAt: 2, status: "abandoned", championTeamId: null });
    open();
    expect(await screen.findByTestId("hub-view-champion")).toHaveTextContent("View season");
    expect(screen.queryByTestId("season-recap")).not.toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Season a: Reno Owls" })).toBeInTheDocument();
    expect(screen.getByTestId("hub-past-seasons")).toBeInTheDocument();
    // The league of the last season never finished one, so there is nothing to go on from.
    expect(screen.queryByTestId("next-champion-banner")).not.toBeInTheDocument();
  });

  it("crowns the stored champion, also when another team led the standings", async () => {
    addSeason("a", { championTeamId: "a_kings" });
    addGame("a", 0, ["kings", 0], ["owls", 6]);
    open();
    const card = await screen.findByTestId("champion-card");
    expect(within(card).getByRole("heading", { name: "Reno Kings" })).toBeInTheDocument();
    expect(card).not.toHaveTextContent(/ahead of|Tied/);
  });

  it("says so when a season kept no player stats at all", async () => {
    addSeason("a");
    addGame("a", 0, ["suns", 0], ["owls", 1], { line: false });
    open();
    expect(await screen.findByText(/^No player stats were saved/)).toBeVisible();
  });

  it("goes on with the same league, once, however often the button is pressed", async () => {
    addSeason("a");
    let finish = (_: SeasonRecord) => {};
    vi.mocked(playNextSeason).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const router = open();
    const button = await screen.findByRole("button", { name: "Play season 2" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button).toBeDisabled();
    await waitFor(() => expect(playNextSeason).toHaveBeenCalled());
    expect(playNextSeason).toHaveBeenCalledExactlyOnceWith("a");
    finish(NEXT);
    await waitFor(() => expect(router.state.location.pathname).toBe("/leagues/next"));
    expect(vi.mocked(sendEvent).mock.calls).toEqual([
      ["league_started", { teams: 3, games: expect.any(Number), managed: "no", how: "next" }],
    ]);
  });

  it("starts the next season from the empty banner, once", async () => {
    addSeason("a");
    let finish = (_: SeasonRecord) => {};
    vi.mocked(playNextSeason).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const router = open();
    const button = await screen.findByRole("button", { name: /^Who’s next\? Play season 2$/ });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent("Starting…");
    await waitFor(() => expect(playNextSeason).toHaveBeenCalled());
    expect(playNextSeason).toHaveBeenCalledExactlyOnceWith("a");
    finish(NEXT);
    await waitFor(() => expect(router.state.location.pathname).toBe("/leagues/next"));
  });

  it("says on the empty banner which league plays on when the banners are of several", async () => {
    addSeason("a", { createdAt: 1 });
    addSeason("b", { createdAt: 2, championTeamId: "b_suns" });
    vi.mocked(playNextSeason).mockRejectedValue(new Error("These teams were deleted: Owls."));
    open();
    const button = await screen.findByTestId("next-champion-banner");
    expect(button).toHaveTextContent("Season b · Season 2");
    fireEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("These teams were deleted: Owls.");
    expect(playNextSeason).toHaveBeenCalledExactlyOnceWith("b");
    expect(button).toBeEnabled();
  });

  it("says why the league can't go on", async () => {
    addSeason("a");
    vi.mocked(playNextSeason).mockRejectedValue(new Error("These teams were deleted: Owls."));
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Play season 2" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("These teams were deleted: Owls.");
    expect(screen.getByRole("button", { name: "Play season 2" })).toBeEnabled();
  });

  it.each(["/leagues", "/leagues/b"])(
    "says on %s that an abandoned season is over, and that its number starts over",
    async (path) => {
      addSeason("a", { createdAt: 1 });
      addSeason("b", {
        createdAt: 2,
        status: "abandoned",
        championTeamId: null,
        currentGameDay: 3,
        featureFlags: { line: { firstSeasonId: "a", number: 2 } },
      });
      open(path);
      const note = await screen.findByTestId("abandoned-season");
      expect(note).toHaveTextContent("You abandoned this season on day 4 of 14.");
      await waitFor(() =>
        expect(note).toHaveTextContent("“Start season 2 over” begins a new season 2 on day 1"),
      );
      expect(screen.getByTestId("play-next-season")).toHaveTextContent("Start season 2 over");
      expect(screen.queryByText(/Play season/)).not.toBeInTheDocument();
      expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    },
  );

  it("offers no next season on an old season's page while its league plays the next", async () => {
    addSeason("a", { createdAt: 1 });
    addSeason("b", {
      createdAt: 2,
      status: "active",
      championTeamId: null,
      featureFlags: { line: { firstSeasonId: "a", number: 2 } },
    });
    open("/leagues/a");
    await screen.findByTestId("champion-card");
    expect(screen.queryByTestId("play-next-season")).not.toBeInTheDocument();
  });

  it("shows the same recap on the page of a finished season", async () => {
    addSeason("a");
    addGame("a", 0, ["suns", 0], ["owls", 1]);
    open("/leagues/a");
    expect(await screen.findByTestId("champion-card")).toHaveTextContent("Reno Owls");
    expect(screen.getByRole("table", { name: "Standings" })).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("lists only this league's champions on a finished season's page, from its second one on", async () => {
    addSeason("one");
    addSeason("two", {
      createdAt: 2,
      featureFlags: { line: { firstSeasonId: "one", number: 2 } },
    });
    addSeason("other", { createdAt: 3 });

    open("/leagues/two");

    const section = await screen.findByRole("region", { name: "Champions of this league" });
    const banners = await within(section).findAllByRole("link");
    expect(banners.map((banner) => banner.getAttribute("href"))).toEqual([
      "/leagues/two",
      "/leagues/one",
    ]);
  });
});

describe("LeaguesHubPage while leagues play", () => {
  const RUNNING = {
    status: "active",
    championTeamId: null,
    completedAt: null,
    currentGameDay: 2,
  } as const;

  const addScheduled = (season: string, gameDay: number, away: TeamKey, home: TeamKey) =>
    stored.seasonGames.push({
      id: `${season}_s${gameDay}_${away}`,
      seasonId: season,
      gameDay,
      homeSeasonTeamId: `${season}_${home}`,
      awaySeasonTeamId: `${season}_${away}`,
      seriesId: "ser",
      status: "scheduled",
      derivedSeed: "x",
    });

  const cardOf = (name: string) => screen.findByRole("region", { name });

  it("shows every league in play, each with its own standings, next games and way in", async () => {
    addSeason("a", { ...RUNNING, name: "Coast League", createdAt: 1 });
    addGame("a", 0, ["suns", 0], ["owls", 6]);
    addScheduled("a", 2, "kings", "suns");
    addScheduled("a", 3, "owls", "suns");
    addSeason("b", { ...RUNNING, name: "Hill League", createdAt: 2, currentGameDay: 0 });
    addScheduled("b", 0, "owls", "kings");
    open();

    expect(await screen.findByRole("heading", { name: "In play now (2)" })).toBeInTheDocument();
    const cards = await screen.findAllByTestId("hub-continue-card");
    expect(cards.map((card) => within(card).getAllByRole("heading")[0].textContent)).toEqual([
      "Hill League",
      "Coast League",
    ]);

    const coast = await cardOf("Coast League");
    await waitFor(() => expect(coast).toHaveTextContent("Reno Owls lead at 1–0"));
    expect(coast).toHaveTextContent("Day 3 / 14");
    expect(within(coast).getByText("Up next").nextSibling?.childNodes).toHaveLength(1);
    expect(within(coast).getByRole("link", { name: "Continue Coast League" })).toHaveAttribute(
      "href",
      "/leagues/a",
    );
    const hill = await cardOf("Hill League");
    expect(hill).not.toHaveTextContent("Standings");
    expect(hill).toHaveTextContent("Day 1 / 14");
    expect(screen.getByTestId("hub-start-new-season")).toHaveTextContent("Start a new league");
  });

  it("says under the buttons what leagues don't have yet, once, also before the first league", async () => {
    const line = "Coming later: trades and injuries.";
    open();
    await screen.findByRole("heading", { name: "Who wins the pennant?" });
    expect(screen.getByRole("link", { name: "Start a league" })).toHaveAttribute(
      "href",
      "/leagues/new",
    );
    expect(screen.getByRole("link", { name: "Create a team" })).toHaveAttribute(
      "href",
      "/teams/new",
    );
    expect(screen.getByRole("link", { name: "Set up a season" })).toHaveAttribute(
      "href",
      "/leagues/new?mode=allAutogen",
    );
    const buttons = () => screen.getByRole("link", { name: /start a.* league/i });
    const isBelow = () =>
      buttons().compareDocumentPosition(screen.getByText(line)) ===
      Node.DOCUMENT_POSITION_FOLLOWING;
    expect(isBelow()).toBe(true);
    cleanup();

    addSeason("a", { ...RUNNING, name: "Coast League" });
    addScheduled("a", 2, "kings", "suns");
    addSeason("b", { name: "Hill League" });
    open();
    await cardOf("Coast League");
    expect(screen.getAllByText(line)).toHaveLength(1);
    expect(isBelow()).toBe(true);
    expect(
      (await screen.findByRole("heading", { name: "Between seasons" })).compareDocumentPosition(
        screen.getByText(line),
      ),
    ).toBe(Node.DOCUMENT_POSITION_PRECEDING);
  });

  it("puts the managed team first: its place, its next game and its row", async () => {
    addSeason("a", { ...RUNNING, userCustomTeamId: "ct_suns" });
    addGame("a", 0, ["suns", 0], ["owls", 6]);
    addScheduled("a", 2, "kings", "owls");
    addScheduled("a", 3, "owls", "suns");
    open();
    const card = await cardOf("Season a");
    await waitFor(() => expect(card).toHaveTextContent("Reno Suns: 3rd, 0–1"));
    expect(within(card).getByText("Your next game").nextSibling).toHaveTextContent(/OWL.*at.*SUN/);
  });

  it("lists leagues between seasons, but not one that is playing, and can go on with one", async () => {
    addSeason("a", { name: "Coast League" });
    addSeason("b", { name: "Hill League", createdAt: 2 });
    addSeason("b2", {
      ...RUNNING,
      name: "Hill League 2",
      createdAt: 3,
      featureFlags: { line: { firstSeasonId: "b", number: 2 } },
    });
    vi.mocked(playNextSeason).mockResolvedValue({
      id: "a2",
      leagues: [],
    } as unknown as SeasonRecord);
    const router = open();
    const idle = await screen.findByRole("region", { name: "Between seasons" });
    expect(within(idle).getAllByRole("listitem")).toHaveLength(1);
    await waitFor(() => expect(idle).toHaveTextContent("Coast LeagueWon by Reno Owls"));
    fireEvent.click(await within(idle).findByRole("button", { name: /Play season 2/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/leagues/a2"));
    expect(playNextSeason).toHaveBeenCalledWith("a");
  });

  it("looks back at the season that ended last, also when another one began later", async () => {
    addSeason("older", { createdAt: 1, completedAt: 20 });
    addSeason("newer", { createdAt: 2, completedAt: 10 });
    open();
    expect(await screen.findByTestId("champion-card")).toHaveTextContent("Season older champions");
  });

  it("says that a league between seasons gave up on its next one", async () => {
    addSeason("a");
    addSeason("a2", {
      createdAt: 2,
      status: "abandoned",
      championTeamId: null,
      featureFlags: { line: { firstSeasonId: "a", number: 2 } },
    });
    addSeason("b", { ...RUNNING, createdAt: 3 });
    open();
    const idle = await screen.findByRole("region", { name: "Between seasons" });
    expect(idle).toHaveTextContent("You abandoned season 2. Starting over begins at day 1");
    expect(await within(idle).findByRole("button", { name: /^Start season 2 over/ })).toBeEnabled();
  });

  it("shows three leagues between seasons, and the others when asked", async () => {
    for (const [i, id] of ["a", "b", "c", "d"].entries()) addSeason(id, { createdAt: i });
    addSeason("e", { ...RUNNING, createdAt: 9 });
    open();
    const idle = await screen.findByRole("region", { name: "Between seasons" });
    expect(within(idle).getAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(within(idle).getByRole("button", { name: "Show all 4 leagues" }));
    expect(within(idle).getAllByRole("listitem")).toHaveLength(4);
    expect(within(idle).getAllByRole("heading", { level: 3 })[3]).toHaveFocus();
  });

  it("shows how the open playoff series stand", async () => {
    addSeason("a", {
      ...RUNNING,
      currentGameDay: 15,
      playoffFormat: FINAL_FORMAT,
      rulesetVersion: HEAD_TO_HEAD_RULESET,
    });
    addGame("a", 0, ["suns", 0], ["owls", 6]);
    addGame("a", 14, ["suns", 1], ["owls", 0], { id: "a:final:1" });
    open();
    const card = await cardOf("Season a");
    await waitFor(() => expect(card).toHaveTextContent("The final"));
    const playoffs = await within(card).findByText("Playoffs");
    expect(playoffs.nextSibling).toHaveTextContent("The finalOWLReno Owls0–SUNReno Suns1");
    expect(card).not.toHaveTextContent("Up next");
  });
});
