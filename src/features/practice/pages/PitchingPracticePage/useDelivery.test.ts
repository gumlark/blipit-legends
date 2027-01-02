import {
  DEFAULT_BROADCAST_SETTINGS,
  useBroadcastSettings,
} from "@blipit/broadcast/components/settings";
import { useLastingScene } from "@blipit/broadcast/hooks/useLastingScene";
import type { BroadcastScene, CameraView } from "@blipit/broadcast/renderer/scene/BroadcastScene";
import { createFreshGameState } from "@feat/gameplay/context/initialState";
import type { PracticeGame } from "@feat/gameplay/engineAdapter/practice";
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { middlePitch, practiceAudio } from "@test/helpers/pitchingPractice";

import { useDelivery } from "./useDelivery";

const sound = { current: practiceAudio() };
vi.mock("./useBullpenSound", (): typeof import("./useBullpenSound") => ({
  useBullpenSound: () => sound,
}));
vi.mock("@blipit/broadcast/hooks/useLastingScene", () => ({
  useLastingScene: vi.fn<typeof useLastingScene>(),
}));
vi.mock("@blipit/broadcast/components/settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@blipit/broadcast/components/settings")>()),
  useBroadcastSettings: vi.fn<typeof useBroadcastSettings>(),
}));
vi.mock("@blipit/broadcast/renderer/scene/dirt");
const camera = vi.hoisted(() => {
  const view: CameraView = { at: [-1, 2, -37], to: [0, 1, 0], fov: 8, shift: -0.08 };
  const read = vi.fn<ReturnType<typeof import("./delivery").framing>["view"]>(() => view);
  return { view, read };
});
vi.mock("./delivery", (): typeof import("./delivery") => ({
  delivery: (pitch) => ({
    script: {
      event: pitch.answer({ swing: false }),
      duration: 0.5,
      revealAt: 0.4,
      significance: 0,
      highlight: [0, 0.5],
      actors: [],
      ball: [],
      spareBalls: [],
      shots: [],
      hit: null,
      cues: [
        { kind: "sound", t: 0.25, sound: "pitch_hiss", at: [0, 1, 0], gain: 1 },
        { kind: "sound", t: 0.39, sound: "glove_pop", at: [0, 1, 0], gain: 1 },
      ],
    },
    release: 0.25,
    end: 0.5,
  }),
  laneBox: "",
  framing: () => ({ ratio: 1, view: camera.read }),
}));

afterEach(() => {
  camera.read.mockClear();
  vi.unstubAllGlobals();
  sound.current.playSound.mockClear();
  vi.restoreAllMocks();
});

function open(reduce: boolean, motion = DEFAULT_BROADCAST_SETTINGS.motion) {
  vi.mocked(useBroadcastSettings).mockReturnValue([
    { ...DEFAULT_BROADCAST_SETTINGS, motion },
    vi.fn(),
  ]);
  const canvas = document.createElement("canvas");
  Object.defineProperties(canvas, { clientWidth: { value: 640 }, clientHeight: { value: 480 } });
  const scene = {
    manualLow: false,
    stats: () => ({ quality: "low" as const, calls: 0, triangles: 0, ratio: 1 }),
    drawingSize: () => null,
    resize: vi.fn<BroadcastScene["resize"]>(),
    prepare: vi.fn<BroadcastScene["prepare"]>().mockReturnValue(false),
    render: vi.fn<BroadcastScene["render"]>(),
    measure: vi.fn<BroadcastScene["measure"]>(),
  };
  // Keep the real GPU renderer out of the unit test. Check each method used by the hook.
  const picture: Pick<BroadcastScene, keyof typeof scene> = scene;
  type Ready = Extract<ReturnType<typeof useLastingScene>["status"], { phase: "ready" }>;
  type Rate = NonNullable<Ready["frameRate"]>;
  const sample = vi.fn<Rate["sample"]>();
  const frameRate: Pick<Rate, "sample" | "read" | "subscribe"> = {
    sample,
    read: () => null,
    subscribe: () => () => {},
  };
  vi.mocked(useLastingScene).mockReturnValue({
    status: {
      phase: "ready",
      canvas,
      scene: picture as BroadcastScene,
      renderer: "webgl",
      frameRate: frameRate as Rate,
    },
    tryAgain: vi.fn(),
    isAway: false,
    wasShown: true,
  });
  const disconnect = vi.fn<ResizeObserver["disconnect"]>();
  vi.stubGlobal(
    "ResizeObserver",
    class implements ResizeObserver {
      observe = vi.fn<ResizeObserver["observe"]>();
      unobserve = vi.fn<ResizeObserver["unobserve"]>();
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
  const ball = middlePitch("slider");
  const game: PracticeGame = {
    pitcher: "pitcher",
    kinds: ["slider"],
    pitch: vi.fn<PracticeGame["pitch"]>().mockReturnValue(ball),
    view: createFreshGameState(["away", "home"]),
  };
  const options = { game, saved: { home: {} }, hitter: true, height: 183, reduce };
  const { result, unmount, rerender } = renderHook(
    (paused: boolean) => useDelivery({ ...options, paused }),
    { initialProps: false },
  );
  const done = vi.fn();
  const pitch = () => act(() => result.current.play(ball, done));
  return { canvas, scene, result, frame, pitch, done, unmount, disconnect, rerender, sample };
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

it("recovers a failed draw and keeps the mound camera through a reduced-motion pitch", () => {
  const { canvas, scene, result, frame, pitch, done } = open(false, "reduce");
  expect(result.current.reducedMotion).toBe(true);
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
  expect(camera.read).toHaveBeenCalledWith(canvas);
  for (const [shot] of scene.render.mock.calls) expect(shot?.view).toBe(camera.view);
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
  expect(scene.render.mock.calls.at(-1)![0]?.time).toBe(0);
});

it("resumes an in-flight pitch once without counting time in the pause menu", () => {
  const { result, frame, pitch, done, rerender, disconnect } = open(true);
  frame();
  pitch();
  frame();
  expect(result.current.phase).toBe("flight");
  const ready = vi.mocked(useLastingScene).mock.results.at(-1)!.value;
  vi.mocked(useLastingScene).mockReturnValue({
    ...ready,
    status: { phase: "loading", progress: 0 },
  });
  rerender(true);
  expect(result.current.phase).toBe("loading");
  expect(result.current.pending).toBe(true);
  vi.mocked(useLastingScene).mockReturnValue(ready);
  expect(disconnect).toHaveBeenCalledOnce();
  expect(done).not.toHaveBeenCalled();
  rerender(false);
  for (let n = 0; n < 6; n++) frame();
  expect(result.current.phase).toBe("ready");
  expect(result.current.pending).toBe(false);
  expect(done).toHaveBeenCalledOnce();
});

it("counts completed bullpen draws and starts a fresh FPS window after hiding or pausing", () => {
  const { frame, scene, sample, rerender, unmount } = open(false);
  scene.prepare.mockReturnValueOnce(true);
  frame();
  expect(sample).not.toHaveBeenCalledWith(expect.any(Number), true);
  frame();
  expect(sample).toHaveBeenLastCalledWith(expect.any(Number), true);
  expect(scene.render.mock.invocationCallOrder[0]!).toBeLessThan(
    sample.mock.invocationCallOrder.at(-1)!,
  );
  document.dispatchEvent(new Event("visibilitychange"));
  expect(sample).toHaveBeenLastCalledWith(expect.any(Number), false);
  frame();
  rerender(true);
  expect(sample).toHaveBeenLastCalledWith(expect.any(Number), false);
  unmount();
  sample.mockClear();
  document.dispatchEvent(new Event("visibilitychange"));
  expect(sample).not.toHaveBeenCalled();
});
