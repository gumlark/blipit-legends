import type { PlayerFeatures } from "@blipit/league";
import { Texture } from "three";
import { describe, expect, it, vi } from "vitest";

import { SHEETS } from "../assemble";
import { createIdentity } from "../identity";
import { browAt, browsOf } from "./brows";
import { BALD_FACE, needsPaint, paintFace, type Pixels, rgbOf, smoothNormals } from "./facePaint";
import { PaintedFaces } from "./paintedFaces";
import { fullnessOf } from "./reshape";
import { strandsOf } from "./strands";

const LONG_HAIRED = "male-adult-01";

describe("the painted picture of a face", () => {
  const SIZE = 128;
  const SKIN = [200, 150, 120];
  const photo = (): Pixels => {
    const data = new Uint8ClampedArray(SIZE * SIZE * 4);
    for (let i = 0; i < SIZE * SIZE; i++) data.set([...SKIN, 255], i * 4);
    return { size: SIZE, data };
  };
  const at = ({ data }: Pixels, u: number, v: number) => {
    const i = (Math.floor((1 - v) * SIZE) * SIZE + Math.floor(u * SIZE)) * 4;
    return [...data.subarray(i, i + 3)];
  };
  const paint = (features: PlayerFeatures) =>
    paintFace(photo(), { features, bearded: false, hairColor: "#20140c", tint: 1 });

  it("is needed for hair and colors, and not for sizes", () => {
    expect(needsPaint({ jaw: 1, noseWidth: -1, lips: 0.5, hairLength: 1 })).toBe(false);
    for (const one of [
      { beard: "shaved" },
      { hair: "buzz" },
      { eyeColor: "#4d7a3a" },
      { brows: 1 },
    ] as const)
      expect(needsPaint(one)).toBe(true);
  });

  it("darkens the chin for a beard and leaves the forehead and the photograph alone", () => {
    const original = photo();
    const job = { bearded: false, hairColor: "#20140c", tint: 1 };
    const full = paintFace(original, { ...job, features: { beard: "full" } });
    expect(at(full, 0.5, 0.52)[0]).toBeLessThan(120);
    expect(at(full, 0.5, 0.8)).toEqual(SKIN);
    expect(original.data).toEqual(photo().data);
  });

  it("colors what is hair, and not the dark skin or the shadows beside it", () => {
    const [brown, shadow, hair] = [[92, 58, 44], [66, 41, 31], [22, 17, 16]]; // prettier-ignore
    const dark = photo();
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const [away, v] = [Math.abs((x + 0.5) / SIZE - 0.5), 1 - (y + 0.5) / SIZE];
        const isHair = v > 0.8 || (away > 0.2 && v > 0.62);
        const color = isHair ? hair : away > 0.3 && v < 0.57 ? shadow : brown;
        dark.data.set(color, (y * SIZE + x) * 4);
      }
    const job = { bearded: false, hairColor: "#20140c", tint: 1 };
    const red = paintFace(dark, { ...job, features: { hairColor: "#c03010" } });
    const redness = ([r, , b]: number[]) => r - b;
    expect(redness(at(red, 0.9, 0.75))).toBeGreaterThan(70);
    for (const v of [0.45, 0.5, 0.55]) expect(redness(at(red, 0.9, v))).toBeLessThan(55);
    expect(at(red, 0.5, 0.7)).toEqual(brown);
  });

  it("paints skin over a collar on the photograph of the neck", () => {
    const collared = photo();
    for (let y = Math.ceil(SIZE * 0.48); y < SIZE; y++)
      for (let x = 0; x < SIZE; x++)
        if (Math.abs(x / SIZE - 0.5) > 0.3) collared.data.set([20, 30, 60], (y * SIZE + x) * 4);
    const job = { bearded: false, hairColor: "#20140c", tint: 1 };
    const dyed = paintFace(collared, { ...job, features: { hairColor: "#b98f52" } });
    for (const u of [0.02, 0.1, 0.9]) expect(at(dyed, u, 0.51)[0]).toBeGreaterThan(170);
  });

  it("dyes a brow as softly as it was photographed, not up to an edge", () => {
    const line = browsOf(BALD_FACE)!;
    const [[middle, half]] = [browAt(line[1], 0.06, [0, 0])];
    const browed = photo();
    // Dark in the middle and thinner toward both sides.
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const away = Math.abs(1 - (y + 0.5) / SIZE - middle) / (1.4 * half);
        if (Math.abs(Math.abs((x + 0.5) / SIZE - 0.5) - 0.06) > 0.05 || away > 1) continue;
        browed.data.set(
          SKIN.map((c) => c * (1 - 0.7 * (1 - away))),
          (y * SIZE + x) * 4,
        );
      }
    const job = { bearded: false, hairColor: "#20140c", tint: 1, brows: line };
    const dyed = paintFace(browed, { ...job, features: { browColor: "#c02010" } });
    const redness = (v: number) => {
      const [r, , b] = at(dyed, 0.56, v);
      return r / Math.max(1, b);
    };
    expect(redness(middle)).toBeGreaterThan(redness(middle + half) * 1.15);
    expect(redness(middle + 3 * half)).toBeLessThan(SKIN[0] / SKIN[2] + 0.05);
  });

  it("leaves the front of the neck alone, where one man has his long locks", () => {
    const job = { bearded: false, hairColor: "#20140c", tint: 1 };
    const without = photo();
    for (let y = Math.floor(SIZE * 0.7); y < SIZE; y++)
      for (let x = Math.floor(SIZE * 0.75); x < SIZE; x++)
        without.data.set([0, 0, 0], (y * SIZE + x) * 4);
    const features = { hairColor: "#c03010" };
    expect(at(paintFace(without, { ...job, features }), 0.5, 0.3)).toEqual(SKIN);
    expect(at(paintFace(photo(), { ...job, features }), 0.5, 0.3)).not.toEqual(SKIN);
  });

  it("gives the beard its own color, or that of the hair", () => {
    const red = ([r, , b]: number[]) => r - b;
    const own = at(
      paint({ beard: "full", hairColor: "#17120f", beardColor: "#a03010" }),
      0.5,
      0.52,
    );
    const same = at(paint({ beard: "full", hairColor: "#17120f" }), 0.5, 0.52);
    expect(red(own)).toBeGreaterThan(red(same) + 20);
  });

  it("colors only the iris", () => {
    const green = paint({ eyeColor: "#207020" });
    const [r, g] = at(green, 0.263 + 0.011, 0.068);
    expect(g).toBeGreaterThan(r);
    expect(at(green, 0.35, 0.068)).toEqual(SKIN);
  });

  it("flattens the bumps of hair that was shaved off", () => {
    const flat = smoothNormals(photo(), {
      features: { hair: "shaved" },
      bearded: false,
      hairColor: "#000000",
      tint: 1,
    });
    expect(at(flat, 0.5, 0.95)).toEqual([128, 128, 255]);
    expect(at(flat, 0.5, 0.7)).toEqual(SKIN);
  });

  it("reads colors as they are written", () => {
    expect(rgbOf("#0a10ff")).toEqual([10, 16, 255]);
  });
});

describe("painted pictures", () => {
  it("shares painted pictures, and only throws away what it painted", () => {
    const canvas = () => {
      const size = 64;
      const pixels = () => ({ data: new Uint8ClampedArray(size * size * 4).fill(150) });
      const context = { drawImage: vi.fn(), getImageData: pixels, createImageData: pixels, putImageData: vi.fn() }; // prettier-ignore
      return { width: size, height: size, getContext: () => context };
    };
    vi.stubGlobal("document", { createElement: canvas });
    const photo = { color: new Texture({ width: 64 }), normal: new Texture({ width: 64 }) };
    const spec = { id: "ann", kind: "player" } as const;
    const wearing = (features?: PlayerFeatures) =>
      createIdentity(spec, { face: LONG_HAIRED, tint: 1, beard: [0, 0, 0], features });
    const painted = new PaintedFaces(photo);
    expect(painted.wear(photo, wearing()).color).toBe(photo.color);
    expect(painted.wear(photo, wearing({ lips: 1 })).color).toBe(photo.color);

    const eyes = painted.wear(photo, wearing({ eyeColor: "#4d7a3a" }));
    expect(eyes.color).not.toBe(photo.color);
    expect(eyes.normal).toBe(photo.normal);
    // A slider that only moves the skin paints nothing new.
    expect(painted.wear(photo, wearing({ eyeColor: "#4d7a3a", jaw: 0.3 })).color).toBe(eyes.color);

    const [gone, kept] = [vi.fn(), vi.fn()];
    eyes.color.addEventListener("dispose", gone);
    photo.normal.addEventListener("dispose", kept);
    eyes.release();
    eyes.release();
    expect(gone).not.toHaveBeenCalled();
    painted.dispose();
    expect(gone).toHaveBeenCalledOnce();
    expect(kept).not.toHaveBeenCalled();
  });
});

describe("what a face needs of no real head", () => {
  it("is as photographed on an ordinary body, and fuller or leaner on others", () => {
    expect(fullnessOf({ heavy: 0, lean: 0, power: 0.12 })).toBe(0);
    expect(fullnessOf({ heavy: 0.8, power: 0.35 })).toBe(1);
    expect(fullnessOf({ lean: 0.9 })).toBeLessThan(-0.9);
    // Muscle is not fat.
    expect(fullnessOf({ power: 0.97 })).toBeLessThan(0.35);
  });

  it("draws the same hairs every time, without a download", () => {
    const tile = strandsOf("curly");
    expect(tile.some((height) => height > 0.9)).toBe(true);
    expect(tile.every((height) => height >= 0 && height <= 1)).toBe(true);
    expect(strandsOf("curly")).toBe(tile);
  });

  it("keeps the skin on its own sheet, for the hair to find", () => {
    expect(SHEETS.skin.head).toBe(0);
  });
});
