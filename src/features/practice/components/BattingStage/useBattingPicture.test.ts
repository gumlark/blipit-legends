import { renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useBattingPicture } from "./useBattingPicture";

vi.mock("../../utils/ballBasket", () => ({
  loadBasket: vi.fn<typeof import("../../utils/ballBasket").loadBasket>(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, "practiceDebug");
});

it.each(["lost", "prepare"])("retires an unpaused practice frame on %s", (fault) => {
  const queued: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => queued.push(draw));
  const cancel = vi.fn<typeof cancelAnimationFrame>();
  vi.stubGlobal("cancelAnimationFrame", cancel);
  const disconnect = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn();
      disconnect = disconnect;
    },
  );
  const abort = new AbortController();
  const problem = new Error("practice setup failed");
  const recover = vi.fn((_problem: unknown) => abort.abort());
  const prepare = vi.fn(() => {
    throw problem;
  });
  const advance = vi.fn();
  const options = {
    paused: false,
    welcomesFor: () => 0,
    basket: { current: null },
    status: {
      phase: "ready",
      scene: { resize: vi.fn(), prepare },
      canvas: document.createElement("canvas"),
      signal: abort.signal,
      recover,
    },
    round: { waitFor: vi.fn(), picture: { script: {} }, advance },
  } as unknown as Parameters<typeof useBattingPicture>[0];
  const view = renderHook(() => useBattingPicture(options));
  if (fault === "lost") abort.abort();
  queued.shift()!(16);
  queued.shift()?.(32);
  expect(advance).not.toHaveBeenCalled();
  expect(prepare).toHaveBeenCalledTimes(fault === "lost" ? 0 : 1);
  if (fault === "prepare") expect(recover).toHaveBeenCalledWith(problem);
  expect(cancel).toHaveBeenCalled();
  expect(disconnect).toHaveBeenCalledOnce();
  view.unmount();
});

it("shows a single frozen pitch before verification without starting the lesson or clock", () => {
  const queued: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => queued.push(draw));
  vi.stubGlobal("cancelAnimationFrame", vi.fn<typeof cancelAnimationFrame>());
  const scene = { prepare: vi.fn(), render: vi.fn(), resize: vi.fn() };
  const round = {
    picture: { script: { actors: [] } },
    time: 2,
    rate: 1,
    advance: vi.fn(),
    waitFor: vi.fn(),
  };
  const options = {
    round,
    status: { phase: "ready", scene, canvas: document.createElement("canvas"), live: false },
    welcomesFor: vi.fn(() => 0),
    basket: { current: null },
    onSeen: vi.fn(),
  } as unknown as Parameters<typeof useBattingPicture>[0];
  const view = renderHook(() => useBattingPicture(options));
  queued.shift()!(16);
  expect(scene.render).toHaveBeenCalledWith(expect.objectContaining({ time: 2 }), "auto", 0);
  expect(queued).toHaveLength(0);
  expect(options.onSeen).not.toHaveBeenCalled();
  expect(round.advance).not.toHaveBeenCalled();
  expect(round.waitFor).not.toHaveBeenCalled();
  view.unmount();
});
