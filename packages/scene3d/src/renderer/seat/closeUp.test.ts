import { describe, expect, it } from "vitest";

import { DOT } from "../ballpark/turf";
import { ask, clearHeight, magnified, sway, usesGlasses } from "./closeUp";
import { zoomed } from "./gaze";

const asFarAsItGoes = ask({ asked: 1 }, 100);

describe("looking closer from a seat", () => {
  it("leaves room for the play between the two rims on wide and upright screens", () => {
    // Measure the opening down the middle in pixels, inside the soft edges.
    expect(clearHeight(1280 / 574) * 574).toBeCloseTo(284, 0);
    expect(clearHeight(390 / 844) * 844).toBeCloseTo(153, 0);
    expect(clearHeight(390 / 640, 160 / 640) * 640).toBeCloseTo(clearHeight(390 / 160) * 160);
    expect(clearHeight(390 / 640, 0)).toBe(0);
  });

  it("shows blades of grass 35 metres away on an upright phone", () => {
    // The widest lens there is, on a picture as low as a small phone draws it.
    const fov = zoomed(74, magnified(asFarAsItGoes));
    const metresToDot = (2 * 35 * Math.tan((fov * Math.PI) / 360)) / 780;
    // Level with the third size of blades, which are drawn as single ones.
    expect(metresToDot).toBeLessThan(4 * DOT);
  });

  it("grows evenly, and jumps only when the binoculars are raised", () => {
    let last = ask({ asked: 1 }, 1);
    for (let i = 0; i < 100; i++) {
      const next = ask(last, 1.02);
      const step = magnified(next) / magnified(last);
      expect(step).toBeGreaterThanOrEqual(1);
      if (usesGlasses(next) === usesGlasses(last)) expect(step).toBeLessThan(1.1);
      last = next;
    }
    expect(last).toEqual(asFarAsItGoes);
  });

  it("never shakes the picture by more than ordinary binoculars do", () => {
    const most = (zoom: number) =>
      Math.max(...Array.from({ length: 300 }, (_, i) => Math.abs(sway(i / 5, zoom).yaw * zoom)));
    expect(most(20)).toBeCloseTo(most(8), 6);
  });
});
