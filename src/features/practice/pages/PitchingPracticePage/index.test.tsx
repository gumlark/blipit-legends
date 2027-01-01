import { broadcastSupport } from "@blipit/broadcast/support";
import { createFreshGameState } from "@feat/gameplay/context/initialState";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { fireEvent, render, screen } from "@testing-library/react";
import type * as React from "react";
import { MemoryRouter } from "react-router";
import { expect, it, vi } from "vitest";

import { makeTeam, rosterOf } from "@test/helpers/customTeams";
import { middlePitch, readOnlyTeams } from "@test/helpers/pitchingPractice";

import type BatterStage from "../../components/BatterStage";
import type TeamPicker from "../../components/TeamPicker";
import { stateFor } from "../../utils/matchup";
import PitchingPracticePage from ".";
import type Bullpen from "./Bullpen";

vi.mock("@blipit/broadcast/components/BroadcastGate/useSavedLooks", () => ({
  useSavedLooks: vi.fn<
    typeof import("@blipit/broadcast/components/BroadcastGate/useSavedLooks").useSavedLooks
  >(() => ({})),
}));
vi.mock("@blipit/broadcast/hooks/pageDeaths", () => ({
  comeBack: vi.fn<typeof import("@blipit/broadcast/hooks/pageDeaths").comeBack>(() => null),
  comebackShown: vi.fn<typeof import("@blipit/broadcast/hooks/pageDeaths").comebackShown>(),
  allowPicture: vi.fn<typeof import("@blipit/broadcast/hooks/pageDeaths").allowPicture>(),
}));
vi.mock("@blipit/broadcast/support", () => ({
  broadcastSupport: vi.fn<typeof broadcastSupport>(() => null),
}));
vi.mock("@shared/hooks/useMediaQuery", () => ({
  useMediaQuery: vi.fn<typeof import("@shared/hooks/useMediaQuery").useMediaQuery>(() => true),
}));
vi.mock("@shared/components/PlayerStage/usePlayerReport", () => ({
  usePlayerReport: vi.fn<
    typeof import("@shared/components/PlayerStage/usePlayerReport").usePlayerReport
  >(() => vi.fn()),
}));
vi.mock("@shared/hooks/useCustomTeams", () => ({ useCustomTeams: vi.fn<typeof useCustomTeams>() }));
vi.mock("@shared/utils/rng", () => ({
  generateFreshSeed: vi.fn<typeof import("@shared/utils/rng").generateFreshSeed>(() => 123),
}));
vi.mock("@feat/gameplay/engineAdapter/physics", () => ({
  loadGamePhysics: vi
    .fn<typeof loadGamePhysics>()
    .mockResolvedValue({ sweepSphereCapsule: () => ({ status: "miss" }) }),
}));
vi.mock("@feat/gameplay/engineAdapter/practice", () => ({
  practiceGame: vi.fn<typeof import("@feat/gameplay/engineAdapter/practice").practiceGame>(
    (view) => ({
      view,
      pitcher: "test",
      kinds: ["slider"],
      pitch: (_number, call) => middlePitch(call.kind),
    }),
  ),
}));
vi.mock("../../utils/matchup", () => ({
  stateFor: vi.fn<typeof stateFor>(),
  looksOfBoth: vi.fn<typeof import("../../utils/matchup").looksOfBoth>(() => ({})),
}));
vi.mock("@shared/components/PageLayout/PageContainer", () => ({
  default: ({
    children,
  }: React.ComponentProps<
    typeof import("@shared/components/PageLayout/PageContainer").default
  >) => <>{children}</>,
}));
vi.mock("@shared/components/Icon", () => ({
  default: vi.fn<typeof import("@shared/components/Icon").default>(() => <span />),
}));
vi.mock("../../components/TeamPicker", () => ({
  default: ({ teams, onTeam }: React.ComponentProps<typeof TeamPicker>) => (
    <button type="button" onClick={() => onTeam(teams[1]!.id)}>
      Choose second team
    </button>
  ),
}));
vi.mock("@shared/components/PlayerStage/PlayerSide", () => ({
  default: vi.fn<typeof import("@shared/components/PlayerStage/PlayerSide").default>(() => null),
}));
vi.mock("../../components/BatterStage", () => ({
  default: ({ batters, pitching, onChoose }: React.ComponentProps<typeof BatterStage>) => (
    <button
      type="button"
      onClick={() => onChoose(pitching ? batters.at(-1)!.id : batters[2]!.id, "arrow")}
    >
      {pitching ? "Choose last pitcher" : "Choose third hitter"}
    </button>
  ),
}));
vi.mock("./Bullpen", () => ({
  default: ({ pitcher, hitter, leave }: React.ComponentProps<typeof Bullpen>) => (
    <button type="button" onClick={leave}>
      {pitcher.name} against {hitter?.name ?? "nobody"}
    </button>
  ),
}));
const teams = ["ct_a", "ct_b"].map((id) => makeTeam({ id, name: id, roster: rosterOf(id) }));
function open(available: typeof teams) {
  vi.mocked(stateFor).mockReturnValue(createFreshGameState(["away", "home"]));
  vi.mocked(useCustomTeams).mockReturnValue(readOnlyTeams(available));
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
  expect(screen.getByText("Beta · Subject to change")).toBeVisible();
  expect(screen.getByRole("button", { name: "Enter bullpen" })).toHaveAccessibleDescription(
    "Beta · Subject to change",
  );
  const pitcher = teams[1]!.roster.pitchers.at(-1)!;
  const hitter = teams[0]!.roster.lineup[2]!;
  fireEvent.click(screen.getByText("Choose second team"));
  fireEvent.click(screen.getByText("Choose last pitcher"));
  fireEvent.change(screen.getByLabelText("Hitter’s team"), { target: { value: teams[0]!.id } });
  fireEvent.click(screen.getByText("Choose third hitter"));
  fireEvent.click(screen.getByText(/^Pitcher ·/));
  expect(screen.getByText("Choose last pitcher")).toBeVisible();
  const enter = () => fireEvent.click(screen.getByText("Enter bullpen"));
  vi.mocked(stateFor).mockClear();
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

it("explains unsupported graphics before entering the bullpen", () => {
  vi.mocked(broadcastSupport).mockReturnValueOnce("WebGL 2 is unavailable.");
  open(teams);
  expect(screen.getByRole("alert")).toHaveTextContent("WebGL 2 is unavailable.");
  expect(screen.getByText("Enter bullpen")).toBeDisabled();
});
