import { useLastingScene } from "@blipit/broadcast/hooks/useLastingScene";
import type { PracticeGame, PracticePitch } from "@feat/gameplay/engineAdapter/practice";
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useDelivery } from "./useDelivery";

vi.mock("@blipit/broadcast/hooks/useLastingScene", () => ({ useLastingScene: vi.fn() }));
vi.mock("@blipit/broadcast/components/settings", () => ({
  useBroadcastSettings: () => [{ motion: "normal" }],
}));
vi.mock("@blipit/broadcast/renderer/scene/dirt", () => ({ Laundry: class {} }));
vi.mock("@blipit/broadcast/renderer/scene/teamLooks", () => ({ teamLooks: () => [] }));
vi.mock("./delivery", () => ({
  delivery: () => ({ script: {}, release: 0.25, end: 0.5 }),
  framing: () => ({ ratio: 1, view: (_: HTMLCanvasElement, windup: boolean) => ({ windup }) }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function open(reduce: boolean) {
  const canvas = document.createElement("canvas");
  Object.defineProperties(canvas, { clientWidth: { value: 640 }, clientHeight: { value: 480 } });
  const scene = { resize: vi.fn(), prepare: vi.fn(), render: vi.fn(), measure: vi.fn() };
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
  const { result, unmount } = renderHook(() => useDelivery(options));
  const done = vi.fn();
  const pitch = () => act(() => result.current.play({} as PracticePitch, done));
  return { scene, result, frame, pitch, done, unmount, disconnect };
}

it("waits for the live canvas and the catch before unlocking the next throw", () => {
  const { scene, result, frame, pitch, done, unmount, disconnect } = open(false);
  expect(scene.resize).toHaveBeenCalledWith(640, 480);
  scene.prepare.mockReturnValueOnce(true);
  frame();
  expect(result.current.phase).toBe("loading");
  frame();
  frame();
  expect(scene.render).toHaveBeenCalledOnce();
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
