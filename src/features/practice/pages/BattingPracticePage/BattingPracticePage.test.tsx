import "fake-indexeddb/auto";

import { useBroadcastScene } from "@blipit/broadcast/hooks/useBroadcastScene";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { theme } from "@shared/theme";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { ThemeProvider } from "styled-components";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeTeam, rosterOf } from "@test/helpers/customTeams";

import BattingPracticePage from ".";

const sendEvent = vi.hoisted(() => vi.fn());
const playSound = vi.hoisted(() => vi.fn());
vi.mock("@shared/utils/analytics", async (load) => ({ ...(await load<object>()), sendEvent }));
vi.mock("@shared/hooks/useCustomTeams", () => ({ useCustomTeams: vi.fn() }));
vi.mock("@blipit/broadcast/support", () => ({ broadcastSupport: () => null }));
vi.mock("@blipit/broadcast/components/BroadcastGate/useSavedLooks", () => {
  const looks = {};
  return { useSavedLooks: () => looks };
});
vi.mock("@blipit/broadcast/hooks/useBroadcastScene", () => ({ useBroadcastScene: vi.fn() }));
vi.mock("@blipit/broadcast/audio", () => ({
  createStadiumAudio: () => ({
    ...{ playSound, unlock: vi.fn(), dispose: vi.fn(), setVolume: vi.fn() },
    ...{ setExcitement: vi.fn(), setPaused: vi.fn() },
  }),
}));

const scene = {
  prepare: vi.fn(() => false),
  measure: vi.fn(),
  render: vi.fn(),
  resize: vi.fn(),
  setUpPractice: vi.fn(),
  whereIs: ([x, y]: number[]) => [0.5 + x! / 4, 1 - y! / 4],
};
const teams = [
  makeTeam({ id: "ct_a", name: "Aces", city: "Alden", roster: rosterOf("ct_a") }),
  makeTeam({ id: "ct_b", name: "Bees", city: "Barton", roster: rosterOf("ct_b") }),
];
const haveTeams = (patch: object = {}) =>
  vi.mocked(useCustomTeams).mockReturnValue({ teams, loading: false, failed: false, ...patch } as never); // prettier-ignore

/** Frames are drawn by hand, so that no test waits for a pitch. */
let frames: FrameRequestCallback[] = [];
let clock = 0;
const play = (seconds: number) =>
  act(() => {
    for (const end = clock + seconds * 1000; clock < end; ) {
      clock += 50;
      frames.splice(0).forEach((frame) => frame(clock));
    }
  });
const tally = () => screen.getByTestId("practice-tally").textContent;

const open = () => {
  const router = createMemoryRouter(
    [
      { path: "/practice/batting", element: <BattingPracticePage /> },
      { path: "*", element: <p>elsewhere</p> },
    ],
    { initialEntries: ["/practice/batting"] },
  );
  render(
    <ThemeProvider theme={theme}>
      <RouterProvider router={router} />
    </ThemeProvider>,
  );
};
const start = async () => {
  open();
  fireEvent.click(screen.getByTestId("start-practice"));
  await screen.findByTestId("batting-stage", {}, { timeout: 10_000 });
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  frames = [];
  clock = performance.now();
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal("cancelAnimationFrame", () => (frames = []));
  haveTeams();
  const ready = { phase: "ready", scene, canvas: document.createElement("canvas") } as never;
  vi.mocked(useBroadcastScene).mockReturnValue(ready);
});

describe("choosing the players", () => {
  it("takes any two and remembers them", () => {
    open();
    const batters = screen.getByTestId<HTMLSelectElement>("practice-batter");
    fireEvent.change(batters, { target: { value: batters.options[3]!.value } });
    fireEvent.change(screen.getByTestId("practice-pitcher-team"), { target: { value: "ct_a" } });
    const { picked } = JSON.parse(localStorage.getItem("battingPractice")!);
    expect(picked).toMatchObject({
      battingId: "ct_a",
      batterId: batters.options[3]!.value,
      pitchingId: "ct_a",
    });
  });

  it("closes the note about real games for good", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Close this note" }));
    expect(screen.queryByTestId("practice-coming-soon")).not.toBeInTheDocument();
    expect(localStorage.getItem("practiceComingSoonClosed")).toBe("true");
  });

  it("points to the teams when none can play, and says when they can't be read", () => {
    haveTeams({ teams: [makeTeam({ roster: { ...rosterOf("x"), pitchers: [] } })] });
    open();
    expect(screen.queryByTestId("start-practice")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Manage teams" }));
    expect(screen.getByText("elsewhere")).toBeInTheDocument();
    haveTeams({ teams: [], failed: true });
    open();
    expect(screen.getByTestId("could-not-read")).toBeInTheDocument();
  });
});

describe("batting", () => {
  it("teaches three pitches first, which can be skipped", async () => {
    await start();
    expect(screen.getByTestId("practice-lesson")).toHaveTextContent("Watch this one go by");
    fireEvent.click(screen.getByRole("button", { name: "Skip the lesson" }));
    expect(screen.queryByTestId("practice-lesson")).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("battingPractice")!).taught).toBe(true);
  });

  it("swings with the button or Space, counts it, and throws the next pitch", async () => {
    await start();
    play(2.2);
    fireEvent.pointerDown(screen.getByTestId("swing-button"), { button: 0, pointerType: "touch" });
    play(0.6);
    expect(tally()).toMatch(/of 1 hit/);
    expect(screen.getByTestId("practice-result")).toHaveTextContent(/early|late|on time/i);
    expect(sendEvent).toHaveBeenCalledWith("practice_controls", {
      ...{ mode: "batting", control: "touch", side: "right" },
    });
    play(4);
    expect(screen.getByTestId("practice-result")).toBeEmptyDOMElement();
    fireEvent.keyDown(window, { code: "ArrowUp" });
    play(1.4);
    for (let i = 0; i < 40 && /of 1 /.test(tally()!); i++) {
      fireEvent.keyDown(window, { code: "Space" });
      play(0.2);
    }
    fireEvent.keyUp(window, { code: "ArrowUp" });
    expect(tally()).toMatch(/of 2 hit/);
    expect(scene.setUpPractice).toHaveBeenCalled();
  });

  it("swaps the sides of the controls and remembers it", async () => {
    await start();
    fireEvent.click(screen.getByTestId("swap-sides"));
    expect(localStorage.getItem("practiceSwappedSides")).toBe("true");
    const controls = screen.getByTestId("swing-button").parentElement!;
    expect(getComputedStyle(controls).flexDirection).toBe("row-reverse");
  });

  it("stands still while paused, and goes on", async () => {
    await start();
    fireEvent.keyDown(window, { code: "KeyP" });
    const drawn = () => scene.render.mock.lastCall as unknown as [{ time: number }];
    play(0.2);
    const { time } = drawn()[0];
    play(1);
    expect(drawn()[0].time).toBe(time);
    fireEvent.click(screen.getByRole("button", { name: "Go on" }));
    play(0.5);
    expect(drawn()[0].time).toBeGreaterThan(time);
  });

  it("changes which pitches come and how to swing, without swinging", async () => {
    await start();
    play(2.2);
    const choices = within(screen.getByRole("group", { name: "Choices for batting" }));
    fireEvent.pointerDown(choices.getByRole("button", { name: "Fastballs" }), { button: 0 });
    fireEvent.click(choices.getByRole("button", { name: "Fastballs" }));
    fireEvent.click(choices.getByRole("button", { name: "Lift" }));
    expect(choices.getByRole("button", { name: "Fastballs" })).toHaveAttribute("aria-pressed", "true"); // prettier-ignore
    expect(choices.getByRole("button", { name: "Lift" })).toHaveAttribute("aria-pressed", "true");
    play(3);
    expect(tally()).toMatch(/0 of 0/);
  });

  it("reports what was played on the way back to the players", async () => {
    await start();
    play(6);
    fireEvent.click(screen.getByTestId("practice-leave"));
    await waitFor(() => expect(screen.getByTestId("start-practice")).toBeInTheDocument());
    expect(sendEvent).toHaveBeenCalledWith(
      "practice_played",
      expect.objectContaining({ mode: "batting", pitches: 1, swings: 0, speed: "slow" }),
    );
  });

  it("says why when there is no 3D picture", async () => {
    const failed = { phase: "failed", reason: "It could not be loaded." } as never;
    vi.mocked(useBroadcastScene).mockReturnValue(failed);
    open();
    fireEvent.click(screen.getByTestId("start-practice"));
    expect(await screen.findByText(/It could not be loaded/)).toBeInTheDocument();
  });
});
