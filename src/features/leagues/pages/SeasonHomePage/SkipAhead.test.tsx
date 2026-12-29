import { playAhead, type PlayAheadInput } from "@feat/league/storage/leagueStore";
import { mayReplayLeftGames } from "@feat/leagues/utils/leftGames";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SkipAhead from "./SkipAhead";

vi.mock("@feat/league/storage/leagueStore", () => ({ playAhead: vi.fn() }));
vi.mock("@feat/leagues/utils/leftGames", () => ({ mayReplayLeftGames: vi.fn() }));

const onBusy = vi.fn();
const onStart = vi.fn();
let run: PlayAheadInput;
let finish: (result: { gamesSimulated: number }) => void;
let fail: (error: Error) => void;

const open = (props: Partial<React.ComponentProps<typeof SkipAhead>> = {}) =>
  render(
    <SkipAhead
      seasonId="s_1"
      managesTeam={false}
      daysLeft={14}
      disabled={false}
      onBusy={onBusy}
      onStart={onStart}
      {...props}
    />,
  );
const click = (testId: string) => act(async () => fireEvent.click(screen.getByTestId(testId)));
const answer = (name: string) =>
  act(async () => {
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name }));
  });
const report = (played: number, total: number) =>
  act(async () => run.onProgress?.({ played, total }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(mayReplayLeftGames).mockResolvedValue(true);
  vi.mocked(playAhead).mockImplementation((input) => {
    run = input;
    return new Promise((resolve, reject) => {
      finish = resolve;
      fail = reject;
    });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SkipAhead", () => {
  it.each(["final", "playoffs"] as const)("says that it stops before the %s", (stopsBefore) => {
    open({ stopsBefore });
    fireEvent.click(screen.getByRole("button", { name: `Play to the ${stopsBefore}` }));
    const dialog = screen.getByRole("alertdialog", { name: `Play to the ${stopsBefore}?` });
    expect(dialog).toHaveAccessibleDescription(
      `This plays all the games that are left before the ${stopsBefore}.`,
    );
  });

  it("plays a week once, shows how far it is and then says what it did", async () => {
    open();
    const button = screen.getByTestId("play-week-button");
    fireEvent.click(button);
    fireEvent.click(button);
    await act(async () => {});
    expect(playAhead).toHaveBeenCalledOnce();
    expect(run).toMatchObject({ seasonId: "s_1", days: 7 });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // It can be waiting for its turn, and be stopped then too.
    expect(screen.getByText("Starting…")).toHaveFocus();
    expect(screen.getByTestId("skip-ahead-stop-button")).toBeEnabled();
    expect(onBusy).toHaveBeenLastCalledWith(true);

    await report(3, 28);
    expect(screen.getByRole("progressbar", { name: "Played 3 of 28 games" })).toHaveValue(3);
    expect(screen.queryByTestId("play-to-end-button")).not.toBeInTheDocument();

    await act(async () => finish({ gamesSimulated: 28 }));
    expect(screen.getByRole("status")).toHaveTextContent("Played 28 games.");
    expect(screen.getByRole("status")).toHaveFocus();
    expect(onBusy).toHaveBeenLastCalledWith(false);
  });

  it("stops when asked", async () => {
    open();
    await click("play-to-end-button");
    await answer("Play to the end");
    expect(run.days).toBeUndefined();
    await report(0, 56);
    await click("skip-ahead-stop-button");
    expect(run.signal?.aborted).toBe(true);
    expect(screen.getByRole("status")).toHaveTextContent("Stopping after this game…");

    await act(async () => finish({ gamesSimulated: 1 }));
    expect(screen.getByRole("status")).toHaveTextContent("Stopped after 1 game.");
  });

  it("stops when the page is left", async () => {
    const { unmount } = open();
    await click("play-to-end-button");
    await answer("Play to the end");
    unmount();
    expect(run.signal?.aborted).toBe(true);
    await act(async () => finish({ gamesSimulated: 1 }));
  });

  it("asks before it plays the games of a managed team", async () => {
    open({ managesTeam: true });
    await click("play-week-button");
    const dialog = screen.getByRole("alertdialog", { name: "Play a week?" });
    expect(dialog).toHaveAccessibleDescription(/your team's games.*without you managing them/);
    await answer("Cancel");
    expect(playAhead).not.toHaveBeenCalled();
    expect(mayReplayLeftGames).not.toHaveBeenCalled();

    await click("play-week-button");
    await answer("Play a week");
    expect(playAhead).toHaveBeenCalledOnce();
  });

  it("asks before it ends a season, also without a managed team", async () => {
    open();
    await click("play-to-end-button");
    expect(screen.getByRole("alertdialog", { name: "Play to the end?" })).toBeVisible();
    await answer("Cancel");
    expect(playAhead).not.toHaveBeenCalled();
    expect(onBusy).not.toHaveBeenCalled();
  });

  it("withdraws an unanswered question when another tab advances the week", async () => {
    const props = { seasonId: "s_1", managesTeam: true, disabled: false, onBusy, onStart };
    const { rerender } = render(<SkipAhead {...props} daysLeft={14} />);
    await click("play-week-button");
    expect(screen.getByRole("alertdialog")).toBeVisible();
    rerender(<SkipAhead {...props} daysLeft={13} />);
    await act(async () => {});
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onStart).not.toHaveBeenCalled();
    expect(playAhead).not.toHaveBeenCalled();
  });

  it("does not start a run if the page closes during the check for unfinished games", async () => {
    let allow = () => {};
    vi.mocked(mayReplayLeftGames).mockReturnValueOnce(
      new Promise((resolve) => {
        allow = () => resolve(true);
      }),
    );
    const { unmount } = open();
    await click("play-week-button");
    unmount();
    await act(async () => allow());
    expect(onStart).not.toHaveBeenCalled();
    expect(playAhead).not.toHaveBeenCalled();
  });

  it("drops its result once something else is simulated", async () => {
    const props = { seasonId: "s_1", managesTeam: false, daysLeft: 14, onBusy, onStart };
    const { rerender } = render(<SkipAhead {...props} disabled={false} />);
    await click("play-week-button");
    await act(async () => finish({ gamesSimulated: 28 }));
    rerender(<SkipAhead {...props} disabled />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("plays nothing when the player would rather finish a game", async () => {
    vi.mocked(mayReplayLeftGames).mockResolvedValue(false);
    open();
    await click("play-week-button");
    expect(playAhead).not.toHaveBeenCalled();
    expect(onBusy).toHaveBeenLastCalledWith(false);
    expect(onStart).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("says what went wrong, and can be tried again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    open();
    await click("play-week-button");
    await act(async () => fail(new Error("Played in another tab.")));
    expect(screen.getByRole("alert")).toHaveTextContent("Played in another tab.");
    await click("play-week-button");
    expect(playAhead).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("offers a week only while more than a week is left", () => {
    open({ daysLeft: 7 });
    expect(screen.queryByTestId("play-week-button")).not.toBeInTheDocument();
    expect(screen.getByTestId("play-to-end-button")).toBeInTheDocument();
  });
});
