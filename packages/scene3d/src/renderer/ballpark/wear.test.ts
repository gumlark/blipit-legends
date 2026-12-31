import { describe, expect, it } from "vitest";

import { dullness, paintWear, WEAR_AREA, wearPainter } from "./wear";

const at = (texels: Uint8Array, x: number, z: number) => {
  const i = Math.floor(((x - z) / Math.SQRT2 - WEAR_AREA.first) * 24);
  const j = Math.floor(((-x - z) / Math.SQRT2 - WEAR_AREA.third) * 24);
  const k = (j * WEAR_AREA.width * 24 + i) * 2;
  return [texels[k], texels[k + 1]];
};

describe("the picture of the ground's wear", () => {
  const mark = { x: 1.6, z: -0.4, radius: 0.2, chalk: 0.5, dirt: 0.25 };

  it("marks where the shoe came down and nowhere else", () => {
    const texels = paintWear([mark]);
    expect(at(texels, 1.6, -0.4)).toEqual([127, 63]);
    expect(at(texels, 1.9, -0.4)).toEqual([0, 0]);
    expect(at(texels, -1.6, -0.4)).toEqual([0, 0]);
  });

  it("adds mark on mark, no further than gone, and starts again when painted again", () => {
    const texels = paintWear([mark, mark, mark]);
    expect(at(texels, 1.6, -0.4)[0]).toBe(255);
    expect(at(paintWear([], texels), 1.6, -0.4)).toEqual([0, 0]);
  });

  it("comes to the same picture however it got there, adding only what is new", () => {
    const [a, b, now] = [
      { ...mark, of: "a" },
      { ...mark, x: -1.6, of: "b" },
      { ...mark, x: 0, of: "c", live: true },
    ];
    const paint = wearPainter();
    for (const marks of [[a], [a, b, now], [a], [a, b]])
      expect(Buffer.from(paint(marks)).equals(paintWear(marks))).toBe(true);
  });

  it("records traffic at all three bags", () => {
    for (const [x, z] of [
      [19.4, -19.4],
      [0, -38.8],
      [-19.4, -19.4],
    ] as const) {
      expect(at(paintWear([{ ...mark, x, z }]), x, z)).toEqual([127, 63]);
    }
  });

  it("leaves a mark outside its area alone", () => {
    expect(paintWear([{ ...mark, x: 40 }]).some(Boolean)).toBe(false);
  });
});

describe("how dull the chalk has grown", () => {
  const visits = (count: number) =>
    Array.from({ length: count * 3 }, (_, n) => ({
      x: 0,
      z: 0,
      radius: 0.1,
      chalk: 0.1,
      dirt: 0,
      of: `visit ${n % count}`,
    }));

  it("goes by visits, not by marks, and never past a quarter", () => {
    expect(dullness([])).toBe(0);
    expect(dullness(visits(70))).toBeCloseTo(0.1);
    expect(dullness(visits(1000))).toBe(0.25);
  });
});
