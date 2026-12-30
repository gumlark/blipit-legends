import { describe, expect, it } from "vitest";

import { paintFace, type Pixels } from "./facePaint";
import { sideburnOf, takesAfterHead } from "./sideburn";

const SIZE = 256;
type Rgb = [number, number, number];
const SKIN: Rgb = [200, 150, 120];
const BLACK: Rgb = [24, 18, 15];
/** A head with hair and sideburns of that color. */
const headWith = (hair: Rgb): Pixels => {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const [away, v] = [Math.abs((x + 0.5) / SIZE - 0.5), 1 - (y + 0.5) / SIZE];
      const isHair = v > 0.85 || (away > 0.17 && v > 0.665);
      data.set([...(isHair ? hair : SKIN), 255], (y * SIZE + x) * 4);
    }
  return { size: SIZE, data };
};
/** How light the beard is beside the ear, on average along one height. */
const lightAt = ({ data }: Pixels, v: number): number => {
  let [sum, count] = [0, 0];
  for (let row = -2; row <= 2; row++)
    for (let away = 0.188; away < 0.206; away += 1 / SIZE) {
      const at = (Math.floor((1 - v) * SIZE + row) * SIZE + Math.floor((0.5 + away) * SIZE)) * 4;
      sum += (data[at] + data[at + 1] + data[at + 2]) / 3;
      count++;
    }
  return sum / count;
};
const job = { bearded: false, hairColor: "#18120f", tint: 1 };

describe("where a beard meets the hair on the head", () => {
  it("turns from one into the other from the jaw to the top of the ear, hair by hair", () => {
    const share = (v: number) => {
      let sum = 0;
      for (let hair = 0.05; hair < 1; hair += 0.1) sum += takesAfterHead(0.2, v, hair) / 10;
      return sum;
    };
    const shares = [0.5, 0.56, 0.6, 0.64, 0.68, 0.73].map(share);
    expect(shares[0]).toBe(0);
    expect(shares.at(-1)).toBeCloseTo(1);
    // Nowhere is there a line, where it changes all at once.
    for (let k = 1; k < shares.length; k++) {
      expect(shares[k]).toBeGreaterThan(shares[k - 1]);
      expect(shares[k] - shares[k - 1]).toBeLessThan(0.4);
    }
    // Two hairs beside each other can still have different colors.
    expect(takesAfterHead(0.2, 0.63, 0.1) - takesAfterHead(0.2, 0.63, 0.9)).toBeGreaterThan(0.6);
    expect(takesAfterHead(0.05, 0.7, 0)).toBe(0);
  });

  it("tells hair from a shaved head", () => {
    const [black, bald] = [headWith(BLACK), headWith(SKIN)];
    const hair = sideburnOf(black, black);
    expect(hair.color.map(Math.round)).toEqual(BLACK);
    expect(hair.bare).toBe(0);
    expect(sideburnOf(bald, bald).bare).toBe(1);
    // Blond is as light as skin, and still hair.
    expect(sideburnOf(headWith([210, 170, 105]), black).bare).toBe(0);
    expect(sideburnOf(bald, black, "shaved").bare).toBe(1);
    expect(sideburnOf(black, bald, "buzz").bare).toBe(0);
  });

  it("paints a gray beard darker and darker up into black hair", () => {
    for (const beard of ["short", "full", "long", "chinstrap"] as const) {
      const features = { beard, beardColor: "#c9c5bf" };
      const face = paintFace(headWith(BLACK), { ...job, features });
      const [jaw, middle, top] = [0.58, 0.635, 0.69].map((v) => lightAt(face, v));
      expect(jaw, beard).toBeGreaterThan(middle + 20);
      expect(middle, beard).toBeGreaterThan(top + 20);
    }
  });

  it("lets a black beard run out into the skin of a bald head", () => {
    const features = { beard: "full", beardColor: "#18120f" } as const;
    const face = paintFace(headWith(SKIN), { ...job, features });
    const [jaw, middle, top] = [0.58, 0.635, 0.69].map((v) => lightAt(face, v));
    expect(jaw).toBeLessThan(middle - 20);
    expect(middle).toBeLessThan(top - 20);
  });
});
