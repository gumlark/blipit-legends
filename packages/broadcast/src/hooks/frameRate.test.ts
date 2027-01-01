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
  expect(rate.read()).toBe(30);
  expect(changed).toHaveBeenCalledOnce();
  rate.sample(2200, true);
  expect(rate.read()).toBe(1);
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
  expect(rate.read()).toBe(60);
  stop();
  rate.sample(7000, true);
  rate.sample(8100, true);
  rate.subscribe(vi.fn<() => void>());
  rate.sample(12000, true);
  expect(rate.read()).toBeNull();
});
