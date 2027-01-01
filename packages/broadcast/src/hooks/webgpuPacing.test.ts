import { describe, expect, it } from "vitest";

import { WebGPUPacing } from "./webgpuPacing";

function playback() {
  const pacing = new WebGPUPacing();
  let now = 0;
  const warnings: number[] = [];
  const draw = (gap: number, active = true) => {
    now += gap;
    if (pacing.sample(now, active)) warnings.push(now);
  };
  const repeat = (times: number, ...gaps: number[]) => {
    for (let i = 0; i < times; i++) for (const gap of gaps) draw(gap);
  };
  draw(0);
  return { draw, repeat, warnings };
}

describe("WebGPU draw pacing", () => {
  it("accepts jitter around 30 and 60 fps and occasional long frames", () => {
    const { repeat, warnings } = playback();
    repeat(180, 16, 17, 17);
    repeat(90, 28, 34, 38);
    for (let i = 0; i < 4; i++) {
      repeat(28, 30, 35, 35);
      repeat(1, 200);
    }
    expect(warnings).toEqual([]);
  });

  it("ignores startup, then warns once after two complete slow windows", () => {
    const { draw, repeat, warnings } = playback();
    repeat(6, 500);
    repeat(119, 50);
    expect(warnings).toEqual([]);
    draw(50);
    expect(warnings).toEqual([9_000]);
    draw(0, false);
    repeat(240, 50);
    expect(warnings).toEqual([9_000]);
  });

  it("detects repeated skips even when the average stays above 30 fps", () => {
    const { repeat, warnings } = playback();
    repeat(150, 20);
    // Each 750 ms contains 30 quick intervals and one 150 ms stall.
    for (let i = 0; i < 8; i++) {
      repeat(30, 20);
      repeat(1, 150);
    }
    expect(warnings).toEqual([9_000]);
  });

  it("requires consecutive slow windows", () => {
    const { repeat, warnings } = playback();
    repeat(120, 50);
    repeat(150, 20);
    repeat(60, 50);
    expect(warnings).toEqual([]);
    repeat(60, 50);
    expect(warnings).toEqual([15_000]);
  });

  it("counts repeated foreground freezes even when each lasts over two seconds", () => {
    const { repeat, warnings } = playback();
    repeat(150, 20);
    repeat(4, 2500);
    expect(warnings).toEqual([13_000]);
  });

  it.each(["pause", "background"])("forgets partial evidence after a %s", (interruption) => {
    const { draw, repeat, warnings } = playback();
    repeat(170, 50);
    if (interruption === "pause") {
      draw(50, false);
      draw(50);
    } else {
      draw(0, false);
      draw(2_500);
    }
    repeat(120, 50);
    expect(warnings).toEqual([]);
    repeat(60, 50);
    expect(warnings).toHaveLength(1);
  });
});
