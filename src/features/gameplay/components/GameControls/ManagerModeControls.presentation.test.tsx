import * as React from "react";

import * as managerDecisions from "@feat/gameplay/analytics/managerDecisions";
import * as timePlayed from "@feat/gameplay/analytics/timePlayed";
import { throwPitch } from "@feat/gameplay/context/engine";
import {
  GameProviderWrapper,
  useAuthoritativeGameContext,
  useGameContext,
  usePlayEvents,
} from "@feat/gameplay/context/index";
import type { PresentationSource } from "@feat/gameplay/context/presentation";
import { PresentationProvider, usePresentationGate } from "@feat/gameplay/context/presentation";
import { gameEngine } from "@feat/gameplay/engineAdapter";
import { theme } from "@shared/theme";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeEngineTeams, startEngineGame, WATCHING } from "@test/helpers/engine";

import ManagerModeControls from "./ManagerModeControls";
import { useGameControls } from "./useGameControls";

vi.mock("@shared/hooks/useTeamWithRoster", () => ({ useTeamWithRoster: () => null }));

/** Stands in for the 3D view: a play stays on screen until the test finishes it. */
const makeStage = () => {
  let shown: ReturnType<PresentationSource["snapshot"]> = { revealedSeq: 0, settled: true };
  const listeners = new Set<() => void>();
  const source: PresentationSource = {
    subscribe: (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    snapshot: () => shown,
  };
  return {
    source,
    introduce: (seq: number) => {
      shown = { revealedSeq: seq, settled: false, pregame: {} };
      listeners.forEach((notify) => notify());
    },
    finish: (seq: number) => {
      shown = { revealedSeq: seq, settled: true };
      listeners.forEach((notify) => notify());
    },
  };
};

const SEED = 1;

/** How many pitches the first batter sees. */
const firstAtBat = (): number => {
  const game = startEngineGame(SEED);
  let pitches = 1;
  while (game.pitch().batterIndex[0] === 0) pitches++;
  return pitches;
};

type Seen = {
  live: ReturnType<typeof useAuthoritativeGameContext>;
  lastSeq: number;
  gate: ReturnType<typeof usePresentationGate>;
};

const setup = (inBroadcast: boolean) => {
  const stage = makeStage();
  const seen = {} as Seen;
  const Harness: React.FunctionComponent = () => {
    seen.live = useAuthoritativeGameContext();
    seen.lastSeq = usePlayEvents().at(-1)?.seq ?? 0;
    seen.gate = usePresentationGate();
    const { gameOver } = useGameContext();
    useGameControls({ gameStarted: true });
    return (
      <ManagerModeControls
        managerMode
        strategy="balanced"
        managedTeam={0}
        teams={["Harbor Kites", "Mesa Foxes"]}
        notifPermission="granted"
        gameStarted
        gameOver={gameOver}
        onManagerModeChange={vi.fn()}
        onStrategyChange={vi.fn()}
        onManagedTeamChange={vi.fn()}
        onRequestNotifPermission={vi.fn()}
      />
    );
  };
  render(
    <ThemeProvider theme={theme}>
      <GameProviderWrapper gameEngine={gameEngine}>
        <PresentationProvider active={inBroadcast} instant={false}>
          <Harness />
        </PresentationProvider>
      </GameProviderWrapper>
    </ThemeProvider>,
  );
  const payload = { ...makeEngineTeams(), engineSeed: SEED };
  act(() => seen.live.dispatch({ type: "setTeams", payload }));
  if (inBroadcast) act(() => seen.gate!.attach(stage.source));
  return { stage, seen, batter: payload.lineupOrder[0][0] };
};

const openPanel = () => fireEvent.click(screen.getByRole("button", { name: "Substitution" }));
const subIn = () => screen.getByRole("button", { name: "Sub In" });

beforeEach(() => {
  localStorage.setItem("announcementVolume", "0");
  localStorage.setItem("alertVolume", "0");
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe("substitutions in 3D Broadcast", () => {
  it("never swaps out a batter whose at-bat is already decided", () => {
    const { stage, seen, batter } = setup(true);
    const pitches = firstAtBat();
    for (let thrown = 0; thrown < pitches; thrown++) {
      act(() => stage.finish(seen.lastSeq));
      // The last of them ends the at-bat, and its picture starts.
      act(() => seen.live.dispatch(throwPitch(WATCHING)));
    }
    expect(seen.live.batterIndex[0]).toBe(1);

    openPanel();
    expect(subIn()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Change Pitcher" })).toBeDisabled();
    expect(screen.getByTestId("substitution-wait")).toHaveTextContent("as soon as this play ends");
    fireEvent.click(subIn());
    expect(seen.live.lineupOrder[0][0]).toBe(batter);
    expect(seen.live.rosterBench[0]).toContain("A-bench1");

    act(() => stage.finish(seen.lastSeq));
    expect(screen.queryByTestId("substitution-wait")).toBeNull();
    expect(subIn()).toBeEnabled();
  });

  it("can be made at once while the teams are introduced", () => {
    const reportCommand = vi.spyOn(timePlayed, "reportCommand");
    const { stage, seen, batter } = setup(true);
    act(() => stage.introduce(seen.lastSeq));
    expect(seen.gate).toMatchObject({ ready: false, open: true });
    openPanel();
    expect(screen.queryByTestId("substitution-wait")).toBeNull();
    expect(reportCommand).not.toHaveBeenCalled();
    fireEvent.click(subIn());
    expect(seen.live.lineupOrder[0][0]).not.toBe(batter);
    expect(reportCommand).toHaveBeenCalledOnce();
  });

  it.each([
    [0, 1],
    [3, 0],
  ])("answers a question about the batter at spot %i, counted %i times", (lineupIdx, times) => {
    const decisionEnded = vi.spyOn(managerDecisions, "decisionEnded");
    const { seen } = setup(false);
    const candidates = [{ id: "bench-a", name: "A", contactMod: 0, powerMod: 0 }];
    const pendingDecision = {
      kind: "pinch_hitter",
      candidates,
      teamIdx: 0,
      lineupIdx,
      pitchIdx: 0,
    };
    const { dispatch, dispatchLog: _log, log: _lines, ...state } = seen.live;
    const payload = { ...state, pendingDecision } as never;
    act(() => dispatch({ type: "restore_game", payload }));
    openPanel();
    fireEvent.click(subIn());
    expect(decisionEnded.mock.calls).toEqual(Array(times).fill(["answered"]));
    decisionEnded.mockRestore();
  });

  it("holds the next pitch while the panel is open and lets it go afterwards", () => {
    const { stage, seen } = setup(true);
    act(() => stage.finish(seen.lastSeq));
    openPanel();
    const before = seen.lastSeq;
    act(() => vi.advanceTimersByTime(60_000));
    expect(seen.lastSeq).toBe(before);

    // The batter on deck now is the one who gets replaced, before any other pitch.
    fireEvent.change(screen.getByLabelText("Player to replace"), { target: { value: "0" } });
    fireEvent.click(subIn());
    expect(seen.live.lineupOrder[0][0]).toBe("A-bench1");
    expect(screen.queryByTestId("substitution-panel")).toBeNull();
    act(() => stage.finish(seen.lastSeq));
    const after = seen.lastSeq;
    act(() => vi.advanceTimersByTime(10_000));
    expect(seen.lastSeq).toBeGreaterThan(after);
  });
});

describe("substitutions in Classic", () => {
  it("neither waits nor holds the game", () => {
    const { seen } = setup(false);
    openPanel();
    expect(subIn()).toBeEnabled();
    const before = seen.lastSeq;
    act(() => vi.advanceTimersByTime(10_000));
    expect(seen.lastSeq).toBeGreaterThan(before);
  });
});
