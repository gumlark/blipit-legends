import * as React from "react";

import { GameContext } from "@feat/gameplay/context/index";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { makeContextValue } from "@test/testHelpers";

import GameDetails from "./GameDetails";

const at = (overrides: Parameters<typeof makeContextValue>[0]) => (
  <GameContext.Provider value={makeContextValue({ gameInstanceId: "g", ...overrides })}>
    <GameDetails withScore />
  </GameContext.Provider>
);
const open = () => screen.getByRole("tab", { selected: true }).getAttribute("data-testid");

it("shows the team at bat, and changes sides with the half-inning", () => {
  const { rerender } = render(at({ inning: 1, atBat: 0 }));
  expect(open()).toBe("team-tab-away");
  rerender(at({ inning: 1, atBat: 1 }));
  expect(open()).toBe("team-tab-home");
});

it("keeps the team that was picked by hand until the half-inning is over", () => {
  const { rerender } = render(at({ inning: 1, atBat: 0 }));
  fireEvent.click(screen.getByTestId("team-tab-home"));
  rerender(at({ inning: 1, atBat: 0, outs: 2 }));
  expect(open()).toBe("team-tab-home");
  rerender(at({ inning: 1, atBat: 1 }));
  rerender(at({ inning: 2, atBat: 0 }));
  expect(open()).toBe("team-tab-away");
});

it("doesn't mark a team once the game is over", () => {
  render(at({ inning: 9, atBat: 1, gameOver: true }));
  expect(screen.getByTestId("team-tab-bar")).not.toHaveTextContent(/at bat/i);
});
