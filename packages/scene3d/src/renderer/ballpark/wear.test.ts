import { describe, expect, it } from "vitest";

import { paintWear, WEAR_AREA } from "./wear";

const at = (texels: Uint8Array, x: number, z: number) => {
  const [i, j] = [Math.floor((x - WEAR_AREA.x) * 28), Math.floor((z - WEAR_AREA.z) * 28)];
  const k = (j * WEAR_AREA.width * 28 + i) * 2;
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

  it("leaves a mark outside its area alone", () => {
    expect(paintWear([{ ...mark, x: 40 }]).some(Boolean)).toBe(false);
  });
});
