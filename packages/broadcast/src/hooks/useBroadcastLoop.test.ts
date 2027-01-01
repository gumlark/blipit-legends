import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { CameraChoice } from "../components/settings";
import type { Director } from "../director/Director";
import type { SceneStatus } from "./useBroadcastScene";
import { useBroadcastLoop } from "./useBroadcastScene";

/** Stands in for the timer that runs in a worker, which browsers do not slow down. */
class Ticker {
  static running: Ticker[] = [];
  onmessage: (() => void) | null = null;
  terminate = vi.fn();
  constructor() {
    Ticker.running.push(this);
  }
}

let now = 0;
let frames: FrameRequestCallback[] = [];
const advance = vi.fn();
const onFrame = vi.fn();
const onFirstPicture = vi.fn();
let paused = false;
let clip: object | null = null;
let shown: { script: object; time: number; elapsed?: number } | null = null;
const director = { advance, frame: () => shown, snapshot: () => ({ paused, clip }) };
const scene = {
  measure: vi.fn(),
  render: vi.fn(),
  prepare: vi.fn(() => false),
  manualLow: false,
  needsFrame: false,
  interactive: false,
  settingUp: 0.25,
};
const status = { phase: "ready", scene, canvas: {} };

const drawFrame = () => frames.splice(0).forEach((frame) => frame(now));
const setHidden = (hidden: boolean) => {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event("visibilitychange"));
};
const start = (
  { playsUnseen = false, floating = false },
  extra: {
    signal?: AbortSignal;
    live?: boolean;
    recover?: (error: unknown) => void;
    frameRate?: { sample: (now: number, active: boolean) => void };
    pacing?: { sample: (now: number, active: boolean) => boolean };
  } = {},
) =>
  renderHook(
    (camera: CameraChoice) =>
      useBroadcastLoop({
        director: director as unknown as Director,
        status: (extra.signal ? { ...status, ...extra } : status) as unknown as SceneStatus,
        camera,
        playsUnseen,
        floating,
        onFrame,
        onFirstPicture,
      }),
    { initialProps: "auto" as CameraChoice },
  );

beforeEach(() => {
  now = 0;
  paused = false;
  clip = null;
  shown = null;
  scene.manualLow = scene.needsFrame = scene.interactive = false;
  frames = [];
  Ticker.running = [];
  vi.clearAllMocks();
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.stubGlobal("Worker", Ticker);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "hidden");
});

it("does not make up on return for the time away", () => {
  const { unmount } = start({});
  setHidden(true);
  now += 60_000;
  setHidden(false);
  now += 16;
  drawFrame();
  expect(advance).toHaveBeenLastCalledWith(0.016);
  unmount();
});

it("keeps radio going while hidden, without drawing", () => {
  const { unmount } = start({ playsUnseen: true });
  setHidden(true);
  now += 40;
  Ticker.running[0].onmessage!();
  expect(advance).toHaveBeenLastCalledWith(0.04);
  expect(scene.render).not.toHaveBeenCalled();
  unmount();
  expect(Ticker.running[0].terminate).toHaveBeenCalled();
});

it("keeps the radio screen going while hidden, and makes up for nothing on return", () => {
  const { unmount } = renderHook(() =>
    useBroadcastLoop({
      director: director as unknown as Director,
      status: { phase: "sound" },
      camera: "auto",
      playsUnseen: true,
    }),
  );
  setHidden(true);
  now += 40;
  Ticker.running[0].onmessage!();
  expect(advance).toHaveBeenLastCalledWith(0.04);
  now += 60_000;
  setHidden(false);
  now += 40;
  Ticker.running[0].onmessage!();
  expect(advance).toHaveBeenLastCalledWith(0.04);
  unmount();
  expect(Ticker.running[0].terminate).toHaveBeenCalled();
});

it("samples the visible field after the Radio tick without adding a drawing loop", () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const draw = vi.fn(() => advance.mock.calls.length);
  const { rerender, unmount } = renderHook(
    (field: boolean) =>
      useBroadcastLoop({
        director: director as unknown as Director,
        status: { phase: "sound" },
        camera: "auto",
        playsUnseen: true,
        onFieldFrame: field ? draw : undefined,
      }),
    { initialProps: true },
  );
  const tick = () => {
    now += 50;
    vi.advanceTimersByTime(50);
  };
  tick();
  expect(draw).toHaveLastReturnedWith(1);
  Ticker.running[0].onmessage!();
  setHidden(true);
  tick();
  setHidden(false);
  rerender(false);
  tick();
  expect(draw).toHaveBeenCalledOnce();
  rerender(true);
  tick();
  expect(draw).toHaveLastReturnedWith(5);
  expect(Ticker.running).toHaveLength(1);
  expect(frames).toHaveLength(0);
  unmount();
});

it("keeps drawing for the floating window while hidden", () => {
  const { unmount } = start({ floating: true });
  setHidden(true);
  now += 40;
  Ticker.running[0].onmessage!();
  expect(scene.render).toHaveBeenCalledTimes(1);
  unmount();
});

it.each([60, 90, 120])("paces manual Low at 30 draws per second on a %i Hz display", (hz) => {
  scene.manualLow = true;
  const script = {};
  const sample = vi.fn<(now: number, active: boolean) => void>();
  const { unmount } = start({}, { signal: new AbortController().signal, frameRate: { sample } });
  for (let i = 0; i <= hz * 10; i++) {
    now = (i * 1000) / hz;
    shown = { script, time: now / 1000 };
    drawFrame();
  }
  expect(scene.prepare).toHaveBeenCalledTimes(301);
  expect(scene.measure).not.toHaveBeenCalled();
  expect(scene.render).toHaveBeenCalledTimes(301); // opening frame, then ten seconds
  expect(onFrame).toHaveBeenCalledTimes(301);
  expect(sample.mock.calls.filter(([, active]) => active)).toHaveLength(300);
  expect(advance).toHaveBeenCalledTimes(hz * 10 + 1);
  expect(advance.mock.calls.reduce((total, [dt]) => total + dt, 0)).toBeCloseTo(10);
  for (const [, , motion, park] of scene.render.mock.calls.slice(1)) {
    expect(motion).toBeCloseTo(1 / 30);
    expect(park).toBeCloseTo(1 / 30);
  }
  unmount();
});

it("keeps Auto at display rate and avoids a burst after a late Low frame", () => {
  const { unmount } = start({});
  const tick = (at: number) => {
    now = at;
    drawFrame();
  };
  [0, 8, 16, 24].forEach(tick);
  expect(scene.render).toHaveBeenCalledTimes(4);
  expect(scene.measure).toHaveBeenCalledTimes(4);
  scene.manualLow = true;
  tick(32);
  tick(40);
  tick(509);
  tick(517);
  expect(scene.render).toHaveBeenCalledTimes(6);
  expect(scene.render.mock.lastCall![2]).toBe(0.1);
  expect(scene.render.mock.lastCall![3]).toBeCloseTo(0.477);
  unmount();
});

it("judges the device only by frames drawn in time for the screen", () => {
  const { unmount } = start({ playsUnseen: true });
  now = 16;
  drawFrame();
  expect(scene.measure).toHaveBeenLastCalledWith(0.016, true);
  // Visible by its own account, but the browser sends no frames.
  now = 300;
  Ticker.running[0].onmessage!();
  expect(scene.measure).toHaveBeenLastCalledWith(0.284, false);
  unmount();
  frames = [];
  scene.measure.mockClear();
  const floating = start({ floating: true });
  now = 316;
  drawFrame();
  // Drawn at the size of the pop-out window, which says nothing about the whole picture.
  expect(scene.measure).not.toHaveBeenCalled();
  floating.unmount();
});

it("finishes the cast, holds a settled pause, then redraws only on changes and resume", () => {
  paused = true;
  const script = {};
  shown = { script, time: 2, elapsed: 2 };
  scene.prepare.mockReturnValueOnce(true);
  const { rerender, unmount } = start({ playsUnseen: true });
  const tick = () => {
    now += 16;
    drawFrame();
  };
  tick();
  tick();
  for (let i = 0; i < 300; i++) {
    tick();
    Ticker.running[0].onmessage!();
  }
  expect(scene.render).toHaveBeenCalledTimes(2);
  expect(scene.prepare).toHaveBeenCalledTimes(2);
  expect(advance).toHaveBeenCalledTimes(302);
  expect(onFrame).toHaveBeenCalledTimes(2);
  scene.needsFrame = true;
  tick();
  scene.needsFrame = false;
  tick();
  expect(scene.render).toHaveBeenCalledTimes(3);
  // A resolution refresh on pause draws the held frame with no extra clock tick.
  expect(scene.render).toHaveBeenLastCalledWith(shown, "auto", 0, 0);
  expect(advance).toHaveBeenCalledTimes(304);
  expect(scene.measure).not.toHaveBeenCalled();
  shown = { script, time: 3, elapsed: 3 };
  tick();
  shown = { script: {}, time: 3, elapsed: 3 };
  tick();
  rerender("center_field");
  tick();
  tick();
  expect(scene.render).toHaveBeenCalledTimes(6);
  expect(scene.render).toHaveBeenLastCalledWith(shown, "center_field", 0, 0);
  paused = false;
  tick();
  expect(scene.render).toHaveBeenCalledTimes(7);
  expect(scene.render).toHaveBeenLastCalledWith(shown, "center_field", 0.016, 0.016);
  unmount();
});

it("keeps interactive views, clips and floating pictures live even on pause", () => {
  paused = true;
  scene.manualLow = true;
  const { rerender, unmount } = start({});
  const twice = () => {
    for (let i = 0; i < 2; i++) {
      now += 8;
      drawFrame();
    }
  };
  rerender("free");
  twice();
  rerender("auto");
  scene.interactive = true;
  twice();
  scene.interactive = false;
  clip = {};
  twice();
  unmount();
  frames = [];
  clip = null;
  const pip = start({ floating: true });
  twice();
  expect(scene.render).toHaveBeenCalledTimes(8);
  pip.unmount();
});

it("does not draw a hidden tab without PiP and refreshes a paused picture on return", () => {
  paused = true;
  const { unmount } = start({});
  drawFrame();
  setHidden(true);
  now += 100;
  drawFrame();
  expect(scene.render).toHaveBeenCalledTimes(1);
  setHidden(false);
  now += 16;
  drawFrame();
  expect(scene.render).toHaveBeenCalledTimes(2);
  expect(advance).toHaveBeenLastCalledWith(0.016);
  unmount();
});

it("redraws manual Low immediately when a view, script or display setting changes", () => {
  scene.manualLow = true;
  shown = { script: {}, time: 1 };
  const { rerender, unmount } = start({});
  const tick = () => {
    now += 8;
    drawFrame();
  };
  tick();
  tick();
  expect(scene.render).toHaveBeenCalledTimes(1);
  rerender("center_field");
  tick();
  shown = { script: {}, time: 1 };
  tick();
  scene.needsFrame = true;
  tick();
  scene.needsFrame = false;
  tick();
  expect(scene.render).toHaveBeenCalledTimes(4);
  paused = true;
  tick();
  tick();
  paused = false;
  tick();
  expect(scene.render).toHaveBeenCalledTimes(6);
  expect(scene.render.mock.lastCall![2]).toBeCloseTo(0.008);
  unmount();
});

it("uses the floating worker only when frames stop arriving", () => {
  const { unmount } = start({ floating: true });
  drawFrame();
  now = 200;
  Ticker.running[0].onmessage!();
  expect(advance).toHaveBeenCalledTimes(1);
  now = 260;
  Ticker.running[0].onmessage!();
  expect(advance).toHaveBeenLastCalledWith(0.26);
  expect(scene.render).toHaveBeenCalledTimes(2);
  unmount();
});

it("says once that the game can be seen, when the people in it have been built", () => {
  shown = { script: {}, time: 0 };
  scene.prepare.mockReturnValueOnce(true).mockReturnValueOnce(true);
  const { unmount } = start({});
  drawFrame();
  now += 16;
  drawFrame();
  expect(scene.render).toHaveBeenCalledTimes(2);
  expect(onFirstPicture).not.toHaveBeenCalled();
  for (let i = 0; i < 3; i++) {
    now += 16;
    drawFrame();
  }
  expect(onFirstPicture).toHaveBeenCalledTimes(1);
  unmount();
});

it("shows what there is when building the people takes too long", () => {
  shown = { script: {}, time: 0 };
  scene.prepare.mockReturnValue(true);
  const { unmount } = start({});
  now += 5_900;
  drawFrame();
  expect(onFirstPicture).not.toHaveBeenCalled();
  now += 200;
  drawFrame();
  expect(onFirstPicture).toHaveBeenCalledTimes(1);
  unmount();
  scene.prepare.mockReturnValue(false);
});

it("does not hide a play that runs on while its people are built", () => {
  // As after a change of quality in the middle of a play.
  shown = { script: {}, time: 3, elapsed: 3 };
  scene.prepare.mockReturnValueOnce(true).mockReturnValueOnce(true);
  const { unmount } = start({});
  now += 60;
  drawFrame();
  expect(onFirstPicture).toHaveBeenCalledTimes(1);
  unmount();
});

it("retires queued frames, background ticks and worker callbacks as soon as the device is lost", () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const abort = new AbortController();
  const view = start({ playsUnseen: true }, { signal: abort.signal });
  now += 16;
  drawFrame();
  expect(advance).toHaveBeenCalledOnce();
  abort.abort();
  now += 500;
  drawFrame();
  setHidden(true);
  Ticker.running[0].onmessage!();
  vi.advanceTimersByTime(500);
  expect(advance).toHaveBeenCalledOnce();
  expect(scene.render).toHaveBeenCalledOnce();
  expect(frames).toHaveLength(0);
  view.unmount();
});

it("passes the original scene error to recovery and stops the next draw", () => {
  const abort = new AbortController();
  const recover = vi.fn((_error: unknown) => abort.abort());
  const problem = new Error("lost during draw");
  scene.render.mockImplementationOnce(() => {
    throw problem;
  });
  const view = start({}, { signal: abort.signal, recover });
  now += 16;
  drawFrame();
  drawFrame();
  expect(recover).toHaveBeenCalledWith(problem);
  expect(scene.render).toHaveBeenCalledOnce();
  view.unmount();
});

it("excludes the time spent preparing a highlight from WebGPU pacing", () => {
  const sample = vi.fn(() => false);
  clip = {};
  shown = { script: {}, time: 0 };
  scene.prepare.mockReturnValueOnce(true);
  const view = start({}, { signal: new AbortController().signal, pacing: { sample } });
  drawFrame();
  expect(sample).toHaveBeenCalledWith(now, false);
  expect(scene.render).not.toHaveBeenCalled();
  view.unmount();
});

it("holds the first picture and both clocks while the native frame is being verified", () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const signal = new AbortController().signal;
  const view = start({ playsUnseen: true }, { signal, live: false });
  now += 16;
  drawFrame();
  expect(scene.render).toHaveBeenCalledWith(null, "auto", 0, 0);
  now += 500;
  drawFrame();
  setHidden(true);
  Ticker.running[0].onmessage!();
  vi.advanceTimersByTime(500);
  expect(scene.render).toHaveBeenCalledOnce();
  expect(advance).not.toHaveBeenCalled();
  expect(onFirstPicture).not.toHaveBeenCalled();
  expect(onFrame).not.toHaveBeenCalled();
  view.unmount();
});

it("submits the floating picture once even while browser frames are suspended", () => {
  setHidden(true);
  const signal = new AbortController().signal;
  const view = start({ floating: true }, { signal, live: false });
  Ticker.running[0].onmessage!();
  expect(scene.render).toHaveBeenCalledOnce();
  drawFrame();
  Ticker.running[0].onmessage!();
  expect(scene.render).toHaveBeenCalledOnce();
  expect(advance).not.toHaveBeenCalled();
  view.unmount();
});

it("counts visible batter setup through render completion, excluding loading and pauses", () => {
  const sample = vi.fn<(now: number, active: boolean) => void>();
  const { unmount } = start({}, { signal: new AbortController().signal, frameRate: { sample } });
  shown = { script: {}, time: 0, elapsed: 0 };
  scene.prepare.mockReturnValueOnce(true);
  drawFrame();
  now = 10;
  drawFrame();
  now = 20;
  drawFrame();
  shown = { script: {}, time: 0, elapsed: 0 };
  scene.prepare.mockReturnValueOnce(true);
  scene.render.mockImplementationOnce(() => {
    now += 60;
  });
  now = 30;
  drawFrame();
  paused = true;
  now = 100;
  drawFrame();
  expect(sample.mock.calls).toEqual([
    [0, false],
    [10, false],
    [20, true],
    [90, true],
    [100, false],
  ]);
  unmount();
});
