import * as React from "react";

import {
  type LeagueRoster,
  leagueRosters,
} from "@feat/leagues/components/ShortRosters/leagueRosters";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { rosterOf } from "@test/helpers/customTeams";

import { useShortRosters } from "./useShortRosters";

vi.mock(import("@feat/leagues/components/ShortRosters/leagueRosters"), async (importOriginal) => ({
  ...(await importOriginal()),
  leagueRosters: vi.fn(),
}));
vi.mock(import("@feat/leagues/components/ShortRosters"), () => ({
  default: ({ teams, goAhead, onGoAhead, onClose }) => (
    <div role="alertdialog" aria-label={teams.map(({ name }) => name).join()}>
      <button onClick={onGoAhead}>{goAhead}</button>
      <button onClick={onClose}>Close</button>
    </div>
  ),
}));

const team = (id: string, pitchers?: number): LeagueRoster => ({
  id,
  name: `Team ${id}`,
  updatedAt: "",
  roster: rosterOf(id, pitchers),
});

let ask: ReturnType<typeof useShortRosters>["askAboutRosters"];
const Page: React.FunctionComponent = () => {
  const { askAboutRosters, question } = useShortRosters();
  ask = askAboutRosters;
  return question;
};

describe("useShortRosters", () => {
  beforeEach(() => {
    render(<Page />);
  });

  it("goes ahead at once when every team is full", async () => {
    vi.mocked(leagueRosters).mockResolvedValue([team("a"), team("b")]);
    await expect(ask(["a", "b"], "Play season 2")).resolves.toBe(true);
    expect(leagueRosters).toHaveBeenCalledWith(["a", "b"]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it.each([
    ["Play season 2", true],
    ["Close", false],
  ])("waits for the player when a team is short, and takes %s for %s", async (button, starts) => {
    vi.mocked(leagueRosters).mockResolvedValue([team("a"), team("b", 4)]);
    const answered = vi.fn();
    await act(async () => void ask(["a", "b"], "Play season 2").then(answered));
    // The window gets all teams, because it also knows whether the season can start.
    expect(screen.getByRole("alertdialog", { name: "Team a,Team b" })).toBeInTheDocument();
    expect(answered).not.toHaveBeenCalled();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: button })));
    expect(answered).toHaveBeenCalledExactlyOnceWith(starts);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
