import { renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { madeUpEvent, madeUpScript } from "../director/madeUp.testHelper";
import { useBroadcastLoop } from "../hooks/useBroadcastScene";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Whatever else goes wrong while people are being built, the game goes on. */
it("moves on when the cast is never complete", () => {
  vi.useFakeTimers({
    toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "setInterval"],
  });
  const script = madeUpScript(madeUpEvent(1));
  let time = 0;
  const director = {
    advance: (seconds: number) => (time += seconds),
    frame: () => ({ script, time, replaying: false }),
    snapshot: () => ({ paused: false }),
  };
  const scene = {
    settingUp: 1,
    prepare: () => true,
    measure: () => {},
    render: () => {},
  };
  const { unmount } = renderHook(() =>
    useBroadcastLoop({ director, status: { phase: "ready", scene }, camera: "auto" } as never),
  );
  vi.advanceTimersByTime(2000);
  expect(time).toBeLessThan(0.1);
  vi.advanceTimersByTime(8000);
  expect(time).toBeGreaterThan(1);
  unmount();
});

/** Radio has no frames to draw, and phones stop frames as soon as they show something else. */
it("keeps a radio game going without animation frames", () => {
  vi.useFakeTimers({ toFake: ["performance", "setInterval", "clearInterval"] });
  vi.stubGlobal("requestAnimationFrame", () => 0);
  let time = 0;
  const director = { advance: (seconds: number) => (time += seconds) };
  const { unmount } = renderHook(() =>
    useBroadcastLoop({ director, status: { phase: "sound" }, camera: "auto" } as never),
  );
  vi.advanceTimersByTime(3000);
  expect(time).toBeCloseTo(3, 1);
  unmount();
  vi.advanceTimersByTime(3000);
  expect(time).toBeCloseTo(3, 1);
});
