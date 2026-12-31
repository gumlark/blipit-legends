import * as React from "react";

import type { ContextValue } from "@feat/gameplay/context/index";
import { GameContext } from "@feat/gameplay/context/index";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { makeContextValue } from "@test/testHelpers";

import CallResult from ".";

const text = "Your call: steal. It worked: the runner is safe.";
const at = (state: Partial<ContextValue>) => (
  <GameContext.Provider value={makeContextValue(state)}>
    <CallResult />
  </GameContext.Provider>
);

describe("CallResult", () => {
  const shown = (state: Partial<ContextValue>) => {
    const { unmount } = render(
      at({ managerCallResult: { pitchKey: 10, text }, pitchKey: 10, ...state }),
    );
    const there = screen.getByRole("status").textContent === text;
    unmount();
    return there;
  };

  it("stays up for the next pitch, also while the next question waits", () => {
    expect(shown({})).toBe(true);
    expect(shown({ pitchKey: 11 })).toBe(true);
    expect(shown({ pitchKey: 12 })).toBe(false);
    expect(shown({ pendingDecision: { kind: "ibb" } })).toBe(true);
  });

  it("goes when the next decision is made, or the game is over", () => {
    expect(shown({ managerCall: { kind: "steal", answer: "yes" } })).toBe(false);
    expect(shown({ gameOver: true })).toBe(false);
  });

  it("is read out: the live region is there before the text", () => {
    const { rerender } = render(at({}));
    const region = screen.getByRole("status");
    expect(region).toBeEmptyDOMElement();
    rerender(at({ pitchKey: 1, managerCallResult: { pitchKey: 1, text } }));
    expect(screen.getByRole("status")).toBe(region);
    expect(region).toHaveTextContent(text);
  });
});
