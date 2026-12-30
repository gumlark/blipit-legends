import { type PerspectiveCamera, Vector3 } from "three";

/**
 * Which part of the lawn a camera sees at a size at which single blades show, as rows of cells. Every
 * cell of the park has its own tuft, so whatever the lens does, blades stay where they are: only the
 * rows that are drawn change.
 */
export interface TurfRows {
  /** Whether rows run from side to side of the park and follow each other away from home, or the other way. */
  alongX: boolean;
  /** First row and how many, in steps of `every`: a view that runs far across the lawn skips rows. */
  first: number;
  rows: number;
  every: number;
  /** How many of the rows that the next larger step skips are still there. */
  between: number;
  /** Metres along the first row where its cells begin, how much farther they do for each metre on, and how many. */
  start: number;
  slope: number;
  cells: number;
}

/** The picture's edge, corners included: where to look for the ends of what it shows. */
const EDGE = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => [x, y] as const));
const ray = new Vector3();

/** `cell` metres to a side, from `near` to `far` metres from the camera, and `most` cells in all. */
export const rowsInView = (
  camera: PerspectiveCamera,
  { cell, near, far, most, spread }: { cell: number; near: number; far: number; most: number; spread: number }, // prettier-ignore
): TurfRows | null => {
  const { x, y, z } = camera.position;
  if (y <= 0 || far <= y) return null;
  // On the ground, from right below the camera.
  const reach = Math.sqrt(far * far - y * y);
  const least = Math.sqrt(Math.max(0, near * near - y * y));
  const seen = EDGE.map(([u, v]) => {
    ray.set(u, v, 0.5).applyMatrix4(camera.projectionMatrixInverse).transformDirection(camera.matrixWorld); // prettier-ignore
    const flat = Math.hypot(ray.x, ray.z) || 1e-6;
    const hits = ray.y < 0 ? (y * flat) / -ray.y : Infinity;
    return { dx: ray.x / flat, dz: ray.z / flat, hits };
  });
  if (seen.every(({ hits }) => hits > reach) || seen.every(({ hits }) => hits < least)) return null; // prettier-ignore
  const middle = seen[4]!;
  const alongX = Math.abs(middle.dz) >= Math.abs(middle.dx);
  // On the way that rows follow each other, and across it.
  const ways = seen.map(({ dx, dz, hits }) => ({ on: alongX ? dz : dx, across: alongX ? dx : dz, hits })); // prettier-ignore
  const sign = Math.sign(alongX ? middle.dz : middle.dx) || 1;
  const oneWay = ways.every(({ on }) => on * sign > 0.2);
  const spots = ways.map(({ on, across, hits }) => {
    const far = Math.max(Math.min(hits, reach), oneWay ? least : 0);
    return [on * far, across * far] as const;
  });
  const ons = spots.map(([on]) => on);
  // The far edge is part of a circle, which bulges between the corners.
  const bulge = Math.max(...ways.map(({ on, hits }) => (hits >= reach ? Math.abs(on) : 0)), 0);
  if (bulge && oneWay) ons.push(sign * reach * Math.min(1, bulge));
  const slope = oneWay ? (alongX ? middle.dx / middle.dz : middle.dz / middle.dx) : 0;
  const sides = spots.map(([on, across]) => across - on * slope);
  const [low, high] = [Math.min(...ons) - spread, Math.max(...ons) + spread];
  const [left, right] = [Math.min(...sides) - spread, Math.max(...sides) + spread];
  const cells = Math.min(most, Math.ceil((right - left) / cell) + 1);
  const wanted = ((high - low) / cell + 3) * cells / most; // prettier-ignore
  const every = 2 ** Math.max(0, Math.ceil(Math.log2(wanted)));
  const [on, across] = alongX ? [z, x] : [x, z];
  const first = Math.floor((on + low) / cell / every);
  // As many as there are to be seen, and no more than are allowed.
  const rows = Math.min(
    Math.ceil((on + high) / cell / every) - first + 1,
    Math.floor(most / cells),
  );
  const begins = first * every * cell - on;
  return {
    ...{ alongX, first: first * every, rows, every, cells, slope },
    between: every === 1 ? 1 : Math.min(1, 2 * (1 - wanted / every)),
    start: across + left + begins * slope,
  };
};
