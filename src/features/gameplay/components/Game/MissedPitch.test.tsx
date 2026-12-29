import * as React from "react";

import { EngineGameContext, showNewGame, throwPitch } from "@feat/gameplay/context/engine";
import type { State } from "@feat/gameplay/context/index";
import {
  GameProviderWrapper,
  useAuthoritativeGameContext,
  useGameContext,
  usePlayEvents,
} from "@feat/gameplay/context/index";
import { PresentationProvider, usePresentationGate } from "@feat/gameplay/context/presentation";
import { gameEngine } from "@feat/gameplay/engineAdapter";
import type { Session } from "@feat/gameplay/engineAdapter/sessionType";
import { theme } from "@shared/theme";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { afterEach, describe, expect, it, vi } from "vitest";

import { startEngineGame, WATCHING } from "@test/helpers/engine";

import MissedPitch from "./MissedPitch";

const calledStrike = ({ balls, strikes }: State, { atBatPitches }: State) =>
  balls + strikes === 0 && atBatPitches?.at(-1)?.outcome === "called_strike";
const endsTheHalf = ({ strikes }: State, after: State) =>
  strikes === 2 && after.outs === 0 && /strikes out/.test(after.plays?.at(-1)?.text ?? "");

/** A game in the bottom or top of an inning, whose next pitch turns out as the test needs. */
const gameBefore = (
  atBat: 0 | 1,
  suits: (before: State, after: State) => boolean = calledStrike,
): Session => {
  for (let seed = 1; seed <= 20; seed++) {
    const game = startEngineGame(seed, { gameInstanceId: "stretch" });
    while (!game.view().gameOver) {
      const before = game.session();
      const { view } = gameEngine.act(before, throwPitch(WATCHING)).game;
      if (before.view.atBat === atBat && !view.gameOver && suits(before.view, view)) return before;
      game.pitch();
    }
  }
  throw new Error("No such pitch in 20 games");
};

const mount = (session: Session, changes: Partial<State> = {}) => {
  const start: Session = { ...session, view: { ...session.view, ...changes } };
  let live: ReturnType<typeof useAuthoritativeGameContext>;
  let shown: ReturnType<typeof useGameContext>;
  let gate: ReturnType<typeof usePresentationGate>;
  let playing: Session | null;
  let seq = 0;
  const Stage = () => {
    live = useAuthoritativeGameContext();
    shown = useGameContext();
    gate = usePresentationGate();
    playing = React.useContext(EngineGameContext) as Session | null;
    seq = usePlayEvents().at(-1)?.seq ?? 0;
    return live.gameInstanceId === start.view.gameInstanceId ? <MissedPitch /> : null;
  };
  const { unmount } = render(
    <ThemeProvider theme={theme}>
      <GameProviderWrapper gameEngine={gameEngine}>
        <PresentationProvider active instant={false}>
          <Stage />
        </PresentationProvider>
      </GameProviderWrapper>
    </ThemeProvider>,
  );
  const reveal = () => {
    const snapshot = { revealedSeq: seq, settled: true };
    act(() => gate!.attach({ subscribe: () => () => {}, snapshot: () => snapshot }));
  };
  act(() => live.dispatch(showNewGame(start)));
  reveal();
  const saved = (): Session => JSON.parse(JSON.stringify(playing));
  return {
    reveal,
    unmount,
    saved,
    held: () => gate?.held,
    live: () => live,
    shown: () => shown,
    strike: () => act(() => live.dispatch(throwPitch(WATCHING))),
    leave: () => {
      window.dispatchEvent(new Event("pagehide"));
      const left = saved();
      unmount();
      return left;
    },
  };
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("reloading during a broadcast", () => {
  it("reopens the stretch before the first delivery with an empty count and no recap", () => {
    const tv = mount(gameBefore(1));
    const saved = tv.leave();
    const restored = mount(saved);
    expect(restored.shown()).toMatchObject({
      atBat: 1,
      pitchKey: saved.view.pitchKey,
      balls: 0,
      strikes: 0,
    });
    expect(restored.held()).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(restored.live().pitchKey).toBe(saved.view.pitchKey);
  });

  it("explains the first strike after the stretch once without throwing another pitch", () => {
    const { inning, pitchKey, ...before } = gameBefore(1).view;
    const tv = mount(gameBefore(1));
    tv.strike();
    expect(before.atBat).toBe(1);
    expect(tv.shown()).toMatchObject({ inning, atBat: 1, balls: 0, strikes: 0, pitchKey });
    const saved = tv.leave();
    expect(saved.view).toMatchObject({ balls: 0, strikes: 1, pitchKey: pitchKey + 1 });

    const restored = mount(saved);
    expect(screen.getByRole("dialog", { name: /pitch was saved/i })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent(
      `Bottom of inning ${inning}. Called strike. The count is 0 balls and 1 strike.`,
    );
    expect(restored.held()).toBe(true);
    const back = screen.getByRole("button", { name: "Back to broadcast" });
    expect(back).toHaveAccessibleDescription(/0 balls and 1 strike/);
    fireEvent.click(back);
    expect(restored.held()).toBe(false);
    expect(restored.live().pitchKey).toBe(saved.view.pitchKey);
    const again = restored.leave();
    expect(again.view.pitchKey).toBe(saved.view.pitchKey);
    expect(again.view.atBatPitches).toEqual(saved.view.atBatPitches);
    expect(again.view.pitcherPitchCount).toEqual(saved.view.pitcherPitchCount);
    mount(again);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not recap an already revealed pitch", () => {
    const tv = mount(gameBefore(1));
    tv.strike();
    window.dispatchEvent(new Event("pagehide"));
    tv.reveal();
    expect(tv.shown().strikes).toBe(1);
    mount(tv.leave());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("recovers a discarded hidden tab even without pagehide", () => {
    const tv = mount(gameBefore(1));
    tv.strike();
    const saved = tv.saved();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    tv.unmount();
    vi.restoreAllMocks();
    mount(saved);
    expect(screen.getByRole("status")).toHaveTextContent("Called strike");
  });

  it("keeps a manager decision accessible without opening another dialog", () => {
    const tv = mount(gameBefore(1));
    tv.strike();
    const restored = mount(tv.leave(), { pendingDecision: { kind: "bunt" } });
    expect(screen.getByRole("status")).toHaveTextContent("Called strike");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(restored.held()).toBe(false);
  });

  it("reports a third out in the half where it happened", () => {
    const tv = mount(gameBefore(0, endsTheHalf));
    tv.strike();
    const saved = tv.leave();
    expect(saved.view.atBat).toBe(1);
    mount(saved);
    expect(screen.getByRole("status")).toHaveTextContent(/Top of inning \d+.*strikes out/);
  });

  it.each([{ gameInstanceId: "other" }, { pitchKey: 9999 }, { balls: 1 }])(
    "ignores an unrelated checkpoint %o",
    (changes) => {
      const tv = mount(gameBefore(1));
      tv.strike();
      const restored = mount(tv.leave(), changes);
      expect(restored.held()).toBe(false);
      expect(screen.queryByRole("dialog")).toBeNull();
    },
  );

  it("keeps the saved count when the tab cannot write a bookmark", () => {
    const tv = mount(gameBefore(1));
    tv.strike();
    const blocked = vi.fn(() => {
      throw new Error("blocked");
    });
    vi.stubGlobal("sessionStorage", { setItem: blocked });
    const saved = tv.leave();
    expect(blocked).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
    const restored = mount(saved);
    expect(restored.shown().strikes).toBe(1);
    expect(restored.held()).toBe(false);
  });
});
