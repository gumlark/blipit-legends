import { expect, it, vi } from "vitest";

import { FrameRate } from "./frameRate";

it("measures draw intervals over a second and includes a foreground stall", () => {
  const rate = new FrameRate();
  const changed = vi.fn<() => void>();
  rate.subscribe(changed);
  rate.sample(0, true);
  for (let frame = 1; frame < 30; frame++) rate.sample((frame * 1000) / 30, true);
  expect(rate.read()).toBeNull();
  rate.sample(1000, true);
  expect(rate.read()).toEqual({ fps: 30, maxMs: 33 });
  expect(changed).toHaveBeenCalledOnce();
  rate.sample(2200, true);
  expect(rate.read()).toEqual({ fps: 1, maxMs: 1200 });
  expect(changed).toHaveBeenCalledTimes(2);
});

it("discards paused, hidden and disabled time and starts fresh on reactivation", () => {
  const rate = new FrameRate();
  const stop = rate.subscribe(vi.fn<() => void>());
  rate.sample(100, true);
  rate.sample(1100, true);
  rate.sample(1200, false);
  expect(rate.read()).toBeNull();
  rate.sample(5000, true);
  expect(rate.read()).toBeNull();
  for (let i = 1; i <= 60; i++) rate.sample(5000 + (i * 1000) / 60, true);
  expect(rate.read()).toEqual({ fps: 60, maxMs: 17 });
  stop();
  rate.sample(7000, true);
  rate.sample(8100, true);
  rate.subscribe(vi.fn<() => void>());
  rate.sample(12000, true);
  expect(rate.read()).toBeNull();
});

it("reports a hitch even at the same FPS and clears it in the next sample", () => {
  const rate = new FrameRate();
  const changed = vi.fn<() => void>();
  rate.subscribe(changed);
  rate.sample(0, true);
  for (let frame = 1; frame <= 50; frame++) rate.sample(frame * 20, true);
  expect(rate.read()).toEqual({ fps: 50, maxMs: 20 });
  rate.sample(1100, true);
  for (let frame = 1; frame <= 49; frame++) rate.sample(1100 + (frame * 900) / 49, true);
  expect(rate.read()).toEqual({ fps: 50, maxMs: 100 });
  for (let frame = 1; frame <= 100; frame++) rate.sample(2000 + frame * 20, true);
  expect(rate.read()).toEqual({ fps: 50, maxMs: 20 });
  expect(changed).toHaveBeenCalledTimes(3);
});
