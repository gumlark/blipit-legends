import type { PitchKind, PlayerId } from "../contract";
import { clamp, hypot } from "../math";
import { drawNormal } from "../random";

interface Shape {
  rpm: number;
  run: [number, number];
  rise: [number, number, number];
}

/** Between pitchers of the same grip, after removing within-pitcher variance.
 * Run and rise are conditional on the pitcher's arm slot. See docs/realism-pitch.md. */
const SHAPE: Record<PitchKind, Shape> = {
  fastball: { rpm: 138, run: [1.538, 3.356], rise: [1.285, 0.382, 2.107] },
  sinker: { rpm: 133, run: [-0.268, 2.975], rise: [4.047, 0.747, 3.568] },
  cutter: { rpm: 208, run: [0.981, 1.765], rise: [0.273, -0.876, 3.067] },
  slider: { rpm: 186, run: [-0.216, 2.585], rise: [-0.408, -0.337, 3.31] },
  curveball: { rpm: 299, run: [-2.546, 4.057], rise: [-1.55, -0.288, 4.096] },
  changeup: { rpm: 312, run: [1.02, 2.46], rise: [2.603, -1.286, 3.65] },
  splitter: { rpm: 351, run: [0.723, 3.841], rise: [1.847, -1.279, 2.363] },
};

// Clip the enduring style, never an already thrown or saved pitch.
const bounded = (value: number, sd: number) => clamp(value, -2 * sd, 2 * sd);
const trait = (id: PlayerId, key: string, kind?: PitchKind) =>
  drawNormal(0, ["delivery", id, key, kind ?? "all"]);

/** mph relative to the usual pitch. A pitcher's overall velocity already comes from ratings. */
export const gripSpeed = (id: PlayerId, kind: PitchKind): number =>
  1.738 * bounded(trait(id, "speed", kind), 1);

/** How far a pitcher's own way of holding this pitch goes from the usual one, about -1 to 1. */
export const gripOf = (id: PlayerId, kind: PitchKind): number =>
  0.4 * bounded(trait(id, "grip", kind), 1);

const HIGHEST = 0.529;
/** Feet by which someone lets go of the ball higher than others, whatever the pitch. */
const heightOf = (id: PlayerId): number =>
  bounded(0.248 * trait(id, "side") + 0.467 * trait(id, "height"), HIGHEST);
/** A pitcher's arm slot, from -1, the lowest there is, to 1, the highest. For pictures of him. */
export const armSlot = (id: PlayerId): number => heightOf(id) / (2 * HIGHEST);

/** One arm slot and extension across a pitcher's repertoire, a different shape per grip.
 * No game seed, pitch number, team, name or handedness enters the profile. */
export const pitchStyle = (id: PlayerId, kind: PitchKind) => {
  const side = trait(id, "side");
  const high = trait(id, "height");
  const height = heightOf(id);
  const slot = height / HIGHEST;
  const {
    rpm,
    run: [a, b],
    rise: [c, d, e],
  } = SHAPE[kind];
  const lateral = trait(id, "run", kind);
  return {
    x: 0.682 * bounded(side, 1),
    height,
    extension: bounded(-0.052 * side - 0.002 * high + 0.404 * trait(id, "extension"), 0.408),
    mph: gripSpeed(id, kind),
    rpm: rpm * bounded(trait(id, "spin", kind), 1),
    run: bounded(a * slot + b * lateral, hypot(a, b)),
    rise: bounded(
      c * slot + d * lateral + e * trait(id, "rise", kind),
      Math.sqrt(c * c + d * d + e * e),
    ),
  };
};
