import { createFreshGameState } from "@feat/gameplay/context/initialState";
import type { PracticeGame } from "@feat/gameplay/engineAdapter/practice";
import { theme } from "@shared/theme";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { beforeEach, expect, it, vi } from "vitest";

import { makePlayer } from "@test/helpers/customTeams";
import { middlePitch } from "@test/helpers/pitchingPractice";

import { PracticeReport } from "../../utils/practiceReport";
import Bullpen from "./Bullpen";
import { usePitchReport } from "./usePitchReport";

// A fresh lesson for each mount. The integration test uses the browser's actual storage.
vi.mock("usehooks-ts", async (load) => {
  const { useState } = await import("react");
  const useLocalStorage: typeof import("usehooks-ts").useLocalStorage = <T,>(
    _key: string,
    initial: T | (() => T),
  ) => {
    const [value, setValue] = useState<T>(initial);
    return [value, setValue, () => setValue(initial)];
  };
  return {
    ...(await load<typeof import("usehooks-ts")>()),
    useLocalStorage,
    useMediaQuery: vi.fn<typeof import("usehooks-ts").useMediaQuery>(() => false),
  };
});

const cancelMotion = vi.hoisted(() => vi.fn());
vi.mock("./useDelivery", async () => {
  const { instantDelivery } = await import("@test/helpers/pitchingPractice");
  return { useDelivery: instantDelivery(cancelMotion) };
});
vi.mock("@shared/utils/analytics", () => ({
  sendEvent: vi.fn<typeof import("@shared/utils/analytics").sendEvent>(),
}));
vi.mock("../../utils/practiceReport");
vi.mock("./usePitchReport", () => ({ usePitchReport: vi.fn<typeof usePitchReport>() }));
vi.mock("./PitchPause", async (load) => ({
  ...(await load<typeof import("./PitchPause")>()),
  PitchPause: ({
    chart,
    update,
    resume,
  }: Parameters<typeof import("./PitchPause").PitchPause>[0]) => (
    <>
      <button onClick={chart}>Drills &amp; chart</button>
      <button
        onClick={() => {
          update({ buttons: true });
          resume();
        }}
      >
        Show buttons
      </button>
    </>
  ),
}));
vi.mock("./Lane", () => ({
  default: ({ goal }: Parameters<typeof import("./Lane").default>[0]) => (
    <circle data-testid="target" cx={goal.x} r={goal.radius} />
  ),
}));

let report: PracticeReport;
beforeEach(() => {
  report = new PracticeReport("pitching", "real");
  vi.mocked(usePitchReport).mockReturnValue({ current: report });
});

it("limits choices to the arsenal, rewards actual hits and cancels interrupted input", () => {
  const pitch = vi.fn<PracticeGame["pitch"]>((_number, call) => middlePitch(call.kind));
  const view = createFreshGameState(["away", "home"]);
  view.lineupOrder[0] = ["batter"];
  view.playerOverrides[0].batter = { physical: { heightCm: 183 } };
  view.handednessByTeam[0] = { batter: "S" };
  const game: PracticeGame = { pitcher: "pitcher", kinds: ["sinker", "curveball"], pitch, view };
  const hitter = makePlayer({ id: "batter", name: "Switch", handedness: "S" });
  const pitcher = makePlayer({ id: "pitcher", name: "Pitcher", role: "pitcher" });
  const leave = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <Bullpen saved={{}} game={game} pitcher={pitcher} hitter={hitter} leave={leave} />
    </ThemeProvider>,
  );
  const zone = screen.getByRole("application");
  expect(screen.queryByRole("navigation", { name: "Repertoire" })).toBeNull();
  fireEvent.keyDown(zone, { key: "p" });
  fireEvent.click(screen.getByText("Show buttons"));
  const keys = within(screen.getByRole("navigation", { name: "Repertoire" })).getAllByRole(
    "button",
  );
  expect(keys.map((b) => b.textContent)).toEqual(["1 sinker", "2 curveball"]);
  fireEvent.click(screen.getByText("Skip lesson"));
  expect(screen.queryByText("Skip lesson")).toBeNull();
  fireEvent.keyDown(zone, { key: "2" });
  expect(screen.getByText(/Selected curveball/)).toHaveAttribute("aria-live", "polite");
  fireEvent.keyDown(zone, { key: "ArrowRight" });
  fireEvent.keyDown(zone, { key: " " });
  fireEvent.keyDown(zone, { key: "Escape" });
  fireEvent.keyUp(zone, { key: " " });
  expect(pitch).not.toHaveBeenCalled();
  fireEvent.keyDown(zone, { key: "Enter" });
  expect(pitch).toHaveBeenCalledWith(1, { kind: "curveball", target: { x: -0.1, y: 0 } });
  expect(screen.getByTestId("target")).toHaveAttribute("r", "0.5");
  expect(screen.getByRole("status")).toHaveTextContent("Target hit");
  for (let i = 0; i < 4; i++) fireEvent.keyDown(zone, { key: "ArrowUp" });
  for (let i = 0; i < 3; i++) fireEvent.keyDown(zone, { key: "ArrowRight" });
  fireEvent.keyDown(zone, { key: "Enter" });
  expect(screen.getByRole("status")).toHaveTextContent(
    /Good aim.*Pitch finished low.*Pitcher variation/,
  );
  expect(screen.getByText("Aim 2/2 · Target hits 1/2")).toBeVisible();
  expect(screen.getByTestId("target")).toHaveAttribute("r", "0.5");
  expect(report.pitched).toHaveBeenCalledTimes(2);
  pitch.mockImplementation(() => {
    throw Error("interrupted");
  });
  fireEvent.keyDown(zone, { key: "Enter" });
  expect(screen.getByRole("status")).toHaveTextContent("Couldn’t throw");
  fireEvent.click(screen.getByRole("button", { name: "Players" }));
  expect(leave).toHaveBeenCalledOnce();
  expect(report.pitched).toHaveBeenCalledTimes(2);
});

vi.mock("./Session", () => ({
  Session: ({ start }: Parameters<typeof import("./Session").Session>[0]) => (
    <button onClick={() => start("Low and away")}>Low and away</button>
  ),
}));
it("aims away from the practice hitter when an older roster has no batting side", () => {
  // The lineup copy bats left while the original ID would bat right.
  const view = createFreshGameState(["away", "home"]);
  view.lineupOrder[0] = ["legacy~2"];
  view.playerOverrides[0]["legacy~2"] = { physical: { heightCm: 183 } };
  const hitter = makePlayer({ id: "legacy", name: "Legacy" });
  Reflect.deleteProperty(hitter, "handedness");
  const game: PracticeGame = {
    pitcher: "pitcher",
    kinds: ["sinker"],
    pitch: vi.fn<PracticeGame["pitch"]>(),
    view,
  };
  render(
    <ThemeProvider theme={theme}>
      <Bullpen
        saved={{}}
        game={game}
        pitcher={makePlayer({ id: "pitcher", name: "Pitcher", role: "pitcher" })}
        hitter={hitter}
        leave={vi.fn()}
      />
    </ThemeProvider>,
  );
  expect(screen.getByText("Skip lesson")).toBeVisible();
  fireEvent.click(screen.getByText("Pause"));
  fireEvent.click(screen.getByText("Drills & chart"));
  fireEvent.click(screen.getByText("Low and away"));
  expect(screen.getByTestId("target")).toHaveAttribute("cx", "0.56");
});
