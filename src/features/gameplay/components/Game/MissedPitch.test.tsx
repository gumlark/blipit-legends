import type { State } from "@feat/gameplay/context/index";
import {
  GameProviderWrapper,
  useAuthoritativeGameContext,
  useGameContext,
  usePlayEvents,
} from "@feat/gameplay/context/index";
import { PresentationProvider, usePresentationGate } from "@feat/gameplay/context/presentation";
import { theme } from "@shared/theme";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeMatchupState } from "@test/helpers/broadcast";

import MissedPitch from "./MissedPitch";

const opening = (): State => ({
  ...makeMatchupState(),
  gameInstanceId: "stretch",
  inning: 7,
  atBat: 1,
  pitchKey: 184,
});

const mount = (state: State) => {
  const onDispatch = vi.fn();
  let live: ReturnType<typeof useAuthoritativeGameContext>;
  let shown: ReturnType<typeof useGameContext>;
  let gate: ReturnType<typeof usePresentationGate>;
  let seq = 0;
  const Stage = () => {
    live = useAuthoritativeGameContext();
    shown = useGameContext();
    gate = usePresentationGate();
    seq = usePlayEvents().at(-1)?.seq ?? 0;
    return live.gameInstanceId === state.gameInstanceId ? <MissedPitch /> : null;
  };
  const { unmount } = render(
    <ThemeProvider theme={theme}>
      <GameProviderWrapper onDispatch={onDispatch}>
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
  act(() => live.dispatch({ type: "restore_game", payload: state }));
  reveal();
  onDispatch.mockClear();
  return {
    onDispatch,
    reveal,
    unmount,
    held: () => gate?.held,
    live: () => live,
    shown: () => shown,
    strike: () => act(() => live.dispatch({ type: "strike", payload: { swung: false } })),
    leave: () => {
      window.dispatchEvent(new Event("pagehide"));
      const saved: State = JSON.parse(JSON.stringify(live));
      unmount();
      return saved;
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
    const tv = mount(opening());
    const saved = tv.leave();
    const restored = mount(saved);
    expect(restored.shown()).toMatchObject({
      inning: 7,
      atBat: 1,
      pitchKey: 184,
      balls: 0,
      strikes: 0,
    });
    expect(restored.held()).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(restored.onDispatch).not.toHaveBeenCalled();
  });

  it("explains the first strike after the stretch once without throwing another pitch", () => {
    const tv = mount(opening());
    tv.strike();
    expect(tv.shown()).toMatchObject({ inning: 7, atBat: 1, balls: 0, strikes: 0, pitchKey: 184 });
    const saved = tv.leave();
    expect(saved).toMatchObject({ balls: 0, strikes: 1, pitchKey: 185 });

    const restored = mount(saved);
    expect(screen.getByRole("dialog", { name: /pitch was saved/i })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Bottom of inning 7. Called strike. The count is 0 balls and 1 strike.",
    );
    expect(restored.held()).toBe(true);
    const back = screen.getByRole("button", { name: "Back to broadcast" });
    expect(back).toHaveAccessibleDescription(/0 balls and 1 strike/);
    fireEvent.click(back);
    expect(restored.held()).toBe(false);
    expect(restored.onDispatch).not.toHaveBeenCalled();
    const again = restored.leave();
    expect(again.pitchKey).toBe(saved.pitchKey);
    expect(again.atBatPitches).toEqual(saved.atBatPitches);
    expect(again.pitcherPitchCount).toEqual(saved.pitcherPitchCount);
    mount(again);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not recap an already revealed pitch", () => {
    const tv = mount(opening());
    tv.strike();
    window.dispatchEvent(new Event("pagehide"));
    tv.reveal();
    expect(tv.shown().strikes).toBe(1);
    mount(tv.leave());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("recovers a discarded hidden tab even without pagehide", () => {
    const tv = mount(opening());
    tv.strike();
    const saved: State = JSON.parse(JSON.stringify(tv.live()));
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    tv.unmount();
    vi.restoreAllMocks();
    mount(saved);
    expect(screen.getByRole("status")).toHaveTextContent("Called strike");
  });

  it("keeps a manager decision accessible without opening another dialog", () => {
    const tv = mount(opening());
    tv.strike();
    const restored = mount({ ...tv.leave(), pendingDecision: { kind: "bunt" } });
    expect(screen.getByRole("status")).toHaveTextContent("Called strike");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(restored.held()).toBe(false);
  });

  it("reports a third out in the half where it happened", () => {
    const tv = mount({ ...opening(), atBat: 0, outs: 2, strikes: 2 });
    tv.strike();
    const saved = tv.leave();
    expect(saved.atBat).toBe(1);
    mount(saved);
    expect(screen.getByRole("status")).toHaveTextContent(/Top of inning 7.*strikes out/);
  });

  it.each([{ gameInstanceId: "other" }, { pitchKey: 186 }, { balls: 1 }])(
    "ignores an unrelated checkpoint %o",
    (changes) => {
      const tv = mount(opening());
      tv.strike();
      const restored = mount({ ...tv.leave(), ...changes });
      expect(restored.held()).toBe(false);
      expect(screen.queryByRole("dialog")).toBeNull();
    },
  );

  it("keeps the saved count when the tab cannot write a bookmark", () => {
    const tv = mount(opening());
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
