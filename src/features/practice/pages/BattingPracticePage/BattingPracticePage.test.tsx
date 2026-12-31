import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeTeam, rosterOf } from "@test/helpers/customTeams";

import BattingPracticePage from ".";

const sendEvent = vi.hoisted(() => vi.fn());
vi.mock("@shared/utils/analytics", async (load) => ({ ...(await load<object>()), sendEvent }));
vi.mock("@shared/hooks/useCustomTeams", () => ({ useCustomTeams: vi.fn() }));
vi.mock("@blipit/broadcast/support", () => ({
  broadcastSupport: () => null,
  canRun3D: () => true,
}));
// What happens on the field is for BattingPracticePage.integration.test.tsx.
vi.mock("../../hooks/usePractice", () => ({ usePractice: vi.fn() }));
vi.mock("../../components/BattingStage", () => ({ default: () => null }));
vi.mock("@blipit/broadcast/components/UniformModel", () => ({
  default: ({ label, players }: { label: string; players: object[] }) => (
    <p data-testid="batter-in-3d" data-player={JSON.stringify(players)}>
      {label}
    </p>
  ),
}));
vi.mock("@blipit/broadcast/components/BroadcastGate/useSavedLooks", () => {
  const looks = {};
  return { useSavedLooks: () => looks };
});

const teams = [
  makeTeam({ id: "ct_a", name: "Aces", city: "Alden", roster: rosterOf("ct_a") }),
  makeTeam({ id: "ct_b", name: "Bees", city: "Barton", roster: rosterOf("ct_b") }),
];
const haveTeams = (patch: object = {}) =>
  vi.mocked(useCustomTeams).mockReturnValue({ teams, loading: false, failed: false, ...patch } as never); // prettier-ignore

const open = () =>
  render(
    <RouterProvider
      router={createMemoryRouter(
        [
          { path: "/practice/batting", element: <BattingPracticePage /> },
          { path: "*", element: <p>elsewhere</p> },
        ],
        { initialEntries: ["/practice/batting"] },
      )}
    />,
  );

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  haveTeams();
});

describe("choosing the players", () => {
  it("takes one team and its batter and remembers them", () => {
    open();
    const everybody = () => within(screen.getByTestId("player-side")).getAllByRole("button");
    fireEvent.click(everybody()[3]!);
    const { id, name, batting } = teams[0]!.roster.lineup[3]!;
    expect(screen.getByTestId("batter-in-3d")).toHaveTextContent(`${name} with a bat`);
    expect(everybody()[3]).toHaveAttribute("aria-current", "true");
    expect(screen.getByTestId("batter-stage")).toHaveTextContent(
      /bats (right|left|both ways), throws (right|left)/,
    );
    expect(screen.getByTestId("practice-ratings")).toHaveTextContent(
      `Contact ${batting!.contact}Power ${batting!.power}`,
    );
    fireEvent.change(screen.getByTestId("practice-level"), { target: { value: "3" } });
    fireEvent.change(screen.getByTestId("practice-climbs"), { target: { value: "stay" } });
    fireEvent.change(screen.getByTestId("practice-throws"), { target: { value: "L" } });
    const saved = JSON.parse(localStorage.getItem("battingPractice")!);
    expect(saved).toMatchObject({
      picked: { teamId: "ct_a", batterId: id },
      ...{ level: 3, climbs: false, throws: "L" },
    });
    fireEvent.change(screen.getByTestId("practice-team"), { target: { value: "ct_b" } });
    expect(everybody()[0]).toHaveAttribute("aria-current", "true");
    expect(screen.getByTestId("batter-in-3d").dataset.player).toContain('"ct_b:');
  });

  it("goes through the batters with the arrows, round to the first again", () => {
    open();
    const { lineup, bench } = teams[0]!.roster;
    const names = [...lineup, ...(bench ?? [])].map(({ name }) => name);
    const said = () => screen.getByRole("status").textContent;
    // Nothing is read out before somebody else is chosen.
    expect(said()).toBe("");
    fireEvent.click(screen.getByRole("button", { name: `Next: ${names[1]}` }));
    expect(said()).toContain(names[1]);
    fireEvent.click(screen.getByRole("button", { name: `Previous: ${names[0]}` }));
    fireEvent.click(screen.getByRole("button", { name: `Previous: ${names.at(-1)}` }));
    expect(said()).toContain(names.at(-1));
    expect(said()).toContain(`${names.length} of ${names.length}`);
    fireEvent.click(screen.getByRole("button", { name: `Next: ${names[0]}` }));
    expect(screen.getByTestId("batter-in-3d")).toHaveTextContent(names[0]!);
    expect(sendEvent).toHaveBeenCalledExactlyOnceWith("player_chosen", {
      where: "practice",
      how: "arrow",
    });
  });

  it("points to the teams when none can play, and says when they can't be read", () => {
    haveTeams({ teams: [makeTeam({ roster: { ...rosterOf("x"), pitchers: [] } })] });
    open();
    expect(screen.queryByTestId("start-practice")).not.toBeInTheDocument();
    cleanup();
    haveTeams({ teams: [makeTeam({ roster: rosterOf("y", 13, 8) })] });
    open();
    expect(screen.queryByTestId("start-practice")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Manage teams" }));
    expect(screen.getByText("elsewhere")).toBeInTheDocument();
    haveTeams({ teams: [], failed: true });
    open();
    expect(screen.getByTestId("could-not-read")).toBeInTheDocument();
  });
});
