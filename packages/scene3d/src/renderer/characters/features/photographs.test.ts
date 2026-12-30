import { PLAYER_FACES, type PlayerFeatures } from "@blipit/league";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";

import people from "../people.json";
import { browsOf, browZone } from "./brows";
import { BALD_FACE, paintFace, type Pixels, smoothNormals } from "./facePaint";
import { earZone, jawZone, napeZone, razorZone, shavedZone, type Zone } from "./faceZones";

/** As on a phone. */
const SIZE = 512;
const SHADE = 24;
const pictures = new Map<string, Pixels>();
const load = async (name: string): Promise<Pixels> => {
  const { data } = await sharp(`public/broadcast/characters/faces/${name}.webp`)
    .resize(SIZE, SIZE)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { size: SIZE, data: new Uint8ClampedArray(data) };
};
beforeAll(async () => {
  for (const { face } of PLAYER_FACES) pictures.set(face, await load(face));
  for (const { face, bearded } of PLAYER_FACES)
    if (bearded || face === BALD_FACE) pictures.set(`${face}-normal`, await load(`${face}-normal`));
}, 60_000);

const jobOf = (face: string, features: PlayerFeatures) => ({
  features,
  bearded: PLAYER_FACES.find((one) => one.face === face)!.bearded ?? false,
  brows: browsOf(face),
  bald: pictures.get(BALD_FACE),
  hairColor: "#20140c",
  tint: 1,
});
const paint = (face: string, features: PlayerFeatures) =>
  paintFace(pictures.get(face)!, jobOf(face, features));
/** Visits the upper part of the map, where the head is, and gives the first of a pixel's numbers. */
const overHead = (visit: (u: number, v: number, at: number) => void) => {
  for (let y = 0; y < SIZE * 0.6; y++)
    for (let x = 0; x < SIZE; x++)
      visit((x + 0.5) / SIZE, 1 - (y + 0.5) / SIZE, (y * SIZE + x) * 4);
};
const luma = ({ data }: Pixels, at: number) =>
  0.3 * data[at] + 0.59 * data[at + 1] + 0.11 * data[at + 2];
const changedOutside = (face: string, features: PlayerFeatures, zone: Zone): number => {
  const [before, after] = [pictures.get(face)!, paint(face, features)];
  const brows = browsOf(face)!;
  let count = 0;
  overHead((u, v, at) => {
    const x = Math.abs(u - 0.5);
    const onBrow = features.brows || features.browColor || features.hairColor;
    if (zone(x, v) > 0 || (onBrow && browZone(brows[u < 0.5 ? 0 : 1], x, v, 1.4) > 0)) return;
    if ([0, 1, 2].some((k) => Math.abs(before.data[at + k] - after.data[at + k]) > 1)) count++;
  });
  return count;
};
const never: Zone = () => 0;
/** The middle one of the colors in a box on both sides of the face, in linear light. */
const skinIn = (picture: Pixels, [x0, x1]: number[], [v0, v1]: number[]): number[] => {
  const found: number[][] = [[], [], []];
  overHead((u, v, at) => {
    const x = Math.abs(u - 0.5);
    if (x < x0 || x > x1 || v < v0 || v > v1) return;
    found.forEach((values, k) => values.push(picture.data[at + k]));
  });
  return found.map((values) => (values.sort((a, b) => a - b)[values.length >> 1] / 255) ** 2.2);
};
const lightOf = ([r, g, b]: number[]) => 0.3 * r + 0.59 * g + 0.11 * b;
const CHEEK = [
  [0.08, 0.13],
  [0.62, 0.68],
];
/** Between the ear and the sideburn that is in front of it in every photograph. */
const BESIDE_EAR = [
  [0.2, 0.222],
  [0.68, 0.7],
];

describe.each(PLAYER_FACES.map(({ face }) => face))("the photograph of %s", (face) => {
  it("changes only where somebody chose something", () => {
    expect(changedOutside(face, { eyeColor: "#3f7fbf" }, never)).toBe(0);
    expect(changedOutside(face, { brows: 1 }, never)).toBe(0);
    expect(changedOutside(face, { brows: -1 }, never)).toBe(0);
    expect(changedOutside(face, { browColor: "#c9a24f" }, never)).toBe(0);
    const jaw: Zone = (x, v) => Math.max(jawZone(x, v), razorZone(x, v));
    expect(changedOutside(face, { beardColor: "#c9a24f" }, jaw)).toBe(0);
    expect(changedOutside(face, { beard: "shaved" }, jaw)).toBe(0);
    const hair: Zone = (x, v) =>
      Math.max(shavedZone(x, v), napeZone(x, v), earZone(x, v), jaw(x, v));
    expect(changedOutside(face, { hairColor: "#c9a24f" }, hair)).toBe(0);
  });

  it("has its eyebrows where they were found, and grows and plucks them there", () => {
    const own = pictures.get(face)!;
    const [thicker, thinner] = [paint(face, { brows: 1 }), paint(face, { brows: -1 })];
    const blond = paint(face, { browColor: "#ffffff" });
    const brows = browsOf(face)!;
    for (const side of [0, 1]) {
      const sums = [0, 0, 0];
      let [inside, colored, everywhere] = [0, 0, 0];
      overHead((u, v, at) => {
        const x = Math.abs(u - 0.5);
        if (u < 0.5 === (side === 1) || browZone(brows[side], x, v, 1.4) < 0.5) return;
        [thinner, own, thicker].forEach((picture, i) => (sums[i] += luma(picture, at)));
        const shine = Math.max(0, luma(blond, at) - luma(own, at));
        everywhere += shine;
        const line = browZone(brows[side], x, v);
        if (line > 0.5 && x > 0.03 && x < 0.1) [inside, colored] = [inside + 1, colored + shine];
      });
      // Less hair is lighter than his own, and more is darker.
      expect(sums[0]).toBeGreaterThan(sums[1]);
      expect(sums[2]).toBeLessThan(sums[1]);
      expect(colored / everywhere).toBeGreaterThan(0.55);
      expect(colored / inside).toBeGreaterThan(5);
    }
  });

  it("has sideburns that start at his ear", () => {
    const own = pictures.get(face)!;
    const cheek = lightOf(skinIn(own, CHEEK[0], CHEEK[1]));
    const chosen = paint(face, { hair: "straight", hairColor: "#000000" });
    expect(lightOf(skinIn(chosen, BESIDE_EAR[0], BESIDE_EAR[1])) / cheek).toBeLessThan(0.35);
    const hair = lightOf(skinIn(own, [0.2, 0.3], [0.76, 0.84]));
    // Bald, shaved and blond men have hardly any hair to see there.
    if (hair / cheek > 0.3) return;
    expect(lightOf(skinIn(own, BESIDE_EAR[0], BESIDE_EAR[1])) / cheek).toBeLessThan(0.5);
  });

  it("has a neck that ends in skin, not in a collar", () => {
    const { data } = pictures.get(face)!;
    const neck = lightOf(skinIn(pictures.get(face)!, [0.2, 0.3], [0.44, 0.5]));
    let wrong = 0;
    overHead((u, v, at) => {
      const x = Math.abs(u - 0.5);
      // Some men's hair hangs down further back.
      if (x < 0.2 || x > 0.32) return;
      const end = 0.415 + 0.35 * (x - 0.2);
      if (v < end || v > end + 0.05) return;
      const [r, g, b] = data.subarray(at, at + 3);
      // Shirts are white, gray and blue, and a neck is none of these.
      if (r <= g || g <= b) wrong++;
      const light = lightOf([r, g, b].map((c) => (c / 255) ** 2.2)) / neck;
      if (light < 0.45 || light > 2.6) wrong++;
    });
    expect(wrong).toBe(0);
  });

  it("has arms of the same skin", () => {
    const { arms } = people.find((one) => one.face === face)!;
    const neck = skinIn(pictures.get(face)!, [0.17, 0.25], [0.44, 0.5]);
    const cheek = skinIn(pictures.get(face)!, CHEEK[0], CHEEK[1]);
    arms.forEach((value, k) => {
      expect(value).toBeGreaterThan(0.9 * Math.min(neck[k], cheek[k]));
      expect(value).toBeLessThan(1.1 * Math.sqrt(neck[k] * cheek[k]) + 0.004);
    });
  });
});

describe.each(PLAYER_FACES.filter((one) => one.bearded).map(({ face }) => face))(
  "the shaved chin of %s",
  (face) => {
    /** How much neighbors differ, which is next to nothing on a flat patch. */
    const grain = (picture: Pixels) => {
      let [sum, count] = [0, 0];
      overHead((u, v, at) => {
        const x = Math.abs(u - 0.5);
        if (x < 0.07 || x > 0.16 || v < 0.5 || v > 0.62) return;
        sum += Math.abs(luma(picture, at) - (luma(picture, at - 8) + luma(picture, at + 8)) / 2);
        count++;
      });
      return sum / count;
    };

    it("has the pores of real skin", () => {
      const shaved = paint(face, { beard: "shaved" });
      expect(grain(shaved)).toBeGreaterThan(0.5 * grain(pictures.get(BALD_FACE)!));
      const bumps = pictures.get(`${face}-normal`)!;
      const job = jobOf(face, { beard: "shaved" });
      const bare = smoothNormals(bumps, job, pictures.get(`${BALD_FACE}-normal`));
      const flat = smoothNormals(bumps, job);
      const lean = (picture: Pixels) => {
        let sum = 0;
        overHead((u, v, at) => {
          if (razorZone(Math.abs(u - 0.5), v) > 0.99) sum += Math.abs(picture.data[at] - 128);
        });
        return sum;
      };
      expect(lean(bare)).toBeGreaterThan(lean(flat));
    });

    it("runs on into the rest of his face without an edge", () => {
      const shaved = paint(face, { beard: "shaved" });
      const softly = (u: number, v: number) => {
        let sum = 0;
        for (let dy = -3; dy <= 3; dy++)
          for (let dx = -3; dx <= 3; dx++)
            sum += luma(shaved, ((Math.floor((1 - v) * SIZE) + dy) * SIZE + Math.floor(u * SIZE) + dx) * 4); // prettier-ignore
        return sum / 49;
      };
      // Across the cheek, from the eye down to the corner of the jaw.
      for (const u of [0.4, 0.6])
        for (let v = 0.69; v > 0.55; v -= 0.01)
          expect(Math.abs(softly(u, v) - softly(u, v - 0.01))).toBeLessThan(SHADE);
    });
  },
);
