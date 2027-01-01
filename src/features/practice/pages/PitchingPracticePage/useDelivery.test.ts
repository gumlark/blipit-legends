import { useLastingScene } from "@blipit/broadcast/hooks/useLastingScene";
import type { PracticeGame, PracticePitch } from "@feat/gameplay/engineAdapter/practice";
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useDelivery } from "./useDelivery";

vi.mock("./useBullpenSound", () => ({ useBullpenSound: () => sound }));
const sound = vi.hoisted(() => ({ current: { prepareSounds: vi.fn(), playSound: vi.fn() } }));
vi.mock("@blipit/broadcast/hooks/useLastingScene", () => ({ useLastingScene: vi.fn() }));
vi.mock("@blipit/broadcast/components/settings", () => ({
  useBroadcastSettings: () => [{ motion: "normal", quality: "auto" }],
}));
vi.mock("@blipit/broadcast/renderer/scene/dirt", () => ({ Laundry: class {} }));
vi.mock("@blipit/broadcast/renderer/scene/teamLooks", () => ({ teamLooks: () => [] }));
vi.mock("./delivery", () => ({
  delivery: () => ({
    script: {
      cues: [
        { kind: "sound", t: 0.25, sound: "pitch_hiss" },
        { kind: "sound", t: 0.39, sound: "glove_pop" },
      ],
    },
    release: 0.25,
    end: 0.5,
  }),
  framing: () => ({ ratio: 1, view: (_: HTMLCanvasElement, windup: boolean) => ({ windup }) }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  sound.current.playSound.mockClear();
  vi.restoreAllMocks();
});

function open(reduce: boolean) {
  const canvas = document.createElement("canvas");
  Object.defineProperties(canvas, { clientWidth: { value: 640 }, clientHeight: { value: 480 } });
  const scene = {
    stats: () => ({ quality: "low" }),
    drawingSize: () => null,
    resize: vi.fn(),
    prepare: vi.fn(),
    render: vi.fn(),
    measure: vi.fn(),
  };
  vi.mocked(useLastingScene).mockReturnValue({
    status: { phase: "ready", canvas, scene },
  } as unknown as ReturnType<typeof useLastingScene>);
  const disconnect = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn();
      disconnect = disconnect;
    },
  );
  let callback: FrameRequestCallback;
  let now = performance.now();
  vi.stubGlobal("requestAnimationFrame", (next: FrameRequestCallback) => {
    callback = next;
    return 1;
  });
  const frame = () =>
    act(() => {
      now += 110;
      callback(now);
    });
  const game = {
    kinds: ["slider"],
    pitch: vi.fn(),
    view: { teams: ["away", "home"] },
  } as unknown as PracticeGame;
  const options = { game, saved: { home: {} }, hitter: true, height: 183, reduce };
  const { result, unmount, rerender } = renderHook(
    (paused: boolean) => useDelivery({ ...options, paused }),
    { initialProps: false },
  );
  const done = vi.fn();
  const pitch = () => act(() => result.current.play({} as PracticePitch, done));
  return { scene, result, frame, pitch, done, unmount, disconnect, rerender };
}

it("waits for the live canvas and the catch before unlocking the next throw", () => {
  const { scene, result, frame, pitch, done, unmount, disconnect } = open(false);
  expect(scene.resize).toHaveBeenCalledWith(640, 480);
  scene.prepare.mockReturnValueOnce(true);
  frame();
  expect(result.current.phase).toBe("loading");
  frame();
  frame();
  expect(scene.render).toHaveBeenCalled();
  pitch();
  frame();
  expect(result.current.phase).toBe("windup");
  frame();
  frame();
  expect(result.current.phase).toBe("flight");
  expect(done).not.toHaveBeenCalled();
  frame();
  frame();
  frame();
  expect(done).toHaveBeenCalledOnce();
  expect(result.current.phase).toBe("ready");
  unmount();
  expect(disconnect).toHaveBeenCalledOnce();
});

it("recovers a failed draw and skips the camera cut for reduced motion", () => {
  const { scene, result, frame, pitch, done } = open(true);
  scene.render.mockImplementationOnce(() => {
    throw Error("graphics unavailable");
  });
  frame();
  expect(result.current.phase).toBe("failed");
  act(() => result.current.again());
  frame();
  expect(result.current.phase).toBe("ready");
  pitch();
  frame();
  expect(result.current.phase).toBe("flight");
  frame();
  frame();
  expect(done).toHaveBeenCalledOnce();
  expect(scene.render.mock.calls.every(([shot]) => !shot.view.windup)).toBe(true);
});

it("suspends the throw while hidden and plays release and catch once on return", () => {
  const { frame, scene, result, pitch, done } = open(false);
  frame();
  act(() => result.current.set());
  frame();
  act(() => result.current.cancel());
  pitch();
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  const before = scene.render.mock.calls.length;
  for (let i = 0; i < 8; i++) frame();
  expect(scene.render.mock.calls).toHaveLength(before);
  expect(done).not.toHaveBeenCalled();
  hidden.mockReturnValue(false);
  for (let i = 0; i < 8; i++) frame();
  expect(sound.current.playSound.mock.calls.map(([name]) => name)).toEqual([
    "pitch_hiss",
    "glove_pop",
  ]);
  expect(done).toHaveBeenCalledOnce();
  expect(scene.render.mock.calls.at(-1)![0].time).toBe(0);
});

it("resumes an in-flight pitch once without counting time in the pause menu", () => {
  const { result, frame, pitch, done, rerender, disconnect } = open(true);
  frame();
  pitch();
  frame();
  expect(result.current.phase).toBe("flight");
  rerender(true);
  expect(disconnect).toHaveBeenCalledOnce();
  expect(done).not.toHaveBeenCalled();
  rerender(false);
  for (let n = 0; n < 6; n++) frame();
  expect(result.current.phase).toBe("ready");
  expect(done).toHaveBeenCalledOnce();
});
