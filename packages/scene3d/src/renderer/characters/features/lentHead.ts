import type { Level, PartGeometry } from "../assets";
import { smooth } from "./faceZones";

type Heads = ReadonlyMap<Level, PartGeometry>;

/**
 * Whose long hair is modelled as part of the head, with nothing behind it. For any other hair they
 * borrow the head of somebody whose hair is cropped, with their own face on it.
 */
export const LENDERS: Readonly<Record<string, string>> = {
  "sports-male-03": "sports-male-02",
  "pilot-male-02": "sports-male-02",
};
/** Whose own head has no top, so that light shows between it and his hat. He always borrows one. */
export const TOPLESS = "pilot-male-02";
/** Where the photograph of his neck ends: from the middle outward, how far up. */
const TORN = [0.32, 0.32, 0.34, 0.365, 0.39, 0.415, 0.45, 0.475, 0.49, 0.5, 0.5].map(
  (v) => v + 0.02,
);
/** The borrowed neck is longer than the one in his photograph, whose last bit has to do for it. */
export const withinPhoto = (heads: Heads): Heads =>
  new Map(
    [...heads].map(([level, head]) => {
      const uv = head.uv.slice();
      for (let i = 0; i < head.count; i++) {
        if (uv[i * 2] < 0.36 && uv[i * 2 + 1] < 0.4) continue;
        const at = Math.min(9.999, Math.abs(uv[i * 2] - 0.5) * 20);
        const end = TORN[Math.floor(at)] + (TORN[Math.ceil(at)] - TORN[Math.floor(at)]) * (at % 1);
        uv[i * 2 + 1] = Math.max(uv[i * 2 + 1], end);
      }
      return [level, { ...head, uv }];
    }),
  );

const CELLS = 48;
const cellOf = (at: number): number => Math.min(CELLS - 1, Math.max(0, Math.floor(at * CELLS)));

/** Finds the places on a head that show one spot of its photograph. Both eyes can show the same. */
const placesOn = ({ uv, index, position }: PartGeometry) => {
  const cells: number[][] = Array.from({ length: CELLS * CELLS }, () => []);
  for (let t = 0; t < index.length; t += 3) {
    const us = [0, 1, 2].map((k) => uv[index[t + k] * 2]);
    const vs = [0, 1, 2].map((k) => uv[index[t + k] * 2 + 1]);
    for (let y = cellOf(Math.min(...vs)); y <= cellOf(Math.max(...vs)); y++)
      for (let x = cellOf(Math.min(...us)); x <= cellOf(Math.max(...us)); x++)
        cells[y * CELLS + x].push(t);
  }
  return (u: number, v: number): number[][] =>
    cells[cellOf(v) * CELLS + cellOf(u)].flatMap((t) => {
      const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
      const [bu, bv] = [uv[b * 2] - uv[a * 2], uv[b * 2 + 1] - uv[a * 2 + 1]];
      const [cu, cv] = [uv[c * 2] - uv[a * 2], uv[c * 2 + 1] - uv[a * 2 + 1]];
      const area = bu * cv - bv * cu;
      if (Math.abs(area) < 1e-10) return [];
      const [pu, pv] = [u - uv[a * 2], v - uv[a * 2 + 1]];
      const [s, r] = [(pu * cv - pv * cu) / area, (bu * pv - bv * pu) / area];
      if (s < -0.02 || r < -0.02 || s + r > 1.02) return [];
      return [
        [0, 1, 2].map(
          (k) =>
            position[a * 3 + k] * (1 - s - r) + position[b * 3 + k] * s + position[c * 3 + k] * r,
        ),
      ];
    });
};

/** Metres. Where the two heads are further apart than this, hair hides the skin. */
const [ALIKE, HAIRY] = [0.009, 0.015];
/** How far from the middle of the photograph the face ends and the ears begin. */
const [FACE, EARS] = [0.2, 0.27];

/** The lent head with the owner's face. All faces share one layout, so spots in it find each other. */
const fitted = (lent: PartGeometry, spots: ReturnType<typeof placesOn>): PartGeometry => {
  const position = lent.position.slice();
  for (let i = 0; i < lent.count; i++) {
    const [u, v] = [lent.uv[i * 2], lent.uv[i * 2 + 1]];
    const at = [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]];
    let [best, least]: [number[] | null, number] = [null, HAIRY];
    for (const place of spots(u, v)) {
      const apart = Math.hypot(place[0] - at[0], place[1] - at[1], place[2] - at[2]);
      if (apart < least) [best, least] = [place, apart];
    }
    if (!best) continue;
    // Eyes and mouths are elsewhere on the photograph, and belong to the face as a whole.
    const front = at[2] > 0.1 ? 1 : 1 - smooth(FACE, EARS, Math.abs(u - 0.5));
    const share = front * (1 - smooth(ALIKE, HAIRY, least));
    for (let k = 0; k < 3; k++) position[i * 3 + k] += (best[k] - at[k]) * share;
  }
  return { ...lent, position };
};

/** A cropped head at every level, with the face of the heads that it stands in for. */
export const lendHead = (own: Heads, lender: Heads): Heads => {
  const spots = placesOn(own.get("near")!);
  return new Map([...lender].map(([level, lent]) => [level, fitted(lent, spots)]));
};
