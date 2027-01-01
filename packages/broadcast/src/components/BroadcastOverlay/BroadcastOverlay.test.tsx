import * as React from "react";

import type { PregameBoard } from "@blipit/scene3d/timeline/types";
import type { ContextValue, DecisionType, PlayEvent, State } from "@feat/gameplay/context/index";
import { GameContext } from "@feat/gameplay/context/index";
import { DEFAULT_MANAGER_DECISION_VALUES } from "@feat/gameplay/context/managerDecisionValues";
import type { PitchRecord } from "@feat/gameplay/context/pitchLocation";
import { isFreeSpaceOpen, setFreeSpaceOpen } from "@feat/space/freeSpace";
import { theme } from "@shared/theme";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dismissUnsaved, watchOpening } from "@storage/deviceSpace";

import type { BoothLine } from "../../booth/types";
import { TV_SHOWS } from "../../booth/writer/phrases/promos";
import type { ClipView } from "../../director/Director";
import { describeHighlight } from "../../highlights/describe";
import { story, THIRD } from "../../highlights/story.testHelper";
import { handChange, handPitch, handState, withRunners } from "../../testing/handPlays.testHelper";
import type { PlayScript } from "../../timeline/playScript";
import type { BroadcastOverlayProps, MoreItem } from "../props";
import { scorebugView } from "../scorebugView";
import { DEFAULT_BROADCAST_SETTINGS } from "../settings";
import BroadcastOverlay from ".";

const store = vi.hoisted(() => ({ getCareerStats: vi.fn(), getPlayerCareerPitching: vi.fn() }));
vi.mock("@feat/careerStats/storage/gameHistoryStore", () => ({
  GameHistoryStore: store,
  MIN_AB_FOR_AVG_LEADER: 20,
  MIN_OUTS_FOR_ERA_LEADER: 30,
}));
vi.mock("@shared/hooks/useTeamWithRoster", () => ({ useTeamWithRoster: () => null }));
vi.mock("@feat/gameplay/utils/announce", () => ({ playDecisionChime: vi.fn() }));

const look = (abbreviation: string, home: boolean) => ({
  primary: home ? "#e4572e" : "#0b5fa5",
  secondary: "#ffffff",
  home,
  abbreviation,
});

const manager = (managerMode = true): BroadcastOverlayProps["manager"] => ({
  controls: {
    managerMode,
    strategy: "balanced",
    managedTeam: 0,
    teams: ["Harbor Kites", "Mesa Foxes"],
    notifPermission: "granted",
    gameStarted: true,
    onManagerModeChange: vi.fn(),
    onStrategyChange: vi.fn(),
    onManagedTeamChange: vi.fn(),
    onRequestNotifPermission: vi.fn(),
  },
  tuning: { values: DEFAULT_MANAGER_DECISION_VALUES, onChange: vi.fn(), onReset: vi.fn() },
});

const setup = (
  state: Partial<ContextValue> = {},
  overrides: Partial<BroadcastOverlayProps> = {},
) => {
  const dispatch = vi.fn();
  const props: BroadcastOverlayProps = {
    teams: [look("HBK", false), look("MSA", true)],
    revealed: null,
    thrown: null,
    settings: DEFAULT_BROADCAST_SETTINGS,
    onSettingsChange: vi.fn(),
    playback: {
      paused: false,
      onPausedChange: vi.fn(),
      onSkip: vi.fn(),
      onReplay: vi.fn(),
      pregame: null,
      unfolding: false,
    },
    replay: null,
    highlights: null,
    onWatchHighlights: null,
    fullscreen: { active: false, onToggle: vi.fn() },
    floating: null,
    picture: { autoLevel: "medium", size: () => null, onResetView: vi.fn() },
    alerts: { volume: 0.5, onVolumeChange: vi.fn(), onToggleMute: vi.fn() },
    voice: { kind: "device", reason: null },
    manager: manager(),
    caption: null,
    reducedMotion: false,
    ...overrides,
  };
  const ui = (nextState: Partial<ContextValue>, nextProps: Partial<BroadcastOverlayProps>) => (
    <ThemeProvider theme={theme}>
      <GameContext.Provider
        value={{ ...handState(), log: [], dispatchLog: vi.fn(), dispatch, ...nextState }}
      >
        <BroadcastOverlay {...props} {...nextProps} />
      </GameContext.Provider>
    </ThemeProvider>
  );
  const view = render(ui(state, {}));
  return {
    dispatch,
    props,
    update: (nextState: Partial<ContextValue>, nextProps: Partial<BroadcastOverlayProps> = {}) =>
      view.rerender(ui(nextState, nextProps)),
  };
};

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
/** A second page of the settings, by its row on the first. */
const openPage = (row: RegExp) => {
  press("Broadcast settings");
  press(row);
};
const graphicKind = () => screen.queryByTestId("broadcast-graphic")?.dataset.kind ?? null;

beforeEach(() => {
  vi.useFakeTimers();
  // Still reading, unless a test says otherwise.
  store.getCareerStats.mockReturnValue(new Promise(() => {}));
  store.getPlayerCareerPitching.mockResolvedValue([]);
});
afterEach(() => {
  Object.defineProperty(document, "hidden", { value: false, configurable: true });
  vi.useRealTimers();
});

describe("on a full device", () => {
  afterEach(dismissUnsaved);
  const full = new DOMException("Encountered full disk", "QuotaExceededError");

  it("says so on the picture only where it covers the note above the game", async () => {
    await watchOpening(() => Promise.reject(full)).catch(() => undefined);
    const { props, update } = setup();
    const tag = () => screen.queryByRole("button", { name: /device full/ });
    expect(tag()).not.toBeInTheDocument();
    update({}, { fullscreen: { ...props.fullscreen, active: true } });
    fireEvent.click(tag()!);
    expect(isFreeSpaceOpen()).toBe(true);
    setFreeSpaceOpen(false);
  });
});

it("has no way to change the time of day during a game", () => {
  setup({ timeOfDay: "night" });
  for (const name of ["Broadcast settings", "Manager", "More"]) {
    press(name);
    expect(screen.queryByText(/time of day|sunset/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/time of day|sunset/i)).not.toBeInTheDocument();
    press(new RegExp(`^close ${name}`, "i"));
  }
});

describe("scorebug", () => {
  it("previews caption size and changes motion independently in Radio", () => {
    const settings = { ...DEFAULT_BROADCAST_SETTINGS, watching: "radio" as const };
    const { props, update } = setup({}, { settings, picture: null });
    openPage(/^Captions and voices/);
    const size = screen.getByRole("combobox", { name: "Caption size" });
    expect(size).toHaveValue("standard");
    size.focus();
    fireEvent.change(size, { target: { value: "larger" } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({ captionSize: "larger" });
    update({}, { settings: { ...settings, captionSize: "larger" } });
    expect(size).toHaveFocus();
    expect(screen.getByText(/Two outs\. Runner on second\./)).toHaveStyle({
      fontSize: theme.fontSizes.dialogTitle,
    });
    press("Back to all settings");
    expect(screen.queryByRole("button", { name: /^Picture quality/ })).toBeNull();
    press(/^Motion/);
    const motion = screen.getByRole("combobox", { name: "Motion" });
    expect(motion).toHaveValue("device");
    fireEvent.change(motion, { target: { value: "reduce" } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({ motion: "reduce" });
  });

  it.each(["tv", "radio"] as const)("rechecks a held %s call when the font changes", (watching) => {
    const settings = { ...DEFAULT_BROADCAST_SETTINGS, watching };
    const field = watching === "radio" ? <button>Field key</button> : null;
    const { update } = setup(
      {},
      {
        settings,
        field,
        caption: { speaker: "color", text: "Two away.", energy: "engaged", priority: 8 },
      },
    );
    const call = screen.getByTestId(field ? "classic-caption" : "broadcast-caption");
    expect(call).toHaveStyle({ fontSize: theme.fontSizes.display });
    expect(call).not.toHaveAttribute("tabindex");
    Object.defineProperty(call, "scrollHeight", { configurable: true, value: 100 });
    update({}, { settings: { ...settings, captionSize: "larger" } });
    expect(call).toHaveStyle({ fontSize: theme.fontSizes.dialogTitle });
    expect(call).toHaveAttribute("tabindex", "0");
    Object.defineProperty(call, "scrollHeight", { value: 0 });
    update({}, { settings });
    expect(call).not.toHaveAttribute("tabindex");
  });

  it("keeps the field and caption space mounted across booth changes, silence and captions off", () => {
    const settings = { ...DEFAULT_BROADCAST_SETTINGS, watching: "radio" as const, captions: true };
    const { update } = setup({}, { settings, picture: null, field: <button>Field key</button> });
    const space = screen.getByTestId("field-caption-space");
    const key = screen.getByText("Field key");
    const caption = {
      speaker: "color",
      text: "Two away.",
      energy: "engaged",
      priority: 8,
    } as const;
    for (const speaker of ["color", "play_by_play"] as const) {
      update({}, { caption: { ...caption, speaker } });
      expect(within(space).getByTestId("classic-caption")).toHaveTextContent("Two away.");
      expect(screen.getByText("Field key")).toBe(key);
    }
    update({}, { caption: null });
    expect(space).toBeEmptyDOMElement();
    update({}, { caption, settings: { ...settings, captions: false } });
    expect(screen.getByTestId("field-caption-space")).toBe(space);
    expect(space).toBeEmptyDOMElement();
    update({}, { field: null });
    expect(screen.queryByTestId("field-caption-space")).toBeNull();
  });

  it("lets Escape close the field's runner list and return to the bases", () => {
    setup({ baseLayout: [1, 1, 1] }, { field: <button>Field key</button> });
    const button = screen.getByRole("button", { name: "Show runner names" });
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const names = screen.getByTestId("bug-runners");
    expect(within(names).getAllByRole("listitem")).toHaveLength(3);
    fireEvent.keyDown(names, { key: "Escape" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
  });

  it("keeps expanded runners through a decision and restores focus after More", () => {
    setup(
      { baseLayout: [0, 1, 0], pendingDecision: { kind: "bunt" } },
      { field: <button>Field key</button> },
    );
    const bases = screen.getByRole("button", { name: "Show runner names" });
    fireEvent.click(bases);
    const names = screen.getByTestId("bug-runners");
    const more = screen.getByRole("button", { name: "More" });
    more.focus();
    fireEvent.click(more);
    const close = screen.getByRole("button", { name: "Close more" });
    expect(close).toHaveFocus();
    expect(names).toBeVisible();
    fireEvent.keyDown(close, { key: "Escape" });
    expect(more).toHaveFocus();
    expect(screen.getByRole("group", { name: "Manager decision" })).toBeVisible();
    expect(bases).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(names, { key: "Escape" });
    expect(bases).toHaveFocus();
    expect(bases).toHaveAttribute("aria-expanded", "false");
  });

  it("shares the bug, captions and transport with the field and offers replay only with a picture", () => {
    const settings = { ...DEFAULT_BROADCAST_SETTINGS, watching: "radio" as const, captions: true };
    const { props, update } = setup(
      {},
      {
        field: <button>Field key</button>,
        settings,
        picture: null,
        caption: { speaker: "color", text: "Two away.", energy: "engaged", priority: 8 },
      },
    );
    const bug = screen.getByTestId("broadcast-scorebug");
    expect(screen.getByTestId("classic-caption")).toHaveTextContent("Two away.");
    press("Replay the last play");
    expect(props.playback.onReplay).toHaveBeenCalledOnce();
    press("Broadcast settings");
    expect(screen.getByText("Field key").closest("[inert]")).not.toBeNull();
    press("Close broadcast settings");
    update({}, { field: null });
    expect(screen.getByTestId("broadcast-scorebug")).toBe(bug);
    expect(screen.queryByTestId("classic-caption")).toBeNull();
    const audioReplay = screen.getByRole("button", { name: "Replay the last play" });
    expect(audioReplay).toBeDisabled();
    expect(audioReplay).toHaveAccessibleDescription(/Show field or choose TV/);
    fireEvent.click(audioReplay);
    fireEvent.keyDown(document.body, { key: "r" });
    expect(props.playback.onReplay).toHaveBeenCalledOnce();
  });

  it("shows a pitch's speed before its outcome, and nothing where none was measured", () => {
    const pitch = handPitch({ result: "ground_out" });
    const reading = { pitch: "changeup", milesPerHour: 84 } as const;
    const measured = {
      ...pitch,
      after: { ...pitch.after, atBatPitches: [{ reading } as PitchRecord] },
    };
    const { update } = setup(pitch.before, { thrown: measured });
    expect(screen.getByTestId("bug-pitch")).toHaveTextContent("Last pitch: 84 mph Changeup");
    expect(graphicKind()).not.toBe("play");
    update(pitch.before, { thrown: pitch });
    expect(screen.queryByTestId("bug-pitch")).not.toBeInTheDocument();
  });

  it("shows the whole situation and names the runners on request", () => {
    const { lineupOrder } = handState();
    setup({
      score: [12, 10],
      inning: 11,
      balls: 3,
      strikes: 2,
      outs: 2,
      baseLayout: [1, 1, 1],
      baseRunnerIds: [lineupOrder[0][0], lineupOrder[0][1], lineupOrder[0][2]],
      pitcherPitchCount: [0, 104],
    });
    expect(screen.getByTestId("bug-score-0")).toHaveTextContent("12");
    expect(screen.getByTestId("bug-score-1")).toHaveTextContent("10");
    expect(screen.getByTestId("bug-inning")).toHaveTextContent("11");
    expect(screen.getByTestId("bug-count")).toHaveTextContent("3-2");
    expect(screen.getByTestId("bug-outs")).toHaveAttribute("data-outs", "2");
    expect(screen.getByTestId("bug-pitch-count")).toHaveTextContent("104");
    for (const base of [1, 2, 3]) {
      expect(screen.getByTestId(`bug-base-${base}`)).toHaveAttribute("data-occupied", "true");
    }
    press("Show runner names");
    expect(within(screen.getByTestId("bug-runners")).getAllByRole("listitem")).toHaveLength(3);
  });

  it("stays on screen during replays", () => {
    const replay = {
      position: 0.4,
      onSeek: vi.fn(),
      rate: 1,
      onRateChange: vi.fn(),
      onExit: vi.fn(),
    };
    setup({}, { replay });
    expect(screen.getByTestId("broadcast-scorebug")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Replay position"), { target: { value: "75" } });
    expect(replay.onSeek).toHaveBeenCalledWith(0.75);
    fireEvent.change(screen.getByLabelText("Replay speed"), { target: { value: "0.25" } });
    expect(replay.onRateChange).toHaveBeenCalledWith(0.25);
    press("Live");
    expect(replay.onExit).toHaveBeenCalled();
  });
});

describe("graphics", () => {
  const twoOut = handState({ outs: 2, pitcherPitchCount: [0, 14] });
  // A run on the last out, so that its card stays longer.
  const ender = handPitch({
    ...{ before: withRunners(twoOut, [false, true, true]), result: "single", runs: 1 },
    outs: 1,
  });

  it("runs the play, the line score and who is due up in order", () => {
    setup(ender.after, { revealed: ender });
    expect(graphicKind()).toBe("play");
    expect(screen.getByTestId("bug-outs")).toHaveAttribute("data-outs", "3");
    act(() => vi.advanceTimersByTime(7100));
    expect(graphicKind()).toBe("inning");
    expect(screen.getByTestId("bug-outs")).toHaveAttribute("data-outs", "0");
    act(() => vi.advanceTimersByTime(7100));
    expect(graphicKind()).toBe("due");
    act(() => vi.advanceTimersByTime(6100));
    expect(graphicKind()).toBeNull();
  });

  it.each(["live", "pause", "replay"] as const)(
    "changes the phone matchup and pitch count with the third-out scoreboard (%s)",
    (mode) => {
      // Both starters normally have the same name in these fixtures.
      const [away, home] = ender.before.rosterPitchers;
      const playerOverrides: State["playerOverrides"] = [
        { [away[0]]: { nickname: "Away Starter" } },
        { [home[0]]: { nickname: "Home Starter" } },
      ];
      const before = { ...ender.before, playerOverrides };
      const after = { ...ender.after, playerOverrides };
      const matchupDock = document.createElement("div");
      const field = mode === "pause";
      const { props, update } = setup(after, {
        matchupDock,
        revealed: { ...ender, before, after },
        ...(field && {
          settings: { ...DEFAULT_BROADCAST_SETTINGS, watching: "radio", pacing: "fast" } as const,
          field: <button>Field key</button>,
          picture: null,
        }),
      });
      const check = (lineup: State, outs: number) => {
        const { batter, pitcher, half } = scorebugView(lineup);
        const pitches = after.pitcherPitchCount[half === 0 ? 1 : 0];
        const names = Array.from(
          matchupDock.querySelectorAll("strong"),
          (name) => name.textContent,
        );
        expect(screen.getByTestId("bug-outs")).toHaveAttribute("data-outs", String(outs));
        expect(screen.getByTestId("bug-pitch-count").textContent).toBe(String(pitches));
        expect(screen.getByTestId("broadcast-scorebug")).toHaveTextContent(`${batter} batting.`);
        expect(screen.getByTestId("broadcast-scorebug")).toHaveTextContent(`${pitcher} pitching,`);
        expect(names).toEqual([batter, pitcher]);
        expect(matchupDock).toHaveTextContent(`${pitches} ${pitches === 1 ? "pitch" : "pitches"}`);
      };
      check(before, 3);
      if (mode !== "live") {
        update(after, {
          playback: { ...props.playback, paused: mode === "pause" },
          autoReplay: mode === "replay",
        });
        act(() => vi.advanceTimersByTime(60_000));
        check(before, 3);
        update(after);
      }
      act(() => vi.advanceTimersByTime(7100));
      check(after, 0);
    },
  );

  it("does not introduce the next hitter until the last one has reached first", () => {
    const walk = handPitch({ result: "walk" });
    const { update, props } = setup(walk.after, { revealed: walk });
    const walking = { revealed: walk, playback: { ...props.playback, unfolding: true } };
    update(walk.after, walking);
    expect(graphicKind()).toBe("play");
    act(() => vi.advanceTimersByTime(8000));
    expect(graphicKind()).toBeNull();
    update(walk.after, { revealed: walk });
    expect(graphicKind()).toBe("matchup");
  });

  it("holds the graphic while paused", () => {
    const { update, props } = setup(ender.after, { revealed: ender });
    const paused = { revealed: ender, playback: { ...props.playback, paused: true } };
    act(() => vi.advanceTimersByTime(1000));
    update(ender.after, paused);
    act(() => vi.advanceTimersByTime(60_000));
    expect(graphicKind()).toBe("play");
    update(ender.after, { revealed: ender });
    act(() => vi.advanceTimersByTime(6100));
    expect(graphicKind()).toBe("inning");
  });

  it("drops filler at fast pacing and everything at instant", () => {
    const settings = { ...DEFAULT_BROADCAST_SETTINGS, pacing: "instant" as const };
    const { update } = setup(ender.after, { revealed: ender, settings });
    expect(graphicKind()).toBeNull();
    const pitch = handPitch({ outcome: "ball" });
    update(pitch.after, { revealed: pitch, settings: { ...settings, pacing: "fast" } });
    expect(graphicKind()).toBeNull();
    update(pitch.after, { revealed: pitch, settings: { ...settings, pacing: "realistic" } });
    expect(graphicKind()).toBe("pitch");
  });
});

describe("opening", () => {
  const card = () => screen.getByTestId("broadcast-graphic");
  const batting = { atBats: 200, hits: 57, homers: 12, rbi: 31 };

  const showing = (board: PregameBoard | null) => ({
    playback: { ...playback(), pregame: { t: 0, board } },
  });
  const playback = () => ({
    paused: false,
    onPausedChange: vi.fn(),
    onSkip: vi.fn(),
    onReplay: null,
    pregame: null,
    unfolding: false,
  });

  it("presents the teams and both lineups, then the first hitter once the first play is on", async () => {
    const start = handState();
    const leadoff = start.lineupOrder[0][0];
    store.getCareerStats.mockResolvedValue({ [leadoff]: batting });
    store.getPlayerCareerPitching.mockImplementation((id: string) =>
      Promise.resolve([
        { gameId: "earlier", outsPitched: 54, earnedRuns: 6 },
        { gameId: "this", outsPitched: 27, earnedRuns: 90, id },
      ]),
    );
    const state = { ...start, gameInstanceId: "this" };
    const { update } = setup(state, { playback: { ...playback(), onSkip: null } });
    await act(async () => {});
    expect(store.getCareerStats).toHaveBeenCalledWith(expect.arrayContaining([leadoff]), {
      excludeGameId: "this",
    });
    // The voices are still on their way: nothing may be used up before anyone is on the air.
    act(() => vi.advanceTimersByTime(20_000));
    expect(graphicKind()).toBeNull();
    update(state, showing(null));
    expect(graphicKind()).toBeNull();
    update(state, showing({ kind: "title" }));
    expect(graphicKind()).toBe("title");
    expect(card()).toHaveTextContent("Harbor Kites");
    expect(card()).toHaveTextContent("Mesa Foxes");
    expect(card()).toHaveTextContent("Career 3.00 ERA");
    // It stays until the announcers are done with it.
    act(() => vi.advanceTimersByTime(60_000));
    expect(graphicKind()).toBe("title");
    for (const team of [0, 1] as const) {
      update(state, showing({ kind: "lineup", team, page: 1 }));
      expect(graphicKind()).toBe("lineup");
      expect(card()).toHaveTextContent(["HBK", "MSA"][team]);
      expect(within(card()).getAllByRole("listitem")).toHaveLength(9);
      expect(within(card()).getByRole("list")).toHaveAttribute("data-reading", "1");
    }
    update(state, showing(null));
    expect(graphicKind()).toBeNull();
    update(state, { playback: playback() });
    expect(graphicKind()).toBe("career");
    expect(card()).toHaveTextContent("Career .285, 12 HR, 31 RBI");
    act(() => vi.advanceTimersByTime(6100));
    expect(graphicKind()).toBeNull();
  });

  it("leaves out averages over a handful of at-bats", async () => {
    const start = handState();
    store.getCareerStats.mockResolvedValue({
      [start.lineupOrder[0][0]]: { ...batting, atBats: 19 },
    });
    setup(start);
    await act(async () => {});
    expect(graphicKind()).toBeNull();
  });

  it("does not open a game that is already under way, or repeat itself", () => {
    const { update } = setup({ pitcherPitchCount: [0, 1], strikes: 1 });
    expect(graphicKind()).toBeNull();
    update({ inning: 4 });
    expect(graphicKind()).toBeNull();
  });

  it("shows a manager's move, then goes on with the new player in the lineup", () => {
    const start = handState();
    const [sub] = start.rosterBench[0];
    const after = {
      ...start,
      lineupOrder: [[sub, ...start.lineupOrder[0].slice(1)], start.lineupOrder[1]] as [
        string[],
        string[],
      ],
      playerOverrides: [{ [sub]: { nickname: "Leo Walsh" } }, {}] as State["playerOverrides"],
    };
    const lineup = showing({ kind: "lineup", team: 0, page: 0 });
    const { update } = setup(start, lineup);
    expect(card()).not.toHaveTextContent("Walsh");
    const revealed = { ...handChange(start, "pinch_hitter"), after };
    expect(revealed).toMatchObject({ inId: sub });
    update(after, { ...lineup, revealed });
    expect(graphicKind()).toBe("roster");
    act(() => vi.advanceTimersByTime(6100));
    expect(graphicKind()).toBe("lineup");
    expect(card()).toHaveTextContent("Walsh");
  });

  it("keeps career numbers for after a decision, and changes a matchup in place", async () => {
    const play = handPitch({ result: "strikeout" });
    let read = (_: unknown) => {};
    store.getCareerStats.mockReturnValue(new Promise((resolve) => (read = resolve)));
    const { update } = setup(play.after, { revealed: play });
    act(() => vi.advanceTimersByTime(7100));
    expect(graphicKind()).toBe("matchup");
    act(() => vi.advanceTimersByTime(3000));
    const { lineupOrder, batterIndex } = play.after;
    await act(async () => read({ [lineupOrder[0][batterIndex[0]]]: batting }));
    expect(graphicKind()).toBe("career");
    update({ ...play.after, pendingDecision: { kind: "bunt" } }, { revealed: play });
    expect(graphicKind()).toBeNull();
    act(() => vi.advanceTimersByTime(9000));
    update(play.after, { revealed: play });
    expect(graphicKind()).toBe("career");
    act(() => vi.advanceTimersByTime(3100));
    expect(graphicKind()).toBeNull();
  });

  it("reads careers once, whoever is on the mound", async () => {
    const start = handState();
    const { update } = setup(start);
    const reads = store.getCareerStats.mock.calls.length;
    const [starter] = start.rosterPitchers[1];
    update({ ...start, activePitcherIdx: [0, 1], substitutedOut: [[], [starter]] });
    await act(async () => {});
    expect(store.getCareerStats).toHaveBeenCalledTimes(reads);
  });

  it("goes on without career numbers when they cannot be read", async () => {
    store.getCareerStats.mockRejectedValue(new Error("no database"));
    setup({}, showing({ kind: "title" }));
    await act(async () => {});
    expect(graphicKind()).toBe("title");
  });
});

describe("manager decisions", () => {
  const steal = { base: 0, successPct: 74 } as const;
  const candidates = [
    { id: "b1", name: "Gus Hale", position: "LF", contactMod: 1, powerMod: 2 },
  ] as Extract<DecisionType, { kind: "pinch_hitter" }>["candidates"];

  it.each<[DecisionType, string | RegExp, { type: string; payload?: unknown }]>([
    [{ kind: "steal", ...steal }, "Yes, steal!", { type: "steal_attempt", payload: steal }],
    [{ kind: "bunt" }, "Yes, bunt!", { type: "bunt_attempt", payload: { strategy: "balanced" } }],
    [{ kind: "count30" }, /^Green light/, { type: "set_one_pitch_modifier", payload: "swing" }],
    [{ kind: "count02" }, /^Normal swing/, { type: "set_one_pitch_modifier", payload: "normal" }],
    [{ kind: "ibb" }, "Yes, walk them", { type: "intentional_walk" }],
    [{ kind: "ibb_or_steal", ...steal }, "Skip", { type: "skip_decision" }],
    [
      { kind: "pinch_hitter", candidates, teamIdx: 0, lineupIdx: 3 },
      "Send up pinch hitter",
      {
        type: "make_substitution",
        payload: { teamIdx: 0, kind: "batter", lineupIdx: 3, benchPlayerId: "b1" },
      },
    ],
  ])("answers %j inside the broadcast", (pendingDecision, button, action) => {
    const { dispatch } = setup(
      { pendingDecision },
      { fullscreen: { active: true, onToggle: vi.fn() } },
    );
    press(button);
    expect(dispatch).toHaveBeenCalledWith(action);
  });

  const bench = { kind: "pinch_hitter", candidates, teamIdx: 0, lineupIdx: 3 } as const;
  const empty = { ...bench, candidates: [] };
  const prompts: DecisionType[] = [
    { kind: "steal", ...steal },
    { kind: "bunt" },
    { kind: "count30" },
    { kind: "count02" },
    { kind: "ibb" },
    bench,
    empty,
  ];
  it.each(prompts)("skips only the current question for %j", (pendingDecision) => {
    const { dispatch } = setup({ pendingDecision });
    press(/^Skip$/i);
    expect(dispatch.mock.calls).toEqual([[{ type: "skip_decision" }]]);
  });

  it.each(["balanced", "aggressive", "patient", "contact", "power"] as const)(
    "uses the %s strategy when the bench is empty",
    (style) => {
      const { dispatch } = setup({ pendingDecision: empty });
      press(new RegExp("^" + style, "i"));
      expect(dispatch.mock.calls).toEqual([
        [{ type: "set_pinch_hitter_strategy", payload: style }],
      ]);
    },
  );

  it("holds the countdown during a replay and resumes at the same second", () => {
    const pendingDecision: DecisionType = { kind: "bunt" };
    const { update, dispatch } = setup({ pendingDecision });
    const clock = () =>
      screen.getByRole("progressbar", { name: /Decision countdown/ }).getAttribute("aria-valuenow");
    act(() => vi.advanceTimersByTime(2000));
    const left = clock();
    expect(left).toBe("8");
    update(
      { pendingDecision },
      {
        replay: { position: 0.4, onSeek: vi.fn(), rate: 1, onRateChange: vi.fn(), onExit: vi.fn() },
      },
    );
    expect(screen.getByText("timer paused")).toBeVisible();
    act(() => vi.advanceTimersByTime(11000));
    expect(clock()).toBe(left);
    expect(dispatch).not.toHaveBeenCalled();
    update({ pendingDecision });
    expect(screen.getByText("auto-skip 8s")).toBeVisible();
    act(() => vi.advanceTimersByTime(8000));
    expect(dispatch).toHaveBeenCalledWith({ type: "skip_decision" });
  });

  it("times out only while the decision can be seen", () => {
    const pendingDecision: DecisionType = { kind: "bunt" };
    const { dispatch, update, props } = setup({ pendingDecision });
    update({ pendingDecision }, { playback: { ...props.playback, paused: true } });
    act(() => vi.advanceTimersByTime(30_000));
    update({ pendingDecision });
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(screen.getByText("timer paused")).toBeVisible();
    const timer = screen.getByRole("progressbar", { name: /Decision countdown/ });
    const left = timer.getAttribute("aria-valuenow");
    act(() => vi.advanceTimersByTime(30_000));
    expect(timer).toHaveAttribute("aria-valuenow", left);
    expect(dispatch).not.toHaveBeenCalled();
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    act(() => vi.advanceTimersByTime(11_000));
    expect(dispatch).toHaveBeenCalledWith({ type: "skip_decision" });
  });

  it("moves focus to a new decision and gives it back", () => {
    const pendingDecision: DecisionType = { kind: "bunt" };
    const { update } = setup({ pendingDecision: null });
    const replayButton = screen.getByRole("button", { name: "Replay the last play" });
    replayButton.focus();
    update({ pendingDecision });
    expect(screen.getByRole("group", { name: "Manager decision" })).toHaveFocus();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Manager decision: Sacrifice bunt opportunity",
    );
    update({ pendingDecision: null });
    expect(replayButton).toHaveFocus();
  });

  it("does not take focus from something else on the page", () => {
    const outside = document.body.appendChild(document.createElement("input"));
    const { update } = setup({ pendingDecision: null });
    outside.focus();
    update({ pendingDecision: { kind: "bunt" } });
    expect(outside).toHaveFocus();
    outside.remove();
  });

  it("substitutes a pitcher from the manager panel", () => {
    const { dispatch } = setup();
    press("Manager");
    press("Substitution");
    press("Change Pitcher");
    expect(dispatch).toHaveBeenCalledWith({
      type: "make_substitution",
      payload: { teamIdx: 0, strategy: "balanced", kind: "pitcher", pitcherIdx: 1 },
    });
  });

  it("lets the manager heading scroll away instead of covering controls", () => {
    setup();
    press("Manager");
    const header = screen.getByRole("heading", { name: "Manager" }).closest("header")!;
    const panel = screen.getByRole("region", { name: "Manager" });
    expect(getComputedStyle(panel).overflowY).toBe("auto");
    expect(getComputedStyle(header).position).not.toBe("sticky");
  });

  it("leaves room for an open manager panel beside a waiting decision", () => {
    setup({ pendingDecision: { kind: "bunt" } });
    const decision = screen.getByRole("group", { name: "Manager decision" });
    expect(getComputedStyle(decision).maxHeight).toBe("100%");
    press("Manager");
    expect(getComputedStyle(decision).maxHeight).toBe("50%");
    press("Close manager");
    expect(getComputedStyle(decision).maxHeight).toBe("100%");
  });

  it.each([
    ["returns to a waiting decision after a change", false],
    ["leaves the panel open for more changes while paused", true],
  ])("%s", (_, paused) => {
    const pendingDecision: DecisionType = { kind: "bunt" };
    const { props, update } = setup({ pendingDecision });
    update({ pendingDecision }, { playback: { ...props.playback, paused } });
    press("Manager");
    press("Substitution");
    press("Change Pitcher");
    const decision = screen.getByRole("group", { name: "Manager decision" });
    if (paused) expect(decision).not.toHaveFocus();
    else expect(decision).toHaveFocus();
  });

  it.each([false, true])(
    "keeps the manager panel open after a substitution on a covered transport only when paused: %s",
    (paused) => {
      const { props, update } = setup();
      update({}, { playback: { ...props.playback, paused } });
      press("Manager");
      press("Substitution");
      const transport = screen.getByTestId("broadcast-transport").parentElement!;
      transport.style.display = "none";
      press("Change Pitcher");
      expect(screen.queryByRole("region", { name: "Manager" }) !== null).toBe(paused);
    },
  );

  it("offers only AI tuning in spectator games", () => {
    const { controls: _none, tuning } = manager();
    setup(
      { pendingDecision: { kind: "bunt" } },
      { manager: { controls: null, tuning: { ...tuning, spectatorMode: true } } },
    );
    expect(screen.queryByTestId("manager-decision-panel")).toBeNull();
    expect(screen.queryByRole("button", { name: "Manager" })).toBeNull();
    press("Simulation");
    expect(screen.getByRole("heading", { name: "Simulation" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Substitution" })).toBeNull();
    expect(screen.getByTestId("manager-decision-tuning-container")).toBeVisible();
    expect(screen.getByTestId("manager-decision-tuning-toggle")).toBeInTheDocument();
    expect(screen.queryByTestId("manager-mode-toggle")).toBeNull();
  });
});

describe("controls", () => {
  it("runs the transport from buttons and keys", () => {
    const { props } = setup();
    press("Pause");
    fireEvent.keyDown(document.body, { key: "k" });
    expect(props.playback.onPausedChange).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(document.body, { key: "N" });
    expect(props.playback.onSkip).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document.body, { key: "r" });
    expect(props.playback.onReplay).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document.body, { key: "f" });
    expect(props.fullscreen.onToggle).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document.body, { key: "c" });
    expect(props.onSettingsChange).toHaveBeenCalledWith({ camera: "center_field" });
  });

  it("ignores keys with modifiers, in form fields and when turned off", () => {
    const { props, update } = setup();
    fireEvent.keyDown(document.body, { key: "k", ctrlKey: true });
    fireEvent.keyDown(screen.getByLabelText("Broadcast speed"), { key: "k" });
    press("Broadcast settings");
    fireEvent.keyDown(screen.getByLabelText("Announcers"), { key: "k" });
    press("Close broadcast settings");
    update({}, { settings: { ...DEFAULT_BROADCAST_SETTINGS, shortcuts: false } });
    fireEvent.keyDown(document.body, { key: "k" });
    expect(props.playback.onPausedChange).not.toHaveBeenCalled();
  });

  it("restores muted Radio masters explicitly without changing individual channels", () => {
    const announcements = vi.fn();
    const music = vi.fn();
    const { props, update } = setup(
      {},
      {
        picture: null,
        settings: { ...DEFAULT_BROADCAST_SETTINGS, watching: "radio" },
        radioMutes: { announcements, music },
      },
    );
    openPage(/^All volumes/);
    const panel = within(screen.getByTestId("broadcast-settings"));
    for (const label of [
      "Commentary",
      "Stadium announcer",
      "Stadium music",
      "Crowd",
      "Field sounds",
    ]) {
      const slider = panel.getByLabelText(`${label} volume`);
      expect(slider).toBeDisabled();
      expect(slider).toHaveValue("0");
    }
    expect(panel.getByLabelText("Manager alerts volume")).toBeEnabled();
    press("Unmute announcements and PA");
    expect(announcements).toHaveBeenCalledOnce();
    expect(music).not.toHaveBeenCalled();
    update({}, { radioMutes: { music } });
    expect(panel.getByLabelText("Commentary volume")).toHaveValue("100");
    expect(panel.getByLabelText("Stadium announcer volume")).toHaveValue("60");
    expect(panel.getByLabelText("Crowd volume")).toBeEnabled();
    press("Unmute music");
    expect(music).toHaveBeenCalledOnce();
    expect(props.onSettingsChange).not.toHaveBeenCalled();
  });

  it("places 3D resolution after graphics quality and describes it without repeated announcements", () => {
    const { props } = setup();
    const preset = { width: 800, height: 450 };
    props.picture!.size = () => ({
      ...preset,
      preset,
      ceiling: preset,
      reduced: false,
      limit: null,
    });
    openPage(/^Picture quality/);
    const panel = within(screen.getByTestId("broadcast-settings"));
    const quality = panel.getByRole("combobox", { name: "Graphics quality" });
    const resolution = panel.getByRole("combobox", { name: "3D resolution" });
    expect(
      quality.compareDocumentPosition(resolution) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(quality).toHaveAccessibleDescription(/Automatic picks what runs smoothly.*older phones/);
    expect(resolution).toHaveValue("100");
    expect(resolution).toHaveAccessibleDescription(/Lower runs smoother.*Text stays sharp/);
    const size = panel.getByTestId("broadcast-picture-size");
    expect(size).toHaveTextContent("800 × 450");
    expect(size.closest('[aria-live], [role="status"]')).toBeNull();
    fireEvent.change(resolution, { target: { value: "75" } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({ renderScale: 75 });
    fireEvent.change(quality, { target: { value: "ultra" } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({ quality: "ultra" });
  });

  it.each([
    ["a computer", false, "Mozilla/5.0 (Windows NT 10.0)", "Ultra", /fullest crowd\.$/],
    [
      "an Android phone",
      true,
      "Mozilla/5.0 (Linux; Android 16)",
      "Ultra (heavy)",
      /battery and memory/,
    ],
    ["an iPhone", true, "Mozilla/5.0 (iPhone)", undefined, /older phones\.$/],
  ])("offers Ultra as it suits %s", (_, matches, userAgent, name, hint) => {
    vi.stubGlobal("matchMedia", () => ({
      matches,
      addEventListener() {},
      removeEventListener() {},
    }));
    vi.stubGlobal("CSS", { supports: () => userAgent.includes("iPhone") });
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
    setup();
    openPage(/^Picture quality/);
    const quality = screen.getByRole<HTMLSelectElement>("combobox", { name: "Graphics quality" });
    expect([...quality.options].find(({ value }) => value === "ultra")?.text).toBe(name);
    expect(quality).toHaveAccessibleDescription(hint);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("refreshes the cause of a size limit at the same dimensions without moving focus", () => {
    const { props } = setup();
    const preset = { width: 1000, height: 500 };
    const actual = { width: 800, height: 400 };
    const size = vi.fn<NonNullable<typeof props.picture>["size"]>(() => ({
      ...actual,
      preset,
      ceiling: preset,
      reduced: true,
      limit: null,
    }));
    props.picture!.size = size;
    expect(size).not.toHaveBeenCalled();
    openPage(/^Picture quality/);
    const readout = screen.getByTestId("broadcast-picture-size");
    const control = screen.getByRole("combobox", { name: "3D resolution" });
    control.focus();
    expect(readout).toHaveTextContent("Automatic lowered resolution from 1000 × 500");
    size.mockReturnValue({ ...actual, preset, ceiling: preset, reduced: false, limit: "device" });
    act(() => vi.advanceTimersByTime(1000));
    expect(readout).toHaveTextContent("Drawing 800 × 400 pixels.");
    expect(readout).toHaveTextContent("device limits");
    expect(readout).toHaveTextContent("100% starts at 1000 × 500.");
    expect(readout).not.toHaveTextContent("Automatic");
    expect(control).toHaveFocus();
    size.mockReturnValue(null);
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByTestId("broadcast-picture-size")).toBeNull();
    expect(control).toHaveFocus();
    press("Close broadcast settings");
    size.mockClear();
    act(() => vi.advanceTimersByTime(2000));
    expect(size).not.toHaveBeenCalled();
    expect(props.playback.onPausedChange).not.toHaveBeenCalled();
  });

  it("changes sound, picture and commentary, and closes with Escape", () => {
    const { props } = setup();
    openPage(/^All volumes/);
    const panel = within(screen.getByTestId("broadcast-settings"));
    fireEvent.change(panel.getByLabelText("Crowd volume"), { target: { value: "35" } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ volumes: expect.objectContaining({ crowd: 0.35 }) }),
    );
    fireEvent.click(panel.getByRole("button", { name: "Mute commentary" }));
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({
      muted: { ...DEFAULT_BROADCAST_SETTINGS.muted, booth: true },
    });
    press("Back to all settings");
    fireEvent.change(panel.getByLabelText("Announcers"), { target: { value: "radio" } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ commentary: "radio" }),
    );
    press(/^Captions and voices/);
    expect(panel.getByLabelText("Captions")).toBeChecked();
    fireEvent.click(panel.getByLabelText("Captions"));
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({ captions: false });
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.getByRole("heading", { name: "Settings" })).toBeVisible();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByTestId("broadcast-settings")).toBeNull();
  });

  it("mutes everything at once and gives it back, with nobody switched off", () => {
    const { props, update } = setup();
    press("Broadcast settings");
    press("Mute all sound");
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({ soundOff: true });
    update({}, { settings: { ...DEFAULT_BROADCAST_SETTINGS, sound: 0.4, soundOff: true } });
    expect(screen.getByLabelText("Sound volume")).toHaveValue("0");
    expect(screen.getByLabelText("Announcers")).toHaveDisplayValue("BlipIt Broadcast");
    expect(screen.getByText("Walt and Jim call the game on TV and Radio.")).toBeVisible();
    press("Mute all sound");
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({ sound: 0.4, soundOff: false });
    fireEvent.change(screen.getByLabelText("Sound volume"), { target: { value: "25" } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({ sound: 0.25, soundOff: false });
  });

  it("says on each row what is chosen behind it", () => {
    const muted = { ...DEFAULT_BROADCAST_SETTINGS.muted, crowd: true };
    setup(
      {},
      {
        settings: {
          ...DEFAULT_BROADCAST_SETTINGS,
          captions: false,
          muted,
          quality: "low",
          renderScale: 75,
          motion: "reduce",
        },
      },
    );
    press("Broadcast settings");
    const rows = screen.getAllByRole("listitem").map((row) => row.textContent);
    expect(rows).toEqual([
      "All volumesCrowd, announcers, music. 1 off",
      "Captions and voicesOff",
      "Picture qualityLow, 75%",
      expect.stringMatching(/^Motion.*Reduce$/),
    ]);
  });

  it("moves focus to the way back, then to the row it came from, and starts at the first page", () => {
    setup();
    openPage(/^All volumes/);
    expect(screen.getByRole("region", { name: "All volumes" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Back to all settings" })).toHaveFocus();
    press("Back to all settings");
    expect(screen.getByRole("button", { name: /^All volumes/ })).toHaveFocus();
    press(/^All volumes/);
    press("Close broadcast settings");
    expect(screen.getByRole("button", { name: "Broadcast settings" })).toBeVisible();
    press("Broadcast settings");
    expect(screen.getByRole("heading", { name: "Settings" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Close broadcast settings" })).toHaveFocus();
  });

  it("leaves the cameras and the picture's page when the picture goes for Radio", () => {
    const radio = { settings: { ...DEFAULT_BROADCAST_SETTINGS, watching: "radio" as const }, picture: null }; // prettier-ignore
    const { update } = setup();
    press("Camera");
    expect(screen.getByRole("region", { name: "Camera" })).toBeVisible();
    update({}, radio);
    expect(screen.queryByRole("region", { name: "Camera" })).not.toBeInTheDocument();
  });

  it("turns the announcers off without losing the choice of radio", () => {
    const settings = { ...DEFAULT_BROADCAST_SETTINGS, commentary: "radio" as const };
    const { props } = setup({}, { settings });
    press("Broadcast settings");
    fireEvent.change(screen.getByLabelText("Announcers"), { target: { value: "off" } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({
      muted: { ...settings.muted, booth: true },
    });
  });

  it("mentions keyboard shortcuts only once there is a keyboard, and says what they do", () => {
    const touchOnly = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    const media = vi
      .spyOn(window, "matchMedia")
      .mockReturnValue(touchOnly as unknown as MediaQueryList);
    setup();
    openPage(/^Motion/);
    expect(screen.queryByLabelText("Keyboard shortcuts")).toBeNull();
    fireEvent.keyDown(document.body, { key: "x" });
    expect(screen.getByLabelText("Keyboard shortcuts")).toBeChecked();
    expect(screen.getByText("Change camera")).toBeInTheDocument();
    media.mockRestore();
  });

  it("moves focus into an opened panel and back to its button", () => {
    setup();
    const opener = screen.getByRole("button", { name: "Broadcast settings" });
    opener.focus();
    fireEvent.click(opener);
    const close = screen.getByRole("button", { name: "Close broadcast settings" });
    expect(close).toHaveFocus();
    fireEvent.click(close);
    expect(opener).toHaveFocus();
  });

  it("captions the booth by default and respects switching captions off", () => {
    const caption = {
      speaker: "color" as const,
      text: "He sat on that one.",
      energy: "calm" as const,
      priority: 1,
    };
    const { update } = setup({}, { caption });
    expect(screen.getByTestId("broadcast-caption")).toHaveTextContent("JimHe sat on that one.");
    update({}, { caption, settings: { ...DEFAULT_BROADCAST_SETTINGS, captions: false } });
    expect(screen.queryByTestId("broadcast-caption")).toBeNull();
  });
});

describe("extras", () => {
  it("hosts the page view picker inside More only while full screen", () => {
    const viewDock = React.createRef<HTMLDivElement>();
    const { update } = setup({}, { viewDock });
    press("More");
    expect(viewDock.current).toBeNull();
    update({}, { fullscreen: { active: true, onToggle: vi.fn() } });
    expect(viewDock.current).toBeInTheDocument();
    press("Close more");
    expect(viewDock.current).toBeNull();
  });

  const action = (onPress: (() => void) | null): MoreItem => ({
    id: "photo",
    icon: "expand",
    label: "Take a photo",
    note: "Pauses the game",
    onPress,
  });

  it("closes the list, then does what was asked", () => {
    const onPress = vi.fn();
    setup({}, { more: [action(onPress)] });
    press("More");
    press(/Take a photo/);
    expect(onPress).toHaveBeenCalledOnce();
    expect(screen.queryByTestId("broadcast-more")).toBeNull();
  });

  it("keeps one that can't be used now in the list", () => {
    setup({}, { more: [action(null)] });
    press("More");
    expect(screen.getByRole("button", { name: /Take a photo/ })).toBeDisabled();
  });

  const watchFrom = (name: string) => {
    press("Camera");
    press(name);
  };

  it("changes the camera and stays open", () => {
    const { props } = setup();
    press("Camera");
    const cameras = within(screen.getByRole("group", { name: "Camera" }));
    expect(cameras.getByRole("button", { pressed: true })).toHaveTextContent("Follow the action");
    press("Overhead");
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({ camera: "overview" });
    expect(screen.getByRole("region", { name: "Camera" })).toBeVisible();
  });

  it("goes back from a seat to the TV cameras, with no way to Radio", () => {
    const onSettingsChange = vi.fn();
    setup({}, { onSettingsChange, settings: { ...DEFAULT_BROADCAST_SETTINGS, watching: "seat" } });
    press("Camera");
    expect(screen.queryByRole("group", { name: "Camera" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Radio" })).toBeNull();
    press("TV cameras");
    expect(onSettingsChange).toHaveBeenCalledWith(expect.objectContaining({ watching: "tv" }));
    expect(screen.getByTestId("broadcast-cameras")).toBeInTheDocument();
  });

  it.each([
    ["tv", "TV cameras", null],
    ["seat", "A seat", "seat-picker"],
    ["eyes", "A player", "eyes-picker"],
  ] as const)("keeps the same three ways on top for %s", (watching, name, picker) => {
    setup({}, { settings: { ...DEFAULT_BROADCAST_SETTINGS, watching } });
    press("Camera");
    const ways = within(screen.getByRole("group", { name: "Watch from" }));
    expect(ways.getAllByRole("button").map((way) => way.textContent)).toEqual([
      "TV cameras",
      "A seat",
      "A player",
    ]);
    expect(ways.getByRole("button", { pressed: true })).toHaveTextContent(name);
    for (const one of ["seat-picker", "eyes-picker"])
      expect(screen.queryAllByTestId(one)).toHaveLength(one === picker ? 1 : 0);
  });

  it("has no camera button on the radio or without a picture", () => {
    const { update } = setup(
      {},
      { settings: { ...DEFAULT_BROADCAST_SETTINGS, watching: "radio" } },
    );
    expect(screen.queryByRole("button", { name: "Camera" })).toBeNull();
    update({}, { settings: DEFAULT_BROADCAST_SETTINGS, pictureProblem: "This device can't." });
    expect(screen.queryByRole("button", { name: "Camera" })).toBeNull();
  });

  it.each([
    ["A seat", "seat", "seat-picker"],
    ["A player", "eyes", "eyes-picker"],
  ] as const)(
    "stays in the camera menu, with the focus, on the way to %s",
    (name, watching, picker) => {
      const { props, update } = setup();
      press("Camera");
      const way = screen.getByRole("button", { name });
      way.focus();
      fireEvent.click(way);
      const chosen = vi.mocked(props.onSettingsChange).mock.lastCall![0];
      expect(chosen).toMatchObject({ watching });
      update({}, { settings: { ...DEFAULT_BROADCAST_SETTINGS, ...chosen } });
      expect(
        within(screen.getByRole("region", { name: "Camera" })).getByTestId(picker),
      ).toBeVisible();
      expect(screen.getByRole("button", { name, pressed: true })).toHaveFocus();
    },
  );

  it("leaves a waiting decision answerable while the list is open", () => {
    const pendingDecision: DecisionType = { kind: "bunt" };
    setup({ pendingDecision }, { more: [action(vi.fn())] });
    press("More");
    expect(screen.getByTestId("manager-decision-panel")).toBeInTheDocument();
    expect(screen.getByTestId("broadcast-more")).toBeInTheDocument();
  });
});

describe("through somebody's eyes", () => {
  const settings: BroadcastOverlayProps["settings"] = {
    ...DEFAULT_BROADCAST_SETTINGS,
    watching: "eyes",
    eyes: { kind: "role", role: "C" },
  };
  const eyes = () => ({
    onCover: vi.fn(),
    choice: { kind: "role", role: "C" } as const,
    onAttempt: vi.fn<(tried: () => void) => () => void>(() => () => {}),
  });

  it("leads whoever tries to look around to a seat, with the seat map open", () => {
    const view = eyes();
    const { props, update } = setup({}, { settings, eyes: view });
    act(() => view.onAttempt.mock.lastCall![0]());
    expect(screen.getByTestId("eyes-locked")).toHaveTextContent("take a seat");
    press("Take a seat");
    expect(props.onSettingsChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ watching: "seat" }),
    );
    update({}, { settings: { ...settings, watching: "seat" }, eyes: null });
    expect(screen.getByTestId("seat-picker")).toBeInTheDocument();
  });

  it("tells each view when the camera menu covers it, and when no longer", () => {
    const people = eyes();
    const seat = {
      onCover: vi.fn(),
      onLook: vi.fn(),
      attention: () => "play" as const,
      subscribe: () => () => {},
    };
    const { update } = setup({}, { settings, eyes: people });
    press("Change person");
    update({}, { settings: { ...settings, watching: "seat" }, eyes: null, seat });
    expect(people.onCover).toHaveBeenLastCalledWith(false);
    const stage = screen.getByTestId("broadcast-overlay");
    const sheet = screen.getByRole("region", { name: "Camera" });
    Object.defineProperty(stage, "clientWidth", { value: 390 });
    stage.getBoundingClientRect = () => new DOMRect(0, 80, 390, 400);
    sheet.getBoundingClientRect = () => new DOMRect(0, 380, 390, 384);
    fireEvent.resize(window);
    expect(seat.onCover).toHaveBeenLastCalledWith(0.25);
    update({}, { settings: { ...settings, watching: "tv" }, eyes: null, seat: null });
    fireEvent.resize(window);
    expect(seat.onCover).toHaveBeenLastCalledWith(0);
  });

  it("gives the focus to the camera button when the button that opened the menu is gone", () => {
    setup({}, { settings, eyes: eyes() });
    const opener = screen.getByRole("button", { name: "Change person" });
    opener.focus();
    fireEvent.click(opener);
    press("Close camera");
    expect(screen.getByRole("button", { name: "Camera" })).toHaveFocus();
  });

  it("opens the list of people, clear of the picture, and goes to the next with C", () => {
    const view = eyes();
    const { props } = setup({}, { settings, eyes: view });
    press("Change person");
    expect(screen.getByTestId("eyes-picker")).toBeInTheDocument();
    expect(view.onCover).toHaveBeenLastCalledWith(true);
    press("Pitcher");
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({
      eyes: { kind: "role", role: "P" },
    });
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(view.onCover).toHaveBeenLastCalledWith(false);
    fireEvent.keyDown(document.body, { key: "c" });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({
      eyes: { kind: "role", role: "ump_plate" },
    });
  });

  it("answers manager decisions, with nothing in their way", () => {
    const { dispatch } = setup({ pendingDecision: { kind: "bunt" } }, { settings, eyes: eyes() });
    expect(screen.queryByTestId("broadcast-eyes")).toBeNull();
    const decision = screen.getByTestId("manager-decision-panel");
    fireEvent.click(within(decision).getAllByRole("button").at(-1)!);
    expect(dispatch).toHaveBeenCalled();
  });

  it("steps aside for a replay", () => {
    const { update } = setup({}, { settings, eyes: eyes() });
    expect(screen.getByTestId("broadcast-eyes")).toBeInTheDocument();
    const replay = {
      position: 0,
      onSeek: vi.fn(),
      rate: 1,
      onRateChange: vi.fn(),
      onExit: vi.fn(),
    };
    update({}, { settings, eyes: eyes(), replay });
    expect(screen.queryByTestId("broadcast-eyes")).toBeNull();
  });
});

const over = story(
  { inning: 5, atBat: 1, score: [0, 0], result: "single", on: THIRD },
  { inning: 9, atBat: 0, score: [0, 1], result: "strikeout", already: 2 },
);
const [scored, last] = over;
const final = last.after;
/** All that the overlay reads of it. */
const scoredScript = { event: scored } satisfies Pick<PlayScript, "event"> as PlayScript;

describe("final card", () => {
  it("keeps the final score and card when leaving Instant after the last play", () => {
    const revealed = last;
    const settings = { ...DEFAULT_BROADCAST_SETTINGS, pacing: "instant" as const };
    const { update, props } = setup(final, { revealed, settings });
    const card = screen.getByTestId("broadcast-final");
    const score = screen.getByTestId("bug-final");

    for (const pacing of ["realistic", "brisk", "fast", "instant"] as const) {
      update(final, {
        revealed,
        settings: { ...settings, pacing },
        playback: { ...props.playback, paused: true },
      });
      expect(graphicKind()).toBeNull();
      expect(screen.getByTestId("broadcast-final")).toBe(card);
      expect(screen.getByTestId("bug-final")).toBe(score);
      const runs = [0, 1].map((i) => Number(screen.getByTestId(`bug-score-${i}`).textContent));
      expect(runs).toEqual(final.score);
    }
  });

  it("retires an unfinished last graphic on Instant without undoing Hide", () => {
    const revealed = last;
    const { update } = setup(final, { revealed });
    expect(graphicKind()).not.toBeNull();
    update(final, { revealed, settings: { ...DEFAULT_BROADCAST_SETTINGS, pacing: "instant" } });
    expect(screen.getByTestId("broadcast-final")).toBeVisible();
    press("Hide");
    update(final, { revealed, settings: { ...DEFAULT_BROADCAST_SETTINGS, pacing: "realistic" } });
    expect(screen.queryByTestId("broadcast-final")).toBeNull();
    expect(screen.getByTestId("bug-final")).toBeVisible();
    expect(graphicKind()).toBeNull();
  });

  it("doesn't bring back a last pitch that Fast left out", () => {
    const revealed = { ...handPitch({ outcome: "ball" }), after: final };
    const at = (pacing: "fast" | "realistic") => ({
      revealed,
      settings: { ...DEFAULT_BROADCAST_SETTINGS, pacing },
    });
    const { update } = setup(final, at("fast"));
    expect(screen.getByTestId("broadcast-final")).toBeVisible();
    update(final, at("realistic"));
    expect(graphicKind()).toBeNull();
    expect(screen.getByTestId("broadcast-final")).toBeVisible();
  });

  it("waits for the last play's graphic, then can be hidden", () => {
    const onNewGame = vi.fn();
    setup(final, { revealed: last, onNewGame });
    expect(screen.queryByTestId("broadcast-final")).toBeNull();
    act(() => vi.advanceTimersByTime(9100));
    act(() => vi.advanceTimersByTime(9100));
    expect(screen.getByTestId("broadcast-final")).toHaveTextContent(/win, \d+-\d+/);
    press("New game");
    expect(onNewGame).toHaveBeenCalled();
    press("Hide");
    expect(screen.queryByTestId("broadcast-final")).toBeNull();
  });
});

describe("highlights", () => {
  const clip = (patch: Partial<ClipView> = {}): ClipView => ({
    kind: "highlights",
    script: scoredScript,
    index: 1,
    count: 6,
    cover: "open",
    revealed: false,
    playOfTheGame: false,
    ...patch,
  });
  const controls = (patch: Partial<ClipView> = {}) => ({
    clip: clip(patch),
    partial: false,
    onNext: vi.fn(),
    onPrevious: vi.fn(),
    onExit: vi.fn(),
  });
  const shownScore = () =>
    [0, 1].map((i) => Number(screen.getByTestId(`bug-score-${i}`).textContent));

  it("are offered on the final card, unless nothing was seen", () => {
    const onWatchHighlights = vi.fn();
    const { update } = setup(final, { onWatchHighlights });
    press("Watch highlights");
    expect(onWatchHighlights).toHaveBeenCalledOnce();
    update(final, { onWatchHighlights: null });
    expect(screen.getByTestId("broadcast-final")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Watch highlights" })).toBeNull();
  });

  it("show the score and inning as they stood, then as the play left them", () => {
    const { update } = setup(final, { highlights: controls() });
    expect(shownScore()).toEqual(scored.before.score);
    const caption = screen.getByTestId("highlight-caption");
    expect(caption).toHaveTextContent(`of the ${scored.inning}`);
    // The pitch has not been thrown yet.
    expect(caption).toHaveTextContent(/batting$/);
    expect(caption.querySelector("strong")).toBeNull();
    expect(screen.getByTestId("highlights-tag")).toBeInTheDocument();
    expect(screen.queryByTestId("broadcast-final")).toBeNull();
    update(final, { highlights: controls({ revealed: true }) });
    expect(shownScore()).toEqual(scored.after.score);
    expect(caption.querySelector("strong")).not.toBeNull();
    update(final, { highlights: null });
    expect(shownScore()).toEqual(final.score);
    expect(screen.getByTestId("broadcast-final")).toBeInTheDocument();
  });

  it("say when plays from before a reload are missing", () => {
    setup(final, { highlights: { ...controls(), partial: true } });
    expect(screen.getByTestId("highlights-tag")).toHaveTextContent("since you came back");
  });

  it("hand the keyboard back to the final card", () => {
    const onWatchHighlights = vi.fn();
    const { update } = setup(final, { highlights: controls(), onWatchHighlights });
    update(final, { highlights: null, onWatchHighlights });
    expect(screen.getByRole("button", { name: "Watch highlights" })).toHaveFocus();
  });

  it("ignore keys pressed in a dialog in front of them", () => {
    const highlights = controls();
    setup(final, { highlights });
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    document.body.append(dialog);
    fireEvent.keyDown(dialog, { key: "Escape" });
    dialog.remove();
    expect(highlights.onExit).not.toHaveBeenCalled();
  });

  it("can be stepped through and left by button or key", () => {
    const highlights = controls();
    setup(final, { highlights });
    expect(screen.getByRole("button", { name: "Next highlight" })).toHaveFocus();
    press("Next highlight");
    press("Previous highlight");
    press("Done");
    fireEvent.keyDown(document.body, { key: "n" });
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(highlights.onNext).toHaveBeenCalledTimes(2);
    expect(highlights.onPrevious).toHaveBeenCalledOnce();
    expect(highlights.onExit).toHaveBeenCalledTimes(2);
  });
});

describe("returning to live TV", () => {
  const startReplay = () => {
    const replay = {
      position: 0.4,
      onSeek: vi.fn(),
      rate: 1,
      onRateChange: vi.fn(),
      onExit: vi.fn(),
    };
    const { update, props } = setup({}, { replay });
    const live = screen.getByRole("button", { name: "Live" });
    live.focus();
    return { live, replay, update, props };
  };

  it("hands keyboard focus back to Replay when the viewer chooses Live", () => {
    const { live, replay, update } = startReplay();
    fireEvent.click(live);
    expect(replay.onExit).toHaveBeenCalledOnce();
    update({}, { replay: null });
    expect(screen.getByRole("button", { name: "Replay the last play" })).toHaveFocus();
  });

  it("leaves focus alone when the replay ends on its own", () => {
    const { update } = startReplay();
    update({}, { replay: null });
    expect(document.body).toHaveFocus();
  });

  it("uses More if Replay is no longer available", () => {
    const { live, update, props } = startReplay();
    fireEvent.click(live);
    update({}, { replay: null, playback: { ...props.playback, onReplay: null } });
    expect(screen.getByRole("button", { name: "More" })).toHaveFocus();
  });

  it("cancels a pending return if focus moves to the scrubber", () => {
    const { live, update } = startReplay();
    fireEvent.click(live);
    screen.getByLabelText("Replay position").focus();
    update({}, { replay: null });
    expect(document.body).toHaveFocus();
  });

  it("respects focus moved elsewhere before the transport returns", () => {
    const { live, update } = startReplay();
    fireEvent.click(live);
    const outside = document.createElement("button");
    document.body.append(outside);
    outside.focus();
    update({}, { replay: null });
    expect(outside).toHaveFocus();
    outside.remove();
  });
});

describe("the play of the game", () => {
  const showing = (revealed: boolean): Partial<BroadcastOverlayProps> => ({
    autoReplay: true,
    playOfTheGame: {
      kind: "auto",
      script: scoredScript,
      index: 0,
      count: 1,
      cover: "open",
      revealed,
      playOfTheGame: true,
    },
  });
  const shownScore = () =>
    [0, 1].map((i) => Number(screen.getByTestId(`bug-score-${i}`).textContent));

  it("carries its sponsor's name, and the score as it stood", () => {
    const { update } = setup(final, showing(false));
    expect(screen.getByTestId("play-of-the-game")).toHaveTextContent(
      /^Play of the gamebrought to you byWhistlestop Hot Dogs (Top|Bottom) of the .* batting$/,
    );
    expect(shownScore()).toEqual(scored.before.score);
    expect(screen.queryByTestId("broadcast-final")).toBeNull();
    update(final, showing(true));
    expect(shownScore()).toEqual(scored.after.score);
    // Once everybody has seen it, who did what takes the sponsor's place.
    const { inning, title, detail } = describeHighlight(scored, true);
    expect(screen.getByTestId("play-of-the-game")).toHaveTextContent(
      `Play of the game${inning}${title}: ${detail}`,
    );
    update(final, { autoReplay: false, playOfTheGame: null });
    expect(screen.queryByTestId("play-of-the-game")).toBeNull();
    expect(shownScore()).toEqual(final.score);
    expect(screen.getByTestId("broadcast-final")).toBeInTheDocument();
  });

  it("does not let the final card flash up before it", () => {
    const { update } = setup(final, { expectsPlayOfTheGame: true });
    expect(screen.queryByTestId("broadcast-final")).toBeNull();
    update(final, { expectsPlayOfTheGame: false, replayComing: true });
    expect(screen.queryByTestId("broadcast-final")).toBeNull();
    update(final, { ...showing(false), expectsPlayOfTheGame: false });
    expect(screen.queryByTestId("broadcast-final")).toBeNull();
    update(final, { expectsPlayOfTheGame: false });
    expect(screen.getByTestId("broadcast-final")).toBeInTheDocument();
  });
});

describe("a replay the broadcast shows by itself", () => {
  it("is labelled, and leaves the controls where they are", () => {
    const { update } = setup();
    expect(screen.queryByTestId("replay-tag")).toBeNull();
    update({}, { autoReplay: true });
    expect(screen.getByTestId("replay-tag").textContent).toBe("Replay");
    expect(screen.queryByTestId("replay-bar")).toBeNull();
    expect(screen.getByTestId("broadcast-transport")).toBeTruthy();
  });

  it("can be turned off in the settings", () => {
    const { props } = setup();
    press("Camera");
    fireEvent.click(screen.getByLabelText("Show replays automatically"));
    expect(props.onSettingsChange).toHaveBeenCalledWith({ replays: false });
  });

  it("keeps the final card away until it is over", () => {
    const { update } = setup({ gameOver: true }, { autoReplay: true });
    update({ gameOver: true }, { autoReplay: true });
    expect(screen.queryByTestId("broadcast-final")).toBeNull();
  });
});

describe("the station's logo", () => {
  const logo = () => screen.queryByTestId("station-logo");
  const watching = (where: "tv" | "seat" | "radio" | "eyes") => ({
    settings: { ...DEFAULT_BROADCAST_SETTINGS, watching: where },
  });

  it("is on television only", () => {
    const { update } = setup({}, watching("tv"));
    expect(logo()).toBeInTheDocument();
    update({}, watching("seat"));
    expect(logo()).toBeNull();
    update({}, watching("radio"));
    expect(logo()).toBeNull();
    update({}, watching("eyes"));
    expect(logo()).toBeNull();
    update({}, { ...watching("tv"), picture: null });
    expect(logo()).toBeNull();
  });

  it("makes way for the buttons of free view while they show", () => {
    setup({}, { settings: { ...DEFAULT_BROADCAST_SETTINGS, camera: "free" } });
    expect(logo()).toBeNull();
    act(() => vi.advanceTimersByTime(8100));
    expect(logo()).toBeInTheDocument();
  });

  it("stays on a replay somebody asked for, whose controls leave the corner free", () => {
    const replay = {
      position: 0,
      rate: 0.5,
      onSeek: vi.fn(),
      onRateChange: vi.fn(),
      onExit: vi.fn(),
    };
    const { update } = setup();
    const makingWay = logo()!.className;
    update({}, { replay });
    expect(logo()!.className).not.toBe(makingWay);
  });

  it("leaves the corner to an open panel and to a manager decision", () => {
    const { update } = setup();
    press(/settings/i);
    expect(logo()).toBeNull();
    press(/close broadcast settings/i);
    expect(logo()).toBeInTheDocument();
    update({ pendingDecision: { kind: "bunt" } as DecisionType });
    expect(logo()).toBeNull();
  });
});

describe("the card for a show the announcers promote", () => {
  const caption: BoothLine = {
    speaker: "color",
    text: TV_SHOWS[0].lines[1],
    energy: "engaged",
    priority: 8,
  };
  const card = () => screen.queryByTestId("promo-card");

  it("is on television only", () => {
    const { props, update } = setup({}, { caption });
    expect(card()).toHaveTextContent("Infield Fly");
    for (const watching of ["seat", "eyes"] as const) {
      update({}, { settings: { ...props.settings, watching } });
      expect(card()).toBeNull();
    }
    update({}, { settings: { ...props.settings, watching: "radio" }, picture: null });
    expect(card()).toBeNull();
    // Television that has only its sound so far.
    update({}, { picture: null });
    expect(card()).toBeNull();
  });

  it("makes way for an open panel, a decision, a replay and the final card", () => {
    const { update } = setup({}, { caption });
    press("Broadcast settings");
    expect(card()).toBeNull();
    press("Close broadcast settings");
    expect(card()).toBeInTheDocument();
    update({}, { autoReplay: true });
    expect(card()).toBeNull();
    const byHand = { position: 0, rate: 0.5, onSeek: vi.fn(), onRateChange: vi.fn() };
    update({}, { replay: { ...byHand, onExit: vi.fn() } });
    expect(card()).toBeNull();
    update({ pendingDecision: { kind: "bunt" } });
    expect(card()).toBeNull();
    update({ gameOver: true });
    expect(card()).toBeNull();
    update({});
    expect(card()).toBeInTheDocument();
  });

  it("stands still while the game is paused", () => {
    const { props, update } = setup({}, { caption });
    const moves = () => getComputedStyle(card()!).animation;
    expect(moves()).toMatch(/running/);
    update({}, { playback: { ...props.playback, paused: true } });
    expect(moves()).toMatch(/paused/);
  });

  it("moves down into the place of the controls while they are away, unless captions are there", () => {
    const { props, update } = setup(
      {},
      { caption, settings: { ...DEFAULT_BROADCAST_SETTINGS, captions: false } },
    );
    const row = () => getComputedStyle(card()!.parentElement!).gridRow;
    expect(row()).not.toMatch(/transport/);
    act(() => vi.advanceTimersByTime(60_000));
    expect(row()).toMatch(/lower.*transport/);
    update({}, { settings: { ...props.settings, captions: true } });
    expect(row()).not.toMatch(/transport/);
  });
});
