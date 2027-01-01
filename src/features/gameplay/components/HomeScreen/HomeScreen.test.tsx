import * as React from "react";

import { sendEvent } from "@shared/utils/analytics";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import HomeScreen from "./index";
import type ProgressReminder from "./ProgressReminder";

vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn() }));
vi.mock("./ProgressReminder", () => ({
  default: (({ onDismiss }) => (
    <button onClick={onDismiss}>Later</button>
  )) satisfies typeof ProgressReminder,
}));

describe("HomeScreen", () => {
  const noop = vi.fn();
  const nothing = { inPlay: 0, hasPastSeasons: false, unfinished: [] };
  const mine = {
    id: "mine",
    kind: "exhibition",
    place: "Exhibition",
    status: "Just started",
    playedAt: 99,
    current: true,
  } as const;

  it("renders the home screen", () => {
    render(<HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} />);
    expect(screen.getByTestId("home-screen")).toBeInTheDocument();
  });

  it("puts the focus on the Leagues button once the reminder above it is gone", () => {
    render(
      <HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} onOpenLeagues={noop} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(screen.getByTestId("home-leagues-button")).toHaveFocus();
  });

  it("shows the New Game button", () => {
    render(<HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} />);
    expect(screen.getByTestId("home-new-game-button")).toBeInTheDocument();
  });

  it("shows the Load Saved Game button", () => {
    render(<HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} />);
    expect(screen.getByTestId("home-load-saves-button")).toBeInTheDocument();
  });

  it("shows the Manage Teams button", () => {
    render(<HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} />);
    expect(screen.getByTestId("home-manage-teams-button")).toBeInTheDocument();
  });

  it("shows no Resume button when there is nothing to go on with", () => {
    render(
      <HomeScreen
        onNewGame={noop}
        onLoadSaves={noop}
        onManageTeams={noop}
        onResumeCurrent={noop}
        leagues={nothing}
      />,
    );
    expect(screen.queryByTestId("home-resume-current-game-button")).not.toBeInTheDocument();
  });

  it("calls onNewGame when New Game button is clicked", () => {
    const onNewGame = vi.fn();
    render(<HomeScreen onNewGame={onNewGame} onLoadSaves={noop} onManageTeams={noop} />);
    fireEvent.click(screen.getByTestId("home-new-game-button"));
    expect(onNewGame).toHaveBeenCalled();
  });

  it("calls onLoadSaves when Load Saved Game button is clicked", () => {
    const onLoadSaves = vi.fn();
    render(<HomeScreen onNewGame={noop} onLoadSaves={onLoadSaves} onManageTeams={noop} />);
    fireEvent.click(screen.getByTestId("home-load-saves-button"));
    expect(onLoadSaves).toHaveBeenCalled();
  });

  it("calls onManageTeams when Manage Teams button is clicked", () => {
    const onManageTeams = vi.fn();
    render(<HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={onManageTeams} />);
    fireEvent.click(screen.getByTestId("home-manage-teams-button"));
    expect(onManageTeams).toHaveBeenCalled();
  });

  it("calls onResumeCurrent when Resume button is clicked", () => {
    const onResumeCurrent = vi.fn();
    render(
      <HomeScreen
        onNewGame={noop}
        onLoadSaves={noop}
        onManageTeams={noop}
        onResumeCurrent={onResumeCurrent}
        leagues={{ ...nothing, unfinished: [mine] }}
      />,
    );
    fireEvent.click(screen.getByTestId("home-resume-current-game-button"));
    expect(onResumeCurrent).toHaveBeenCalled();
  });

  it("does NOT show Help button when onHelp is not provided", () => {
    render(<HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} />);
    expect(screen.queryByTestId("home-help-button")).not.toBeInTheDocument();
  });

  it("shows Help button when onHelp is provided", () => {
    render(<HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} onHelp={noop} />);
    expect(screen.getByTestId("home-help-button")).toBeInTheDocument();
  });

  it("calls onHelp when Help button is clicked", () => {
    const onHelp = vi.fn();
    render(<HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} onHelp={onHelp} />);
    fireEvent.click(screen.getByTestId("home-help-button"));
    expect(onHelp).toHaveBeenCalled();
  });

  it("links to the help, for search engines and for opening it in a new tab", () => {
    const onHelp = vi.fn();
    render(<HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} onHelp={onHelp} />);
    const link = screen.getByRole("link", { name: "How to Play" });
    expect(link).toHaveAttribute("href", "/help/");
    fireEvent.click(link, { ctrlKey: true });
    expect(onHelp).not.toHaveBeenCalled();
  });

  it("does NOT show Career Stats button when onCareerStats is not provided", () => {
    render(<HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} />);
    expect(screen.queryByTestId("home-career-stats-button")).not.toBeInTheDocument();
  });

  it("shows Career Stats button when onCareerStats is provided", () => {
    render(
      <HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} onCareerStats={noop} />,
    );
    expect(screen.getByTestId("home-career-stats-button")).toBeInTheDocument();
  });

  it("calls onCareerStats when Career Stats button is clicked", () => {
    const onCareerStats = vi.fn();
    render(
      <HomeScreen
        onNewGame={noop}
        onLoadSaves={noop}
        onManageTeams={noop}
        onCareerStats={onCareerStats}
      />,
    );
    fireEvent.click(screen.getByTestId("home-career-stats-button"));
    expect(onCareerStats).toHaveBeenCalled();
  });

  it("orders the shortcuts like the header", () => {
    const { container } = render(
      <HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} onCareerStats={noop} />,
    );
    const allButtons = Array.from(container.querySelectorAll("button"));
    const careerIndex = allButtons.findIndex(
      (btn) => btn.dataset.testid === "home-career-stats-button",
    );
    const manageIndex = allButtons.findIndex(
      (btn) => btn.dataset.testid === "home-manage-teams-button",
    );
    expect(careerIndex).toBeGreaterThanOrEqual(0);
    expect(manageIndex).toBeGreaterThanOrEqual(0);
    expect(careerIndex).toBeGreaterThan(manageIndex);
  });

  it("does NOT show the report link when onContact is not provided", () => {
    render(<HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} />);
    expect(screen.queryByTestId("home-report-link")).not.toBeInTheDocument();
  });

  it("opens the GitHub forms in a new tab", () => {
    render(
      <HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} onContact={noop} />,
    );
    const link = screen.getByRole("link", { name: "Report a bug or idea" });
    expect(link).toHaveAttribute(
      "href",
      "https://github.com/gumlark/blipit-legends/issues/new/choose",
    );
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("opens the contact page instead of GitHub when offline", () => {
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const onContact = vi.fn();
    render(
      <HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} onContact={onContact} />,
    );
    const stayed = !fireEvent.click(screen.getByTestId("home-report-link"));
    onLine.mockRestore();
    expect(stayed).toBe(true);
    expect(onContact).toHaveBeenCalledOnce();
  });

  it("links to the studio, in a new tab", () => {
    render(<HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} />);
    const studioLink = screen.getByRole("link", { name: "A Gumlark game" });
    expect(studioLink).toHaveAttribute("href", "https://gumlark.com/?utm_source=blipit");
    expect(studioLink).toHaveAttribute("target", "_blank");
    expect(studioLink).toHaveAttribute("rel", "noopener noreferrer");
    expect(sendEvent).not.toHaveBeenCalled();
    fireEvent.click(studioLink);
    expect(vi.mocked(sendEvent).mock.calls).toEqual([["link_clicked", { link: "gumlark" }]]);
    expect(screen.queryByText(/created by/i)).toBeNull();
  });

  it("shows which version is running", () => {
    render(<HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} />);
    expect(screen.getByTestId("home-version")).toHaveTextContent(/^Version \S+/);
  });

  it("always shows the League Mode teaser", () => {
    render(<HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} />);
    expect(screen.getByTestId("league-play-teaser")).toBeInTheDocument();
  });

  const game = {
    id: "test",
    kind: "game",
    place: "Hill League",
    when: "Day 3 of 14",
    teams: ["Coast", "Ridge"],
    score: [3, 1],
    status: "Inning 5",
    playedAt: 50,
    current: true,
  } as const;
  const next = {
    id: "a",
    kind: "next",
    place: "Coast League",
    when: "Day 3 of 14",
    teams: ["Coast", "Dunes"],
    status: "Up next",
    playedAt: 90,
  } as const;
  const exhibition = {
    id: "save_1",
    kind: "exhibition",
    place: "Exhibition",
    teams: ["Aces", "Hawks"],
    score: [0, 2],
    status: "Inning 7",
    playedAt: 70,
    save: { id: "save_1" } as never,
  } as const;
  const over = {
    id: "o",
    kind: "season",
    place: "Old League",
    when: "Season 1 is over",
    status: "Champions: Aces",
    playedAt: 10,
  } as const;
  const showLeagues = (leagues?: React.ComponentProps<typeof HomeScreen>["leagues"]) => {
    const calls = {
      onContinueSeason: vi.fn(),
      onOpenLeagues: vi.fn(),
      onStartLeague: vi.fn(),
      onResumeLeagueGame: vi.fn(),
      onLoadSave: vi.fn(),
      onLoadSaves: vi.fn(),
    };
    render(<HomeScreen onNewGame={noop} onManageTeams={noop} leagues={leagues} {...calls} />);
    return calls;
  };
  it("reserves the league action and prevents an early start during loading", () => {
    const calls = showLeagues(undefined);
    const card = screen.getByTestId("league-play-teaser");
    expect(card).toHaveAttribute("aria-busy", "true");
    const start = within(card).getByRole("button");
    expect(start).toBeDisabled();
    fireEvent.click(start);
    expect(calls.onOpenLeagues).not.toHaveBeenCalled();
    expect(calls.onStartLeague).not.toHaveBeenCalled();
  });

  it("starts a first league over the leagues page", () => {
    const calls = showLeagues({ inPlay: 0, hasPastSeasons: false });
    fireEvent.click(screen.getByRole("button", { name: "Start a League" }));
    expect(calls.onOpenLeagues).toHaveBeenCalledOnce();
    expect(calls.onStartLeague).not.toHaveBeenCalled();
  });

  it("opens setup directly between seasons and still offers the hub", () => {
    const calls = showLeagues({ inPlay: 0, hasPastSeasons: true });
    fireEvent.click(screen.getByRole("button", { name: "Start a League" }));
    expect(calls.onStartLeague).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByTestId("home-leagues-button"));
    expect(calls.onOpenLeagues).toHaveBeenCalledOnce();
  });

  it("leads with the game played last, and keeps its names out of recordings", () => {
    const calls = showLeagues({
      inPlay: 2,
      hasPastSeasons: false,
      unfinished: [next, { ...exhibition }, { ...game, playedAt: 95 }],
    });
    expect(screen.getByRole("heading", { name: "Pick up where you left off" })).toBeVisible();
    const go = screen.getByRole("button", {
      name: "Continue Hill League Day 3 of 14 Coast 3 Ridge 1 Inning 5",
    });
    expect(go).toBe(screen.getByTestId("home-resume-current-game-button"));
    expect(go.closest("[data-recording=shown]")).toBeNull();
    fireEvent.click(go);
    expect(calls.onResumeLeagueGame).toHaveBeenCalledExactlyOnceWith("test");
    // Then the one of the others that was played last.
    const lines = screen.getAllByRole("button", { name: /Next game|Continue$/ });
    expect(lines.map(({ textContent }) => textContent)).toEqual([
      "Coast League Coast at Dunes · Up next · Day 3 of 14 Next game",
      "Exhibition Aces at Hawks · 0–2 · Inning 7 Continue",
    ]);
    fireEvent.click(lines[0]);
    expect(calls.onContinueSeason).toHaveBeenCalledExactlyOnceWith("a");
    fireEvent.click(lines[1]);
    expect(calls.onLoadSave).toHaveBeenCalledExactlyOnceWith(exhibition.save);
    expect(screen.queryByRole("button", { name: /^All / })).toBeNull();
    expect(screen.getByTestId("home-leagues-button")).toHaveTextContent("2 in play");
  });

  it("shows two lines at most and leads to the rest", () => {
    const calls = showLeagues({
      inPlay: 2,
      hasPastSeasons: true,
      unfinished: [
        { ...game, playedAt: 95 },
        next,
        exhibition,
        over,
        { ...exhibition, id: "save_2", playedAt: 5 },
      ],
    });
    expect(screen.queryByText("Old League")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "All saved games" }));
    expect(calls.onLoadSaves).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "All leagues" }));
    expect(calls.onOpenLeagues).toHaveBeenCalledOnce();
  });

  it("offers the next season of a league that finished one", () => {
    const calls = showLeagues({ inPlay: 0, hasPastSeasons: true, unfinished: [over] });
    const go = screen.getByRole("button", {
      name: "Next season Old League Season 1 is over Champions: Aces",
    });
    fireEvent.click(go);
    expect(calls.onContinueSeason).toHaveBeenCalledExactlyOnceWith("o");
  });

  it("opens a league with no game of the player's own", () => {
    showLeagues({
      inPlay: 1,
      hasPastSeasons: false,
      unfinished: [{ ...next, teams: undefined, status: "Season in play" }],
    });
    expect(screen.getByRole("button", { name: /^Open league/ })).toBeVisible();
  });

  it("starts another league from the same button, in a quieter color", () => {
    const calls = showLeagues({ inPlay: 1, hasPastSeasons: false, unfinished: [next] });
    const start = screen.getByRole("button", { name: "Start a League" });
    fireEvent.click(start);
    expect(calls.onStartLeague).toHaveBeenCalledOnce();
  });

  it("shows no old score while the games are read again", () => {
    showLeagues({ inPlay: 1, hasPastSeasons: false, hadUnfinished: true });
    expect(screen.queryByText("Pick up where you left off")).toBeNull();
  });

  it("offers every way to play, practice included, before what the player keeps", () => {
    const onPractice = vi.fn();
    const { container } = render(
      <HomeScreen
        onNewGame={noop}
        onLoadSaves={noop}
        onManageTeams={noop}
        onOpenLeagues={noop}
        onPractice={onPractice}
        leagues={nothing}
      />,
    );
    const play = within(screen.getByRole("group", { name: "Play" })).getAllByRole("button");
    expect(play.map(({ textContent }) => textContent?.trim())).toEqual([
      "Start a League",
      "Exhibition Play one game",
      "Practice Take some swings",
    ]);
    fireEvent.click(play[2]);
    expect(onPractice).toHaveBeenCalledOnce();
    const places = within(screen.getByRole("navigation", { name: "Your clubhouse" }));
    expect(places.getAllByRole("listitem")).toHaveLength(4);
    expect(container.querySelector("#blipit-shortcuts")).not.toBeNull();
  });

  it("names the game in HTML and offers the stats introduction before a first result", () => {
    const onStatsIntro = vi.fn();
    render(
      <HomeScreen
        onNewGame={noop}
        onLoadSaves={noop}
        onManageTeams={noop}
        onStatsIntro={onStatsIntro}
      />,
    );
    expect(screen.getByRole("heading", { name: "BlipIt Baseball Legends" })).toBeVisible();
    expect(screen.getByTestId("home-art")).toHaveAttribute("alt", "");
    fireEvent.click(screen.getByTestId("home-stats-intro"));
    expect(onStatsIntro).toHaveBeenCalledOnce();
  });
});
