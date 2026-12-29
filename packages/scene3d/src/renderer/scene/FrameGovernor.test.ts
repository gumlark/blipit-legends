import { describe, expect, it, vi } from "vitest";

import { FrameGovernor } from "./FrameGovernor";

const run = (governor: FrameGovernor, seconds: () => number, windows: number) => {
  for (let i = 0; i < windows * 45; i++) governor.sample(seconds());
};

describe("FrameGovernor", () => {
  it("discards a pending slowdown trial when the viewer sets a new ceiling", () => {
    const governor = new FrameGovernor({ min: 1.5, max: 2.25 }, () => {});
    run(governor, () => 1 / 20, 1);
    expect(governor.ratio).toBeLessThan(2.25);
    governor.setLimits({ min: 0.75, max: 1.125 });
    run(governor, () => 1 / 20, 1);
    expect(governor.ratio).toBeLessThan(1.125);
    run(governor, () => 1 / 60, 12);
    expect(governor.ratio).toBe(1.125);
  });

  it("keeps full sharpness while the device keeps up", () => {
    const apply = vi.fn();
    const governor = new FrameGovernor({ min: 1.5, max: 2.25 }, apply);
    run(governor, () => 1 / 30, 20);
    expect(governor.ratio).toBe(2.25);
    expect(apply).not.toHaveBeenCalled();
  });

  it("cuts resolution when that helps, but never below the floor", () => {
    const governor = new FrameGovernor({ min: 1.5, max: 2.25 }, () => {});
    run(governor, () => 0.02 * governor.ratio ** 2, 20);
    expect(governor.ratio).toBe(1.5);
  });

  it("gives sharpness back when a cut changes nothing, as under battery saver", () => {
    const governor = new FrameGovernor({ min: 1.5, max: 2.25 }, () => {});
    run(governor, () => 1 / 20, 20);
    expect(governor.ratio).toBe(2.25);
  });

  it("earns resolution back once the device recovers", () => {
    const governor = new FrameGovernor({ min: 1.5, max: 2.25 }, () => {});
    run(governor, () => 0.02 * governor.ratio ** 2, 4);
    run(governor, () => 1 / 60, 40);
    expect(governor.ratio).toBe(2.25);
  });
});
