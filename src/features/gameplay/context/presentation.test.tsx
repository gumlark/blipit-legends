import * as React from "react";

import type { PlayEvent } from "@feat/gameplay/context/index";
import {
  GameProviderWrapper,
  useAuthoritativeGameContext,
  useGameContext,
  usePlayEvents,
} from "@feat/gameplay/context/index";
import { gameEngine } from "@feat/gameplay/engineAdapter";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { makeEngineTeams, startEngineGame, WATCHING } from "@test/helpers/engine";

import { throwPitch } from "./engine";
import type { PresentationSource } from "./presentation";
import { PresentationProvider, usePresentationGate } from "./presentation";

const lastSeq = (events: readonly PlayEvent[]): number => events.at(-1)?.seq ?? 0;

/** Has shown everything up to `revealedSeq`. */
const makeSource = (revealedSeq: number) => {
  let shown = { revealedSeq, settled: true };
  const listeners = new Set<() => void>();
  const source: PresentationSource = {
    subscribe: (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    snapshot: () => shown,
  };
  const show = (next: typeof shown) => {
    shown = next;
    listeners.forEach((notify) => notify());
  };
  return { source, show };
};

/** A seed whose first pitch is a strike. */
const SEED = (() => {
  for (let seed = 1; ; seed++) if (startEngineGame(seed).pitch().strikes === 1) return seed;
})();
const PITCH = throwPitch(WATCHING);

const setup = (active: boolean, engine = gameEngine) => {
  const hook = renderHook(
    () => ({
      shown: useGameContext(),
      live: useAuthoritativeGameContext(),
      events: usePlayEvents() as readonly PlayEvent[],
      gate: usePresentationGate(),
    }),
    {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <GameProviderWrapper gameEngine={engine}>
          <PresentationProvider active={active} instant={false}>
            {children}
          </PresentationProvider>
        </GameProviderWrapper>
      ),
    },
  );
  const payload = { ...makeEngineTeams(), engineSeed: SEED };
  act(() => hook.result.current.live.dispatch({ type: "setTeams", payload }));
  return hook;
};

describe("PresentationProvider", () => {
  it("shows results at once in Classic", () => {
    const { result } = setup(false);
    expect(result.current.gate).toBeNull();
    act(() => result.current.live.dispatch(PITCH));
    expect(result.current.live.strikes).toBe(1);
    expect(result.current.shown.strikes).toBe(1);
  });

  it("is not ready for a pitch until something can show it", () => {
    const { result } = setup(true);
    expect(result.current.gate?.ready).toBe(false);
    act(() => result.current.gate!.attach(makeSource(lastSeq(result.current.events)).source));
    expect(result.current.gate?.ready).toBe(true);
    act(() => result.current.gate!.attach(null));
    expect(result.current.gate?.ready).toBe(false);
  });

  it("holds back the very first line of the play-by-play too", () => {
    const { result } = setup(true);
    const { source, show } = makeSource(lastSeq(result.current.events));
    act(() => result.current.gate!.attach(source));
    for (let i = 0; i < 30 && !result.current.live.plays?.length; i++)
      act(() => result.current.live.dispatch(PITCH));
    expect(result.current.live.plays).toHaveLength(1);
    expect(result.current.shown.plays ?? []).toEqual([]);
    act(() => show({ revealedSeq: lastSeq(result.current.events), settled: true }));
    expect(result.current.shown.plays).toHaveLength(1);
  });

  it("holds back the count, the log and the next pitch until the play is revealed", () => {
    const { result } = setup(true);
    const before = lastSeq(result.current.events);
    const { source, show } = makeSource(before);
    act(() => result.current.gate!.attach(source));
    act(() => result.current.live.dispatch(PITCH));

    const pitched = lastSeq(result.current.events);
    expect(pitched).toBeGreaterThan(before);
    expect(result.current.live.strikes).toBe(1);
    expect(result.current.shown.strikes).toBe(0);
    expect(result.current.shown.log).not.toBe(result.current.live.log);
    expect(result.current.gate?.ready).toBe(false);

    act(() => show({ revealedSeq: pitched, settled: false }));
    expect(result.current.shown.strikes).toBe(1);
    expect(result.current.shown.log).toBe(result.current.live.log);
    expect(result.current.gate?.ready).toBe(false);

    act(() => show({ revealedSeq: pitched, settled: true }));
    expect(result.current.gate?.ready).toBe(true);
  });

  it("offers a manager decision only once the field is settled", () => {
    const { result } = setup(true, {
      ...gameEngine,
      act: (game) => ({
        game: { ...game, view: { ...game.view, pendingDecision: { kind: "bunt" } } },
        lines: [],
        events: [],
      }),
    });
    const before = lastSeq(result.current.events);
    const { source, show } = makeSource(before);
    act(() => result.current.gate!.attach(source));
    act(() => show({ revealedSeq: before, settled: false }));
    act(() => result.current.live.dispatch(PITCH));
    expect(result.current.live.pendingDecision).not.toBeNull();
    expect(result.current.shown.pendingDecision).toBeNull();
    act(() => show({ revealedSeq: before, settled: true }));
    expect(result.current.shown.pendingDecision).toEqual({ kind: "bunt" });
  });
});
