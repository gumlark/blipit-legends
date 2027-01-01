import * as React from "react";

import { Director } from "@blipit/broadcast/classic";
import type { Pacing } from "@blipit/scene3d/timeline/types";
import {
  type GameAction,
  GameContext,
  type PlayEvent,
  type State,
} from "@feat/gameplay/context/index";
import { derivePlayEvent, type StealEvent } from "@feat/gameplay/context/playEvents";
import reducerFactory from "@feat/gameplay/context/reducer";
import { theme } from "@shared/theme";
import { act, render, renderHook, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import { makeMatchupState } from "@test/helpers/broadcast";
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

/** A play as the reducer tells it, before it is given a recording. */
function playOf(before: State, action: GameAction, seq: number) {
  const after = reducerFactory(() => {})(before, action);
  return { after, event: derivePlayEvent(before, action, after, seq)! };
}

function openingPitch() {
  const pitch = playOf(makeMatchupState(), { type: "foul" }, 1).event;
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

/** A pitch taken for a ball, and the steal of second that came of the same delivery. */
function splitSteal() {
  const fresh = makeMatchupState();
  const onFirst: State = {
    ...fresh,
    batterIndex: [1, 0],
    baseLayout: [1, 0, 0],
    baseRunnerIds: [fresh.lineupOrder[0][0], null, null],
  };
  const pitch = playOf(onFirst, { type: "wait", payload: { strategy: "patient" } }, 1);
  const go = { type: "steal_attempt", payload: { base: 0, successPct: 100 } };
  return { pitch: pitch.event, steal: playOf(pitch.after, go, 2).event as StealEvent };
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
