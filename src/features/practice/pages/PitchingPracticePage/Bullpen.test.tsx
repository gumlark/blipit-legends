import type { PracticeGame } from "@feat/gameplay/engineAdapter/practice";
import { theme } from "@shared/theme";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import type { TeamPlayer } from "@storage/types";

import Bullpen from "./Bullpen";

const report = vi.hoisted(() => ({ drew: vi.fn(), pitched: vi.fn() }));
vi.mock("./usePitchReport", () => ({ usePitchReport: () => ({ current: report }) }));
vi.mock("../../utils/picks", () => ({ armOf: () => "R" }));
vi.mock("./Lane", () => ({
  default: ({ goal }: { goal: { radius: number } }) => (
    <circle data-testid="target" r={goal.radius} />
  ),
}));

it("limits choices to the arsenal, rewards actual hits and cancels interrupted input", () => {
  const pitch = vi
    .fn<PracticeGame["pitch"]>()
    .mockReturnValue({ flight: { spot: { x: 0, y: 0 } } } as ReturnType<PracticeGame["pitch"]>);
  const game = { kinds: ["sinker", "curveball"], pitch } as unknown as PracticeGame;
  const pitcher = { name: "Pitcher" } as TeamPlayer;
  render(
    <ThemeProvider theme={theme}>
      <Bullpen game={game} pitcher={pitcher} leave={vi.fn()} />
    </ThemeProvider>,
  );
  const zone = screen.getByRole("application");
  const keys = within(screen.getByRole("navigation", { name: "Repertoire" })).getAllByRole(
    "button",
  );
  expect(keys.map((b) => b.textContent)).toEqual(["1 sinker", "2 curveball"]);
  fireEvent.click(screen.getByText("Skip lesson"));
  fireEvent.keyDown(zone, { key: "2" });
  fireEvent.keyDown(zone, { key: "ArrowRight" });
  fireEvent.keyDown(zone, { key: " " });
  fireEvent.keyDown(zone, { key: "Escape" });
  fireEvent.keyUp(zone, { key: " " });
  expect(pitch).not.toHaveBeenCalled();
  fireEvent.keyDown(zone, { key: "Enter" });
  expect(pitch).toHaveBeenCalledWith(1, { kind: "curveball", target: { x: -0.1, y: 0 } });
  expect(screen.getByTestId("target")).toHaveAttribute("r", "0.5");
  expect(screen.getByRole("status")).toHaveTextContent("Target hit");
  fireEvent.keyDown(zone, { key: "Enter" });
  expect(screen.getByRole("status")).toHaveTextContent("Miss");
  expect(screen.getByTestId("target")).toHaveAttribute("r", "0.5");
  expect(report.pitched).toHaveBeenCalledTimes(2);
  pitch.mockImplementation(() => {
    throw Error("interrupted");
  });
  fireEvent.keyDown(zone, { key: "Enter" });
  expect(screen.getByRole("status")).toHaveTextContent("Couldn’t throw");
  expect(report.pitched).toHaveBeenCalledTimes(2);
});
