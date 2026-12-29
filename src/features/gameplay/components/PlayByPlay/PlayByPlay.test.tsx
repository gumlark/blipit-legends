import type { ContextValue } from "@feat/gameplay/context/index";
import { GameContext } from "@feat/gameplay/context/index";
import { Hit } from "@shared/constants/hitTypes";
import { reinitSeed } from "@shared/utils/rng";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { makeContextValue } from "@test/testHelpers";

import PlayByPlay from ".";

const show = (overrides: Partial<ContextValue> = {}) =>
  render(
    <GameContext.Provider value={makeContextValue(overrides)}>
      <PlayByPlay />
    </GameContext.Provider>,
  );
const everyPitch = () => fireEvent.click(screen.getByRole("button", { name: "Show every pitch" }));

describe("PlayByPlay", () => {
  beforeEach(() => localStorage.clear());

  it("shows a line for each play, the newest first, with its runs", () => {
    show({
      plays: [
        { inning: 1, half: 0, tag: "K", text: "Al Ortiz strikes out", runs: 0 },
        { inning: 1, half: 1, tag: "HR", text: "Bo Reed hits a home run", runs: 2 },
        { inning: 2, half: 0, tag: "1B", text: "Cy Lane singles", runs: 1 },
      ],
    });
    const lines = [...screen.getByTestId("play-lines").children].map((line) => line.textContent);
    expect(lines).toEqual([
      "1B▲2 Top of inning 2: Cy Lane singles+1 run",
      "HR▼1 Bottom of inning 1: Bo Reed hits a home run+2 runs",
      "K▲1 Top of inning 1: Al Ortiz strikes out",
    ]);
  });

  it("shows the hits of a save from before there were lines", () => {
    const hit = { inning: 3, half: 1, team: 1, event: Hit.Double, runs: 0 } as const;
    show({
      playLog: [
        { ...hit, batterNum: 4, playerId: "a", batterName: "Al Ortiz" },
        { ...hit, batterNum: 5, playerId: "b" },
      ],
    });
    expect(screen.getByText(/Al Ortiz doubles/)).toBeInTheDocument();
    expect(screen.getByText(/Batter 5 doubles/)).toBeInTheDocument();
  });

  it("says so when nothing has happened yet", () => {
    show();
    expect(screen.getByText("No plays yet.")).toBeInTheDocument();
    everyPitch();
    expect(screen.getByText(/no pitches since/i)).toBeInTheDocument();
    expect(screen.queryByText(/earlier plays/i)).toBeNull();
  });

  it("points to the pitch calls during the first at-bat and keeps focus on the filter", () => {
    show({ log: ["Swinging strike.", "Foul ball."] });
    expect(screen.getByRole("heading", { name: "Play-by-play" })).toBeVisible();
    const plays = screen.getByRole("region", { name: "Plays" });
    expect(plays).toHaveTextContent(/No completed plays yet.*Show every pitch/);
    expect(screen.queryByText("No plays yet.")).toBeNull();
    const toggle = screen.getByRole("button", { name: "Show every pitch" });
    expect(toggle).toHaveAttribute("aria-controls", plays.id);
    toggle.focus();
    fireEvent.click(toggle);
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAccessibleName("Show plays only");
    const pitches = screen.getByRole("region", { name: "Every pitch" });
    expect(toggle).toHaveAttribute("aria-controls", pitches.id);
    expect(pitches).toHaveTextContent(/Swinging strike.*Foul ball/);
    fireEvent.click(toggle);
    expect(screen.getByTestId("play-lines")).toHaveTextContent(/Show every pitch/);
  });

  it("points back to saved plays if the current session has no calls", () => {
    show({ plays: [{ inning: 1, half: 0, tag: "K", text: "Ortiz strikes out", runs: 0 }] });
    everyPitch();
    expect(screen.getByTestId("play-by-play-log")).toHaveTextContent(/Show plays only.*earlier/);
  });

  it("shows every pitch when asked, and goes back", () => {
    show({ log: ["Strike one.", "Ball one."] });
    expect(screen.getByRole("region", { name: "Plays" })).toHaveAttribute("tabindex", "0");
    expect(screen.queryByText("Strike one.")).not.toBeInTheDocument();
    everyPitch();
    expect(screen.getByRole("region", { name: "Every pitch" })).toHaveAttribute("tabindex", "0");
    expect(screen.getByText("Strike one.")).toHaveAttribute("data-log-index", "1");
    expect(screen.getByText("Ball one.")).toHaveAttribute("data-log-index", "0");
    fireEvent.click(screen.getByRole("button", { name: "Show plays only" }));
    expect(screen.queryByText("Strike one.")).not.toBeInTheDocument();
  });

  it("keeps the seed before the log in both views, even when a save has no plays", () => {
    reinitSeed("abc123");
    show();
    const seed = screen.getByTestId("game-seed");
    expect(seed).toHaveTextContent("Game seed: abc123");
    expect(seed.nextElementSibling).toBe(screen.getByTestId("play-lines"));
    everyPitch();
    expect(seed.nextElementSibling).toBe(screen.getByTestId("play-by-play-log"));
  });

  it("shows team names instead of raw team IDs from old entries", () => {
    show({
      log: ["custom:ct_v-E1gLliCLzM manager: Defensive shift deployed."],
      teams: ["custom:ct_v-E1gLliCLzM", "custom:ct_home"],
      teamLabels: ["Visitors", "Home"],
    });
    everyPitch();
    expect(screen.getByText("Visitors manager: Defensive shift deployed.")).toBeInTheDocument();
  });
});
