import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { expect, it, vi } from "vitest";

import type { TeamPlayer } from "@storage/types";
import { makeTeam, rosterOf } from "@test/helpers/customTeams";

import { stateFor } from "../../utils/matchup";
import PitchingPracticePage from ".";

vi.mock("@shared/hooks/useCustomTeams", () => ({ useCustomTeams: vi.fn() }));
vi.mock("@shared/utils/rng", () => ({ generateFreshSeed: () => 123 }));
vi.mock("@feat/gameplay/engineAdapter/physics", () => ({ loadGamePhysics: vi.fn() }));
vi.mock("@feat/gameplay/engineAdapter/practice", () => ({
  practiceGame: () => ({ kinds: ["slider"] }),
}));
vi.mock("../../utils/matchup", () => ({ stateFor: vi.fn() }));
vi.mock("./Bullpen", () => ({
  default: ({
    pitcher,
    hitter,
    leave,
  }: {
    pitcher: TeamPlayer;
    hitter?: TeamPlayer;
    leave: () => void;
  }) => (
    <button type="button" onClick={leave}>
      {pitcher.name} against {hitter?.name ?? "nobody"}
    </button>
  ),
}));
const teams = ["ct_a", "ct_b"].map((id) => makeTeam({ id, name: id, roster: rosterOf(id) }));
function open(available: typeof teams) {
  vi.mocked(useCustomTeams).mockReturnValue({
    teams: available,
    failed: false,
    loading: false,
  } as ReturnType<typeof useCustomTeams>);
  render(
    <MemoryRouter>
      <PitchingPracticePage />
    </MemoryRouter>,
  );
}
it("offers team management instead of starting with an empty roster", () => {
  open([]);
  expect(screen.getByText("Manage teams")).toBeVisible();
  expect(screen.queryByText("Enter bullpen")).toBeNull();
});
it("keeps both selections after a failed load and clears the hitter on request", async () => {
  open(teams);
  const pitcher = teams[1]!.roster.pitchers.at(-1)!;
  const hitter = teams[0]!.roster.lineup[2]!;
  fireEvent.change(screen.getByTestId("practice-team"), { target: { value: teams[1]!.id } });
  fireEvent.click(screen.getAllByTestId("player-choice").at(-1)!);
  fireEvent.change(screen.getByLabelText("Hitter’s team"), { target: { value: teams[0]!.id } });
  fireEvent.change(screen.getByLabelText("Hitter"), { target: { value: hitter.id } });
  const enter = () => fireEvent.click(screen.getByText("Enter bullpen"));
  vi.mocked(loadGamePhysics).mockRejectedValueOnce(Error("offline"));
  enter();
  expect(await screen.findByRole("alert")).toHaveTextContent("Try again");
  expect(stateFor).not.toHaveBeenCalled();
  enter();
  fireEvent.click(await screen.findByText(pitcher.name + " against " + hitter.name));
  expect(stateFor).toHaveBeenCalledWith({
    team: teams[1],
    battingTeam: teams[0],
    pitcherId: pitcher.id,
    batterId: hitter.id,
  });
  fireEvent.change(screen.getByLabelText("Hitter’s team"), { target: { value: "" } });
  enter();
  expect(await screen.findByText(pitcher.name + " against nobody")).toBeVisible();
});
