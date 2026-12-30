import { FENCE_HEIGHT, fenceDistance } from "../../field/geometry";
import { fenceAt, offsetPoint } from "./layout";
import type { MeshBuilder, Point } from "./meshBuilder";

/** The distances from home plate painted on the outfield wall, in feet, as in real parks. */

const FT = 0.3048;
const POLE = Math.PI / 4;
/** Where the fence is 380 feet away, with a free stretch of wall between a sign and a bullpen. */
const GAP = 0.42;
/** Metres from a foul pole to the middle of its number, which clears the sign beside it. */
const BESIDE_POLE = 1.85;

const PAINT = "#d6d5c9";
/**
 * For the number in center field. From behind the plate a pitch can cross it on its way, up to a
 * tenth of a second for a left-handed hitter on a phone, and a white ball has to stand out there.
 */
const QUIET_PAINT = "#8c9a90";

export interface WallDistance {
  feet: number;
  /** Middle of the number along the wall. */
  u: number;
  paint: string;
}

const feetAt = (angle: number): number => Math.round(fenceDistance(angle) / FT);

/** From the left-field pole to the right-field one. */
export const WALL_DISTANCES: readonly WallDistance[] = [
  { feet: feetAt(-POLE), u: fenceAt(-POLE) + BESIDE_POLE, paint: PAINT },
  { feet: feetAt(-GAP), u: fenceAt(-GAP), paint: PAINT },
  { feet: feetAt(0), u: 0, paint: QUIET_PAINT },
  { feet: feetAt(GAP), u: fenceAt(GAP), paint: PAINT },
  { feet: feetAt(POLE), u: fenceAt(POLE) - BESIDE_POLE, paint: PAINT },
];

/** Metres. The numbers stand in the middle of the wall below its yellow line. */
const NUMBER_HEIGHT = 1.45;
const DIGIT_WIDTH = 0.62;
const DIGIT_GAP = 0.13;
const BRUSH = 0.18;
const BOTTOM = (FENCE_HEIGHT - 0.09 - NUMBER_HEIGHT) / 2;
/** In front of the pads. They are flat, so where the wall bends they come up to 11 cm in. */
const OUT = -0.13;

export const numberWidth = (feet: number): number => {
  const digits = String(feet).length;
  return (digits * DIGIT_WIDTH + (digits - 1) * DIGIT_GAP) * NUMBER_HEIGHT;
};

type Spot = readonly [x: number, y: number];
interface Stroke {
  path: readonly Spot[];
  closed?: boolean;
}

/** Part of an ellipse whose outer edge, brush included, has these half sizes. Degrees. */
const arc = (x: number, y: number, rx: number, ry: number, from: number, to: number): Spot[] =>
  Array.from({ length: 13 }, (_, i) => {
    const a = ((from + ((to - from) * i) / 12) * Math.PI) / 180;
    return [x + Math.cos(a) * (rx - BRUSH / 2), y + Math.sin(a) * (ry - BRUSH / 2)];
  });
const ring = (x: number, y: number, rx: number, ry: number): Stroke => ({
  path: [...arc(x, y, rx, ry, 0, 180), ...arc(x, y, rx, ry, 180, 360).slice(1, -1)],
  closed: true,
});

const MIDDLE = DIGIT_WIDTH / 2;
const edge = BRUSH / 2;
/** Each digit as brush strokes in a box one high, from its lower left corner. */
const DIGITS: Readonly<Record<string, readonly Stroke[]>> = {
  "0": [
    {
      path: [...arc(MIDDLE, 0.7, MIDDLE, 0.3, 0, 180), ...arc(MIDDLE, 0.3, MIDDLE, 0.3, 180, 360)],
      closed: true,
    },
  ],
  "3": [
    { path: arc(MIDDLE, 0.73, MIDDLE - 0.02, 0.27, 165, -90) },
    { path: arc(MIDDLE, 0.3, MIDDLE, 0.3, 90, -165) },
  ],
  "4": [
    { path: [[0.45, 0], [0.45, 1]] }, // prettier-ignore
    { path: [[0.4, 1 - edge], [edge, 0.32]] }, // prettier-ignore
    { path: [[0, 0.22 + edge], [DIGIT_WIDTH, 0.22 + edge]] }, // prettier-ignore
  ],
  "8": [ring(MIDDLE, 0.74, MIDDLE - 0.02, 0.26), ring(MIDDLE, 0.3, MIDDLE, 0.3)],
};

/** The two edges of a stroke: the one on the left of its direction, then the one on the right. */
const edgesOf = ({ path, closed }: Stroke): [left: Spot[], right: Spot[]] => {
  const last = path.length - 1;
  const across = path.map((_, i): Spot => {
    const before = path[i > 0 ? i - 1 : closed ? last : 0]!;
    const after = path[i < last ? i + 1 : closed ? 0 : last]!;
    const [dx, dy] = [after[0] - before[0], after[1] - before[1]];
    const size = Math.hypot(dx, dy);
    return [(-dy / size) * edge, (dx / size) * edge];
  });
  const side = (sign: 1 | -1): Spot[] => {
    const spots = path.map(([x, y], i): Spot => {
      const [ax, ay] = across[i]!;
      return [x + ax * sign, y + ay * sign];
    });
    return closed ? [...spots, spots[0]!] : spots;
  };
  return [side(1), side(-1)];
};

const paintNumber = (b: MeshBuilder, { feet, u, paint }: WallDistance): void => {
  const start = u - numberWidth(feet) / 2;
  [...String(feet)].forEach((digit, i) => {
    const place = ([x, y]: Spot): Point => {
      const along = start + (i * (DIGIT_WIDTH + DIGIT_GAP) + x) * NUMBER_HEIGHT;
      const [px, pz] = offsetPoint(along, OUT);
      return [px, BOTTOM + y * NUMBER_HEIGHT, pz];
    };
    for (const stroke of DIGITS[digit] ?? []) {
      const [left, right] = edgesOf(stroke);
      b.strip(right.map(place), left.map(place), paint);
    }
  });
};

/** Every digit that can be painted. A park with other distances needs its digits drawn first. */
export const PAINTABLE = Object.keys(DIGITS);

export const paintDistances = (b: MeshBuilder): void =>
  WALL_DISTANCES.forEach((distance) => paintNumber(b, distance));
