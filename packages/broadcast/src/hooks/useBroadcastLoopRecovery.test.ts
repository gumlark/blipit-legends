import { renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { visitFailed } from "../analytics/visit";
import type { Director } from "../director/Director";
import type { BroadcastScene } from "../renderer/scene/BroadcastScene";
import { useBroadcastLoop } from "./useBroadcastLoop";

vi.mock("../analytics/visit", () => ({ visitFailed: vi.fn() }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const setup = (signal?: AbortSignal) => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  let now = 0;
  let hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  vi.spyOn(performance, "now").mockImplementation(() => now);
  let next: FrameRequestCallback;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    next = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  let notifyWorker: (() => void) | undefined;
  vi.stubGlobal(
    "Worker",
    class {
      set onmessage(callback: () => void) {
        notifyWorker = callback;
      }
      terminate = vi.fn();
    },
  );

  const shown = { script: {}, time: 2 };
  const advance = vi.fn();
  const director = {
    advance,
    frame: () => shown,
    snapshot: () => ({ paused: false }),
  } as unknown as Director;
  const onFrame = vi.fn();
  const recover = vi.fn();
  const scene = { prepare: vi.fn(), measure: vi.fn(), render: vi.fn() };
  const ready = (scene: object, recover?: (error: unknown) => void) =>
    ({ phase: "ready", scene: scene as BroadcastScene, recover }) as const;
  const hook = renderHook<void, Parameters<typeof useBroadcastLoop>[0]["status"]>(
    (status) => useBroadcastLoop({ director, status, camera: "auto", onFrame, playsUnseen: true }),
    { initialProps: { ...ready(scene, recover), signal } },
  );
  return {
    ...hook,
    advance,
    recover,
    scene,
    onFrame,
    shown,
    ready,
    tick(ms = 16) {
      now += ms;
      next(now);
    },
    background() {
      hidden = true;
      now += 500;
      notifyWorker?.();
      vi.advanceTimersByTime(500);
      hidden = false;
    },
  };
};

it.each(["prepare", "measure", "render"] as const)(
  "hands a failed %s to the fallback once and resumes the same play",
  (step) => {
    const tv = setup();
    const fault = new Error(step);
    tv.scene[step].mockImplementationOnce(() => {
      throw fault;
    });
    tv.tick();
    // A scheduled frame and both background clocks can race the switch to loading.
    tv.tick();
    tv.background();
    expect(tv.recover).toHaveBeenCalledExactlyOnceWith(fault);
    expect(tv.advance).toHaveBeenCalledOnce();
    expect(tv.onFrame).not.toHaveBeenCalled();
    expect(visitFailed).not.toHaveBeenCalled();

    tv.rerender({ phase: "loading" });
    tv.tick(2000);
    const gl = { prepare: vi.fn(), measure: vi.fn(), render: vi.fn() };
    tv.rerender(tv.ready(gl));
    tv.tick();
    expect(tv.advance.mock.calls).toEqual([[0.016], [0.016]]);
    expect(gl.render).toHaveBeenCalledExactlyOnceWith(tv.shown, "auto", 0.016, 0.016);
    expect(tv.onFrame).toHaveBeenCalledExactlyOnceWith(gl);
    tv.unmount();
  },
);

it("retires every clock immediately if the graphics device is lost between frames", () => {
  const device = new AbortController();
  const tv = setup(device.signal);
  tv.tick();
  device.abort();
  tv.background();
  tv.tick(2000);
  expect(tv.advance.mock.calls).toEqual([[0.016]]);
  expect(tv.onFrame).toHaveBeenCalledOnce();
  expect(tv.recover).not.toHaveBeenCalled();
  expect(visitFailed).not.toHaveBeenCalled();

  tv.rerender(tv.ready(tv.scene));
  tv.tick();
  expect(tv.advance.mock.calls).toEqual([[0.016], [0.016]]);
  tv.unmount();
});

it("does not treat director or post-frame failures as graphics loss", () => {
  const tv = setup();
  tv.advance.mockImplementationOnce(() => {
    throw new Error("clock");
  });
  expect(() => tv.tick()).toThrow("clock");
  tv.onFrame.mockImplementationOnce(() => {
    throw new Error("overlay");
  });
  expect(() => tv.tick()).toThrow("overlay");
  expect(tv.recover).not.toHaveBeenCalled();
  expect(visitFailed).toHaveBeenCalledExactlyOnceWith("crash");
  tv.unmount();
});

it("surfaces repeated failures without a fallback and records the failure once", () => {
  const tv = setup();
  tv.rerender(tv.ready(tv.scene));
  tv.scene.render.mockImplementation(() => {
    throw new Error("drawing");
  });
  expect(() => tv.tick()).toThrow("drawing");
  expect(() => tv.tick()).toThrow("drawing");
  expect(visitFailed).toHaveBeenCalledExactlyOnceWith("crash");
  expect(tv.advance).toHaveBeenCalledTimes(2);
  tv.unmount();
});
