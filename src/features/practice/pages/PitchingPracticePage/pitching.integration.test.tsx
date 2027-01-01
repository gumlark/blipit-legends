import "fake-indexeddb/auto";

import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { theme } from "@shared/theme";
import { sendEvent } from "@shared/utils/analytics";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import { makeTeam, rosterOf } from "@test/helpers/customTeams";

import { stateFor } from "../../utils/matchup";
import PitchingPracticePage from ".";

const cancelMotion = vi.hoisted(() => vi.fn());
vi.mock("./PitchPause", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./PitchPause")>()),
  PitchPause: ({ leave }: { leave: () => void }) => (
    <button onClick={leave}>Choose another player</button>
  ),
}));
vi.mock("./useDelivery", () => ({
  useDelivery: () => ({
    phase: "ready",
    ratio: 1,
    set: vi.fn(),
    cancel: cancelMotion,
    cue: cancelMotion,
    play: (_pitch: unknown, done: () => void) => done(),
  }),
}));
vi.mock("@blipit/broadcast/components/BroadcastGate/useSavedLooks", () => ({
  useSavedLooks: () => ({}),
}));
vi.mock("@shared/hooks/useMediaQuery", () => ({ useMediaQuery: () => true }));
vi.mock("@blipit/broadcast/support", () => ({
  canRun3D: () => false,
  broadcastSupport: () => null,
}));
vi.mock("@shared/hooks/useCustomTeams", () => ({ useCustomTeams: vi.fn() }));
vi.mock("@shared/utils/analytics", async (load) => ({
  ...(await load<object>()),
  sendEvent: vi.fn(),
}));

it("throws from a custom roster, keeps the hitter optional and reports only new counts", async () => {
  const teams = ["ct_a", "ct_b"].map((id) => makeTeam({ id, name: id, roster: rosterOf(id) }));
  // Older saved pitchers predate the hand field. They still get the game's fallback.
  Reflect.deleteProperty(teams[1]!.roster.pitchers.at(-1)!, "handedness");
  const before = JSON.stringify(teams);
  const pitcherId = teams[1]!.roster.pitchers.at(-1)!.id;
  const state = stateFor({
    team: teams[1]!,
    battingTeam: teams[0]!,
    batterId: teams[0]!.roster.lineup[0]!.id,
    pitcherId,
  });
  expect(state.rosterPitchers[1][0]).toBe(pitcherId);
  vi.mocked(useCustomTeams).mockReturnValue({ teams, loading: false, failed: false } as ReturnType<
    typeof useCustomTeams
  >);
  const view = render(
    <ThemeProvider theme={theme}>
      <MemoryRouter>
        <PitchingPracticePage />
      </MemoryRouter>
    </ThemeProvider>,
  );
  fireEvent.change(screen.getByTestId("practice-team"), { target: { value: "ct_b" } });
  fireEvent.click(screen.getAllByTestId("player-choice").at(-1)!);
  fireEvent.change(screen.getByLabelText("Hitter’s team"), { target: { value: "ct_a" } });
  const start = () => fireEvent.click(screen.getByText("Enter bullpen"));
  start();
  const zone = await screen.findByRole("application");
  expect(zone).toHaveFocus();
  expect(screen.getByText(/In the box/)).toHaveTextContent(teams[0]!.roster.lineup[0]!.name);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    teams[1]!.roster.pitchers.at(-1)!.name,
  );
  fireEvent.keyDown(zone, { key: " " });
  fireEvent.blur(zone);
  fireEvent.keyUp(zone, { key: " " });
  expect(screen.getByText(/Pitch 1 of 3/)).toBeVisible();
  fireEvent.keyDown(zone, { key: "ArrowLeft" });
  fireEvent.keyDown(zone, { key: " " });
  fireEvent.keyUp(zone, { key: " " });
  expect(screen.getByText(/Pitch 2 of 3/)).toBeVisible();
  fireEvent(window, new Event("pagehide"));
  fireEvent.keyDown(zone, { key: "Enter" });
  fireEvent.keyDown(zone, { key: "Enter" });
  expect(screen.queryByText("Skip lesson")).toBeNull();
  fireEvent.click(screen.getByText("Pause"));
  fireEvent.click(screen.getByText("Choose another player"));
  const events = vi.mocked(sendEvent).mock.calls;
  expect(events.filter(([name]) => name === "practice_controls")).toEqual([
    ["practice_controls", { mode: "pitching", control: "keyboard", side: "right" }],
  ]);
  expect(events.filter(([name]) => name === "practice_played")).toEqual(
    [1, 2].map((pitches) => [
      "practice_played",
      {
        mode: "pitching",
        speed: "real",
        pitches,
        swings: 0,
        contacts: 0,
        seconds: expect.any(Number),
      },
    ]),
  );
  expect(events).toContainEqual(["practice_opened", { mode: "pitching" }]);
  expect(events.some(([name]) => name === "game_started")).toBe(false);
  fireEvent.change(screen.getByLabelText("Hitter’s team"), { target: { value: "" } });
  start();
  await screen.findByRole("application");
  expect(screen.queryByText(/In the box/)).toBeNull();
  expect(screen.queryByText("Skip lesson")).toBeNull();
  view.unmount();
  expect(JSON.stringify(teams)).toBe(before);
});
