import { alongArm } from "./alongArm";
import type { PartGeometry, PartSet } from "./assets";

/**
 * Sews together what lies on the shirt or under it: the band around the neck, the undershirt and the
 * arms in the sleeves. In the model files each has its own weights, and its own share of a bigger
 * build. So on strong players the shirt rose over the band, and in a swing the shoulders pushed the
 * shirt through it and the arm through the sleeve. Here every point of them goes where the spot of
 * the shirt beside it goes, whatever the build and the movement.
 */

/** The shirt around the neck, from here up and this far to either side, in metres. */
const LOWEST = 1.36;
const WIDEST = 0.17;

/** Under the band the shirt lies this much further in, all of it up to the first distance. */
const PRESSED = 0.0025;
const [UNDER, BESIDE] = [0.006, 0.02];

/** A place on a triangle, by how much of each corner makes it, and how far away it is. */
interface Spot {
  corners: readonly [number, number, number];
  share: readonly [number, number, number];
  away: number;
}

type Point = readonly [number, number, number];
const pointAt = (values: Float32Array, i: number): Point => [
  values[i * 3],
  values[i * 3 + 1],
  values[i * 3 + 2],
];
const minus = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const between = (value: number): number => Math.min(1, Math.max(0, value));

/** How much of each corner makes the point of a triangle that is nearest to `p`. */
const nearestOn = (p: Point, a: Point, b: Point, c: Point): Point => {
  const [ab, ac, ap] = [minus(b, a), minus(c, a), minus(p, a)];
  const [bb, bc, cc] = [dot(ab, ab), dot(ab, ac), dot(ac, ac)];
  const [pb, pc] = [dot(ap, ab), dot(ap, ac)];
  const size = bb * cc - bc * bc;
  if (size > 1e-14) {
    const v = (cc * pb - bc * pc) / size;
    const w = (bb * pc - bc * pb) / size;
    if (v >= 0 && w >= 0 && v + w <= 1) return [1 - v - w, v, w];
  }
  const alongAB = between(pb / (bb || 1));
  const alongAC = between(pc / (cc || 1));
  const side = minus(c, b);
  const alongBC = between(dot(minus(p, b), side) / (dot(side, side) || 1));
  const edges: Point[] = [
    [1 - alongAB, alongAB, 0],
    [1 - alongAC, 0, alongAC],
    [0, 1 - alongBC, alongBC],
  ];
  const off = ([u, v, w]: Point) => {
    const d = [0, 1, 2].map((k) => a[k] * u + b[k] * v + c[k] * w - p[k]);
    return d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  };
  return edges.reduce((best, edge) => (off(edge) < off(best) ? edge : best));
};

const aroundNeck = ([x, y]: Point): boolean => Math.abs(x) < WIDEST && y > LOWEST;

/** The triangles that touch the neck's surroundings. */
const byTheNeck = (corners: readonly Point[]): boolean => corners.some(aroundNeck);

/** Finds the nearest spot of a part, on the triangles around the neck if nothing else is said. */
const spotsOn = (
  part: PartGeometry,
  wanted: (corners: readonly Point[]) => boolean = byTheNeck,
): ((p: Point) => Spot) => {
  const triangles: {
    corners: Spot["corners"];
    at: readonly [Point, Point, Point];
    middle: Point;
    reach: number;
  }[] = [];
  for (let t = 0; t < part.index.length; t += 3) {
    const corners = [part.index[t], part.index[t + 1], part.index[t + 2]] as const;
    const [a, b, c] = corners.map((corner) => pointAt(part.position, corner));
    if (!wanted([a, b, c])) continue;
    const [x, y, z] = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3);
    const reach = Math.max(...[a, b, c].map((p) => Math.hypot(p[0] - x, p[1] - y, p[2] - z)));
    triangles.push({ corners, at: [a, b, c], middle: [x, y, z], reach });
  }
  return (p) => {
    let best: Spot = { corners: [0, 0, 0], share: [1, 0, 0], away: Infinity };
    for (const { corners, at, middle, reach } of triangles) {
      // Most are too far off to hold the nearest spot.
      const [ox, oy, oz] = [p[0] - middle[0], p[1] - middle[1], p[2] - middle[2]];
      const limit = best.away + reach;
      if (ox * ox + oy * oy + oz * oz >= limit * limit) continue;
      const share = nearestOn(p, ...at);
      const [dx, dy, dz] = [0, 1, 2].map(
        (k) => at[0][k] * share[0] + at[1][k] * share[1] + at[2][k] * share[2] - p[k],
      );
      const away = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (away < best.away) best = { corners, share, away };
    }
    return best;
  };
};

/**
 * The part with the weights and shapes of the shirt beside it, so that both move as one. `held`
 * says how much of a place goes with the shirt, from 0 to 1.
 */
const sewOn = (
  part: PartGeometry,
  shirt: PartGeometry,
  wanted?: (corners: readonly Point[]) => boolean,
  held: (p: Point) => number = () => 1,
): PartGeometry => {
  const spotOf = spotsOn(shirt, wanted);
  const skinIndex = part.skinIndex.slice();
  const skinWeight = part.skinWeight.slice();
  const names = new Set([...part.shapes.keys(), ...shirt.shapes.keys()]);
  const shapes = new Map(
    Array.from(names, (name) => [
      name,
      part.shapes.get(name)?.slice() ?? new Float32Array(part.count * 3),
    ]),
  );
  for (let i = 0; i < part.count; i++) {
    const p = pointAt(part.position, i);
    const hold = held(p);
    if (!hold) continue;
    const { corners, share } = spotOf(p);
    const carried = new Map<number, number>();
    const carry = (from: PartGeometry, vertex: number, amount: number) => {
      for (let k = vertex * 4; k < vertex * 4 + 4; k++) {
        const bone = from.skinIndex[k];
        carried.set(bone, (carried.get(bone) ?? 0) + from.skinWeight[k] * amount);
      }
    };
    carry(part, i, 1 - hold);
    corners.forEach((corner, n) => carry(shirt, corner, share[n] * hold));
    for (const [name, offsets] of shapes) {
      const theirs = shirt.shapes.get(name);
      for (let k = 0; k < 3; k++) {
        const beside = corners.reduce((n, c, m) => n + (theirs?.[c * 3 + k] ?? 0) * share[m], 0);
        offsets[i * 3 + k] += (beside - offsets[i * 3 + k]) * hold;
      }
    }
    const kept = [...carried].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = kept.reduce((all, [, weight]) => all + weight, 0);
    for (let k = 0; k < 4; k++) {
      const [bone, weight] = kept[k] ?? [0, 0];
      skinIndex[i * 4 + k] = bone;
      skinWeight[i * 4 + k] = weight / sum;
    }
  }
  return { ...part, skinIndex, skinWeight, shapes };
};

/** The neck opening as the shirt was cut: how far outside it a place is, seen from above. */
const outsideOpening = ([x, , z]: Point): number => {
  const ahead = z - 0.004;
  const front = 0.081 + 0.026 * between(1 - Math.abs(x) / 0.05);
  return (Math.hypot(x / 0.074, ahead / (ahead > 0 ? front : 0.049)) - 1) * 0.075;
};
/** Skin outside the opening and this far below the nearest place on the band is under the shirt. */
const BELOW = 0.012;

const known = new WeakMap<PartGeometry, PartGeometry>();
// Many different faces meet the same unshaped collar at each detail level.
const bands = new WeakMap<PartGeometry, ReturnType<typeof spotsOn>>();
/**
 * A head without the shoulders that the shirt hides. They move with other bones than the shirt and
 * came through it beside the neck.
 */
export const withoutShoulders = (
  head: PartGeometry,
  band: PartGeometry | undefined,
): PartGeometry => {
  if (!band) return head;
  const done = known.get(head);
  if (done) return done;
  let spotOf = bands.get(band);
  if (!spotOf) {
    spotOf = spotsOn(band);
    bands.set(band, spotOf);
  }
  const highest = band.position.reduce((top, y, i) => (i % 3 === 1 ? Math.max(top, y) : top), 0);
  const hidden = Array.from({ length: head.count }, (_, i) => {
    const p = pointAt(head.position, i);
    if (p[1] > highest - BELOW || outsideOpening(p) < 0) return false;
    const { corners, share } = spotOf(p);
    const height = corners.reduce((sum, c, n) => sum + band.position[c * 3 + 1] * share[n], 0);
    return p[1] < height - BELOW;
  });
  // Decide once per triangle and copy its corners together, in their original order.
  const index = new Uint16Array(head.index.length);
  let count = 0;
  for (let t = 0; t < head.index.length; t += 3) {
    const a = head.index[t];
    const b = head.index[t + 1];
    const c = head.index[t + 2];
    if (hidden[a] && hidden[b] && hidden[c]) continue;
    index[count++] = a;
    index[count++] = b;
    index[count++] = c;
  }
  const out = { ...head, index: index.subarray(0, count) };
  known.set(head, out);
  return out;
};

/** A bigger build widens the shirt this little at the band, and in full this many metres from it. */
const AT_BAND = 0.25;
const FULL = 0.1;
/**
 * The shirt with an opening that stays at the neck. The build shapes of the model files push it out
 * and up by 2 cm, but not the neck, and one could look down inside the back of the shirt.
 */
const closeAtNeck = (shirt: PartGeometry, band: PartGeometry): PartGeometry => {
  const spotOf = spotsOn(band);
  const share = Array.from({ length: shirt.count }, (_, i) => {
    const t = between(spotOf(pointAt(shirt.position, i)).away / FULL);
    return AT_BAND + (1 - AT_BAND) * t * t * (3 - 2 * t);
  });
  const shapes = new Map(shirt.shapes);
  for (const name of ["heavy", "power"]) {
    const offsets = shapes.get(name);
    if (offsets) shapes.set(name, offsets.map((offset, i) => offset * share[(i - (i % 3)) / 3])); // prettier-ignore
  }
  return { ...shirt, shapes };
};

/** The shirt pressed in below the band, so that no fold or coarse edge of it comes out on top. */
export const pressUnder = (shirt: PartGeometry, band: PartGeometry): PartGeometry => {
  const spotOf = spotsOn(band);
  const position = shirt.position.slice();
  for (let i = 0; i < shirt.count; i++) {
    const p = pointAt(shirt.position, i);
    if (!aroundNeck(p)) continue;
    const t = between((spotOf(p).away - UNDER) / (BESIDE - UNDER));
    for (let k = 0; k < 3; k++)
      position[i * 3 + k] -= shirt.normal[i * 3 + k] * PRESSED * (1 - t * t * (3 - 2 * t));
  }
  return { ...shirt, position };
};

/** Along the upper arm, from 0 to 1 at the elbow: the sleeve ends a little before the second. */
const [IN_SLEEVE, OUT] = [0.8, 0.94];
/** An arm lies this much further in where the sleeve covers it. */
const SLIMMER = 0.004;
const inSleeve = ([x, y, z]: Point): number => {
  const along = alongArm(x, y, z);
  const t = between((along - IN_SLEEVE) / (OUT - IN_SLEEVE));
  return x > 0 && along > 0 ? 1 - t * t * (3 - 2 * t) : 0;
};
/** Only whole triangles: far away, some run from the sleeve to the chest, which moves otherwise. */
const sleeve = (corners: readonly Point[]): boolean =>
  corners.every(([x, y, z]) => x > 0 && alongArm(x, y, z) > 0.3);

/** An arm that stays inside its sleeve when the elbow bends and the skin around it swells. */
const putInSleeve = (arm: PartGeometry, shirt: PartGeometry): PartGeometry => {
  const position = arm.position.slice();
  for (let i = 0; i < arm.count; i++) {
    const depth = SLIMMER * inSleeve(pointAt(arm.position, i));
    for (let k = 0; k < 3; k++) position[i * 3 + k] -= arm.normal[i * 3 + k] * depth;
  }
  return { ...sewOn(arm, shirt, sleeve, inSleeve), position };
};

/** One level's clothes, sewn to the shirt. */
export const sewTogether = (parts: PartSet): PartSet => {
  const [band, jersey, vest] = ["collar", "jersey", "undershirt"].map((name) => parts.get(name));
  if (!band || !jersey) return parts;
  const shirt = closeAtNeck(jersey, band);
  const sewn = new Map([...parts, ["collar", sewOn(band, shirt)], ["jersey", pressUnder(shirt, band)]]); // prettier-ignore
  const arm = parts.get("arm");
  if (arm) sewn.set("arm", putInSleeve(arm, shirt));
  if (vest) sewn.set("undershirt", sewOn(vest, shirt));
  return sewn;
};
