import * as React from "react";

import { Director } from "@blipit/broadcast/classic";
import type { Pacing } from "@blipit/scene3d/timeline/types";
import { GameContext, type PlayEvent } from "@feat/gameplay/context/index";
import { DEFAULT_MANAGER_DECISION_VALUES } from "@feat/gameplay/context/managerDecisionValues";
import { theme } from "@shared/theme";
import { act, render, renderHook, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import { makeEngineTeams, startEngineGame } from "@test/helpers/engine";
import { makeContextValue } from "@test/testHelpers";

import { useFieldScreen } from "./LiveField";
import { project } from "./project";

interface Options {
  director: Director;
  enabled?: boolean;
  reduced?: boolean;
  pacing?: Pacing;
}

function mount(director: Director, event: PlayEvent) {
  const game = makeContextValue(event.after);
  const hook = renderHook(
    ({ director, enabled = true, reduced = false, pacing = "realistic" }: Options) =>
      useFieldScreen(director, enabled, reduced, pacing),
    { initialProps: { director } },
  );
  const field = () => (
    <ThemeProvider theme={theme}>
      <GameContext.Provider value={game}>{hook.result.current.field}</GameContext.Provider>
    </ThemeProvider>
  );
  const view = render(field());
  return {
    update: (options: Partial<Options>) => {
      hook.rerender({ director, ...options });
      view.rerender(field());
    },
    tick: () => act(() => hook.result.current.onFieldFrame?.()),
    callback: () => hook.result.current.onFieldFrame,
  };
}

const ball = () => screen.getByTestId("field-view").querySelector('[data-marker="ball"]');
const playing = () => screen.queryByRole("img", { name: /Bases at the start of the play/ });

function openingPitch() {
  const game = startEngineGame(37);
  game.pitch();
  const pitch = game.events().find((event) => event.kind === "pitch")!;
  const director = new Director("realistic");
  director.enqueue([pitch]);
  return { director, pitch };
}

it("samples the stage's pitch without advancing it, including a replay while paused", () => {
  const { director, pitch } = openingPitch();
  const { script } = director.frame()!;
  const flight = script.ball.find((part) => part.kind === "flight")!;
  const time = (flight.t0 + flight.t1) / 2;
  for (let left = time; left > 0; left -= 1) director.advance(Math.min(left, 1));
  const { tick } = mount(director, pitch);
  const [x, , z] = project(director.frame()!).ball!;
  expect(ball()).toHaveAttribute("transform", `translate(${x} ${z})`);
  expect(playing()).toBeInTheDocument();
  tick();
  expect(director.frame()!.time).toBeCloseTo(time);
  expect(director.snapshot().revealed).toBeNull();

  act(() => {
    director.setPaused(true);
    director.skip();
  });
  expect(ball()).toBeNull();
  expect(playing()).toBeNull();
  act(() => director.startReplay());
  expect(playing()).toBeInTheDocument();
  const before = director.frame()!.time;
  act(() => director.advance(0.05));
  tick();
  expect(director.frame()!.time).toBeCloseTo(before + 0.025);
  expect(director.snapshot().revealed).toBe(pitch);
  act(() => director.endReplay());
  expect(playing()).toBeNull();
});

it("drops a stale picture on restore and stops sampling for audio, reduced motion and Instant", () => {
  const { director, pitch } = openingPitch();
  const { update, callback } = mount(director, pitch);
  expect(playing()).toBeInTheDocument();
  update({ enabled: false });
  expect(screen.queryByTestId("field-view")).toBeNull();
  expect(callback()).toBeUndefined();
  update({ reduced: true });
  expect(playing()).toBeNull();
  expect(callback()).toBeTypeOf("function");
  update({});
  expect(playing()).toBeInTheDocument();
  update({ director: new Director("realistic") });
  expect(playing()).toBeNull();
  act(() => {
    director.setPaused(true);
    director.setPacing("instant");
  });
  update({ pacing: "instant" });
  expect(director.snapshot().settled).toBe(true);
  expect(callback()).toBeTypeOf("function");
  expect(ball()).toBeNull();
});

it.each([
  { pacing: "instant" as const, reduced: false },
  { pacing: "realistic" as const, reduced: true },
])(
  "samples a seeked manual replay with $pacing pacing and reduced=$reduced",
  ({ pacing, reduced }) => {
    const { director, pitch } = openingPitch();
    const { update, tick, callback } = mount(director, pitch);
    act(() => {
      director.advance(5);
      director.setPaused(true);
      director.skip();
      director.setPacing(pacing);
      director.startReplay();
    });
    update({ pacing, reduced });

    const replay = director.replay()!;
    const frame = director.frame()!;
    expect(director.snapshot()).toMatchObject({ replaying: true, clip: { kind: "manual" } });
    expect(frame.replaying).toBe(true);
    const flight = frame.script.ball.find((part) => part.kind === "flight")!;
    const time = (flight.t0 + flight.t1) / 2;
    expect(time).toBeGreaterThanOrEqual(replay.from);
    expect(time).toBeLessThan(replay.to);
    act(() => director.seekReplay((time - replay.from) / (replay.to - replay.from)));
    tick();

    const sampled = project(director.frame()!).ball!;
    expect(callback()).toBeTypeOf("function");
    expect(sampled).toBeDefined();
    expect(playing()).toBeInTheDocument();
    expect(ball()).toHaveAttribute("transform", `translate(${sampled[0]} ${sampled[2]})`);
    expect(director.frame()!.time).toBeCloseTo(time);
    expect(director.snapshot().revealed).toBe(pitch);
  },
);

function splitSteal() {
  // Let the computer send fast runners. Both events come from the same delivery.
  const { playerOverrides, lineupOrder } = makeEngineTeams();
  for (const side of [0, 1] as const)
    for (const id of lineupOrder[side]) playerOverrides[side][id].stats = { speed: 100 };
  const game = startEngineGame(38, { playerOverrides });
  const decisionValues = { ...DEFAULT_MANAGER_DECISION_VALUES, aiStealThreshold: 65 };
  for (let i = 0; i < 100; i++) {
    game.pitch({ decisionValues });
    const pitch = game.events().at(-2);
    const steal = game.events().at(-1);
    if (
      pitch?.kind === "pitch" &&
      steal?.kind === "steal" &&
      steal.before.baseRunnerIds[0] &&
      !steal.before.baseRunnerIds[1]
    )
      return { pitch, steal };
  }
  throw Error("Expected a split steal from first");
}

it("switches from the pitch to its separate steal without revealing the runner's next base", () => {
  const { pitch, steal } = splitSteal();
  const director = new Director("realistic");
  director.enqueue([pitch, steal]);
  const { tick } = mount(director, steal);
  act(() => {
    director.skip();
    director.advance(0.05);
  });
  tick();
  expect(director.frame()!.script.event).toBe(steal);
  expect(director.snapshot().revealed).toBe(pitch);
  expect(playing()).toHaveAccessibleName(/on first/i);
  const runner = project(director.frame()!).actors.find(
    (actor) => actor.playerId === steal.before.baseRunnerIds[0],
  )!;
  const marker = screen
    .getByTestId("field-view")
    .querySelector(`[data-player-id="${runner.playerId}"]`);
  expect(marker).toHaveAttribute("data-x", String(runner.at[0]));
  expect(marker).toHaveAttribute("data-z", String(runner.at[1]));
});

it("keeps moving out of sight only for the pop-out window, which copies it", () => {
  const { director, pitch } = openingPitch();
  const { tick } = mount(director, pitch);
  const flight = director.frame()!.script.ball.find((part) => part.kind === "flight")!;
  const window = vi.fn<() => Element | null>(() => null);
  vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  Object.defineProperty(document, "pictureInPictureElement", { configurable: true, get: window });
  const before = ball()?.getAttribute("transform");
  for (let left = (flight.t0 + flight.t1) / 2; left > 0; left -= 1) {
    act(() => director.advance(Math.min(left, 1)));
  }
  tick();
  expect(ball()?.getAttribute("transform")).toBe(before);
  window.mockReturnValue(document.body);
  tick();
  const [x, , z] = project(director.frame()!).ball!;
  expect(ball()).toHaveAttribute("transform", `translate(${x} ${z})`);
  Reflect.deleteProperty(document, "pictureInPictureElement");
  vi.restoreAllMocks();
});
