import { describe, expect, it } from "vitest";

import { footPushes } from "./footPushes";
import { runner } from "./runner.testHelper";
import { softGive } from "./softGive";

const track = runner([0, -100]);
const gives = Array.from({ length: 330 }, (_, i) => ({ t: i / 60, give: softGive(track, i / 60) }));
const mean = (from: number, to: number, axis: number): number => {
  const some = gives.filter(({ t }) => t > from && t < to);
  return some.reduce((sum, { give }) => sum + give[axis], 0) / some.length;
};

describe("what is soft about a runner", () => {
  it("stays behind as he starts and goes on as he stops", () => {
    expect(mean(0.2, 1.2, 2)).toBeLessThan(-0.002);
    expect(mean(3.2, 4.2, 2)).toBeGreaterThan(0.002);
  });

  it("goes down and up with every step, by a centimetre or two and never more", () => {
    const steady = gives.filter(({ t }) => t > 2.1 && t < 2.9).map(({ give }) => give[1]);
    expect(Math.max(...steady) - Math.min(...steady)).toBeGreaterThan(0.005);
    for (const { give } of gives) expect(Math.hypot(...give)).toBeLessThanOrEqual(0.0251);
  });

  it("moves smoothly, and is still before the first step and soon after the last", () => {
    for (let i = 1; i < gives.length; i++)
      for (const k of [0, 1, 2])
        expect(Math.abs(gives[i].give[k] - gives[i - 1].give[k])).toBeLessThan(0.015);
    const pushes = footPushes(track);
    expect(softGive(track, pushes[0].lands - 0.01)).toEqual([0, 0, 0]);
    expect(Math.hypot(...softGive(track, pushes[pushes.length - 1].lifts + 0.59))).toBeLessThan(
      0.001,
    );
  });

  it("is the same however often and in whatever order it is asked for", () => {
    expect(softGive(track, 1.23)).toEqual(softGive(runner([0, -100]), 1.23));
  });
});
