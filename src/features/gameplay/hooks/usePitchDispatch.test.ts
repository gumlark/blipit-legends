import * as React from "react";

import {
  applyChoices,
  EngineGameContext,
  type NewGame,
  throwPitch,
} from "@feat/gameplay/context/engine";
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { someNewGame, WATCHING } from "@test/helpers/engine";
import { makeState } from "@test/testHelpers";

import { usePitchDispatch } from "./usePitchDispatch";

const MANAGING = { ...WATCHING, managerMode: true };
type Options = Partial<Parameters<typeof usePitchDispatch>[0]>;

const setUp = (first: Options = {}, game: NewGame | null = someNewGame) => {
  const dispatch = vi.fn();
  const { result, rerender } = renderHook(
    (options: Options) =>
      usePitchDispatch({ dispatch, currentState: makeState(), ...WATCHING, ...options }),
    {
      initialProps: first,
      wrapper: ({ children }: React.PropsWithChildren) =>
        React.createElement(EngineGameContext.Provider, { value: game }, children),
    },
  );
  return { dispatch, pitch: () => result.current(), rerender };
};

describe("usePitchDispatch", () => {
  it("throws the next pitch with what the manager has set", () => {
    const { dispatch, pitch } = setUp({ ...MANAGING, managedTeam: 1, strategy: "power" });
    pitch();
    expect(dispatch).toHaveBeenLastCalledWith(
      throwPitch({ ...MANAGING, managedTeam: 1, strategy: "power" }),
    );
  });

  it("waits while the manager has a question to answer, and after the last out", () => {
    const pendingDecision = { kind: "bunt" } as const;
    for (const options of [
      { ...MANAGING, currentState: makeState({ pendingDecision }) },
      { currentState: makeState({ gameOver: true }) },
    ]) {
      const { dispatch, pitch } = setUp(options);
      dispatch.mockClear();
      pitch();
      expect(dispatch).not.toHaveBeenCalled();
    }
  });

  it("plays on past a question that nobody is there to answer", () => {
    const currentState = makeState({ pendingDecision: { kind: "bunt" } });
    const { dispatch, pitch } = setUp({ currentState });
    pitch();
    expect(dispatch).toHaveBeenLastCalledWith(throwPitch(WATCHING));
  });

  it("tells the engine at once when a setting changes, and only then", () => {
    const { dispatch, rerender } = setUp();
    expect(dispatch.mock.calls).toEqual([[applyChoices(WATCHING)]]);
    rerender({ decisionValues: { ...WATCHING.decisionValues } });
    expect(dispatch).toHaveBeenCalledOnce();
    rerender({ strategy: "contact" });
    expect(dispatch).toHaveBeenLastCalledWith(applyChoices({ ...WATCHING, strategy: "contact" }));
  });

  it("tells it nothing before a game has started", () => {
    expect(setUp({}, null).dispatch).not.toHaveBeenCalled();
  });
});
