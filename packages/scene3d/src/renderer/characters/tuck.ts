import type { Level, PartGeometry } from "./assets";

/** Middle of the skull in the bind pose. Every hat surrounds it. */
export const SKULL = [0, 1.765, 0.045] as const;
export const HATS: ReadonlySet<string> = new Set([
  "cap",
  "helmet",
  "catcher_helmet",
  "hockey_shell",
]);
const UNDER_HATS: ReadonlySet<string> = new Set(["head"]);
export const goesUnder = (part: string): boolean => UNDER_HATS.has(part);

/** Nothing under a hat reaches below this, so the face and neck are never tested. */
const LOWEST = 1.64;
/** Clearance under a hat, in metres. Coarser models cut more corners, so they need more. */
export const HAT_GAP: Record<Level, number> = { near: 0.003, mid: 0.0045, far: 0.011 };
/**
 * Also looks above each vertex, so hair below the brim slopes in under it. The further below, the
 * further it may stand out again.
 */
const LOOK_UP = [0, 0.01, 0.022];
const BACK_LOOK_UP = [...LOOK_UP, 0.036, 0.052, 0.068];
const LOOSEN = 0.12;
const EAR_LOOSEN = 1.2;
const TEMPLE = 0.05;
/** Where ears stick out. A hat rests on them; it doesn't fold them away. */
const byEar = (x: number, z: number): boolean => Math.abs(x) > 0.07 && z > 0.004 && z < 0.06;
const AROUND = 32;
const UP = 20;

const clampIndex = (value: number, size: number) => Math.min(size - 1, Math.max(0, value));
const column = (x: number, z: number) =>
  clampIndex(Math.floor(((Math.atan2(x, z) / Math.PI + 1) / 2) * AROUND), AROUND);
const row = (y: number, r: number) =>
  clampIndex(Math.floor((Math.asin(y / r) / Math.PI + 0.5) * UP), UP);

// In a cell, the longest path from the centre is at most half a column plus half a row.
const HALF_CELL = Math.PI / AROUND + Math.PI / (2 * UP);
const CENTRES = Array.from({ length: AROUND * UP }, (_, i) => {
  const turn = ((((i % AROUND) + 0.5) / AROUND) * 2 - 1) * Math.PI;
  const rise = ((Math.floor(i / AROUND) + 0.5) / UP - 0.5) * Math.PI;
  return [Math.sin(turn) * Math.cos(rise), Math.sin(rise), Math.cos(turn) * Math.cos(rise)];
});

/** What a hat looks like from inside. */
export interface Lining {
  reach(x: number, y: number, z: number): number;
}
/** Distance from the skull's middle to the lining of a hat, by direction. */
export class HatLining implements Lining {
  private readonly cells: number[][] = Array.from({ length: AROUND * UP }, () => []);
  private readonly bounds: Float64Array;
  private readonly corners: Float32Array;

  constructor(position: Float32Array, index: PartGeometry["index"]) {
    this.bounds = new Float64Array((index.length / 3) * 4);
    this.corners = new Float32Array(index.length * 3);
    for (let i = 0; i < index.length; i++) {
      for (let k = 0; k < 3; k++) this.corners[i * 3 + k] = position[index[i] * 3 + k] - SKULL[k];
    }
    for (let t = 0; t < index.length / 3; t++) this.file(t);
  }

  /** Lists a triangle under every direction cell it may cover. */
  private file(triangle: number): void {
    const c = this.corners.subarray(triangle * 9, triangle * 9 + 9);
    // The angular cells are deliberately broad at the crown and the back seam.
    // Bound the triangle by a sphere about its first corner. The extra margin
    // covers the barycentric tolerance in cast, even just beyond a vertex.
    const x = c[0],
      y = c[1],
      z = c[2];
    const square = (i: number) => (c[i] - x) ** 2 + (c[i + 1] - y) ** 2 + (c[i + 2] - z) ** 2;
    const radiusSquared = Math.max(square(3), square(6)) * 1.001;
    const tangentSquared = x * x + y * y + z * z - radiusSquared;
    const tangent = tangentSquared > 0 ? Math.sqrt(tangentSquared) : -Infinity;
    this.bounds.set([x, y, z, tangent], triangle * 4);
    // Widen the tangent cone by half a cell. Even the nearest edge of a cell outside
    // this cone cannot see the triangle, so its rays need never check this sphere.
    const limit = tangent * Math.cos(HALF_CELL) - Math.sqrt(radiusSquared) * Math.sin(HALF_CELL);
    const columns: number[] = [];
    const rows: number[] = [];
    for (let i = 0; i < 9; i += 3) {
      columns.push(column(c[i], c[i + 2]));
      rows.push(row(c[i + 1], Math.hypot(c[i], c[i + 1], c[i + 2])));
    }
    const low = Math.min(...rows);
    const high = Math.max(...rows);
    const left = Math.min(...columns);
    const right = Math.max(...columns);
    // Close to the crown a triangle can span any angle, and behind the head angles wrap around.
    const whole = high >= UP - 4 || right - left > AROUND / 2;
    for (let r = Math.max(0, low - 1); r <= Math.min(UP - 1, high + 1); r++) {
      const from = whole ? 0 : left - 1;
      const to = whole ? AROUND - 1 : right + 1;
      for (let k = from; k <= to; k++) {
        const cell = r * AROUND + ((k + AROUND) % AROUND);
        const [dx, dy, dz] = CENTRES[cell];
        if (dx * x + dy * y + dz * z >= limit) this.cells[cell].push(triangle);
      }
    }
  }

  /** Metres to the nearest hat surface along a direction, or Infinity when it is open there. */
  reach(x: number, y: number, z: number): number {
    const r = Math.hypot(x, y, z);
    if (r === 0) return Infinity;
    const [dx, dy, dz] = [x / r, y / r, z / r];
    const bounds = this.bounds;
    let nearest = Infinity;
    for (const t of this.cells[row(dy, 1) * AROUND + column(dx, dz)]) {
      // A ray reaching the sphere projects its center at least as far as the tangent.
      const o = t * 4;
      if (dx * bounds[o] + dy * bounds[o + 1] + dz * bounds[o + 2] < bounds[o + 3]) continue;
      const hit = this.cast(t * 9, dx, dy, dz);
      if (hit > 0 && hit < nearest) nearest = hit;
    }
    return nearest;
  }

  /** Möller–Trumbore from the origin; −1 for a miss. */
  private cast(o: number, dx: number, dy: number, dz: number): number {
    const c = this.corners;
    const e1x = c[o + 3] - c[o];
    const e1y = c[o + 4] - c[o + 1];
    const e1z = c[o + 5] - c[o + 2];
    const e2x = c[o + 6] - c[o];
    const e2y = c[o + 7] - c[o + 1];
    const e2z = c[o + 8] - c[o + 2];
    const px = dy * e2z - dz * e2y;
    const py = dz * e2x - dx * e2z;
    const pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) return -1;
    const u = -(c[o] * px + c[o + 1] * py + c[o + 2] * pz) / det;
    if (u < -1e-4 || u > 1.0001) return -1;
    const qx = -(c[o + 1] * e1z - c[o + 2] * e1y);
    const qy = -(c[o + 2] * e1x - c[o] * e1z);
    const qz = -(c[o] * e1y - c[o + 1] * e1x);
    const v = (dx * qx + dy * qy + dz * qz) / det;
    if (v < -1e-4 || u + v > 1.0001) return -1;
    return (e2x * qx + e2y * qy + e2z * qz) / det;
  }
}

type HatMesh = Pick<PartGeometry, "position" | "index">;
const regular = new WeakMap<HatMesh, HatLining>();
const reflected = new WeakMap<HatMesh, HatLining>();

/** Each model level owns its mesh. Only the unmodified one can be shared by different players. */
export const liningFor = (part: HatMesh, position: Float32Array, mirrored: boolean): HatLining => {
  const cache = mirrored ? reflected : regular;
  const fixed = position === part.position;
  const known = fixed && cache.get(part);
  if (known) return known;
  const points = mirrored ? position.map((v, i) => (i % 3 === 0 ? -v : v)) : position;
  const lining = new HatLining(points, part.index);
  if (fixed) cache.set(part, lining);
  return lining;
};

const directions = new WeakMap<Lining, Lining>();
const FINE = { around: 256, up: 128 };
/**
 * Remembers how far away a hat is in every direction it was asked about, to about two millimetres
 * along the hat. That is enough for hair, which asks tens of thousands of times.
 */
export const remembered = (hat: Lining): Lining => {
  const previous = directions.get(hat);
  if (previous) return previous;
  const { around, up } = FINE;
  const known = new Float32Array(around * up).fill(NaN);
  const result: Lining = {
    reach: (x, y, z) => {
      const flat = Math.hypot(x, z);
      const across = Math.min(around - 1, Math.floor((Math.atan2(x, z) / Math.PI + 1) * 0.5 * around)); // prettier-ignore
      const high = Math.min(up - 1, Math.floor((Math.atan2(y, flat) / Math.PI + 0.5) * up));
      const cell = high * around + across;
      if (Number.isNaN(known[cell])) {
        const turn = (((across + 0.5) / around) * 2 - 1) * Math.PI;
        const rise = ((high + 0.5) / up - 0.5) * Math.PI;
        const wide = Math.cos(rise);
        known[cell] = hat.reach(Math.sin(turn) * wide, Math.sin(rise), Math.cos(turn) * wide);
      }
      return known[cell];
    },
  };
  directions.set(hat, result);
  return result;
};

/** Presses the scalp inside the hat, whatever the head's shape or level of detail. */
export const tuckUnder = (
  position: Float32Array,
  hat: Lining,
  gap: number,
  /** Metres that hair may stand out again for every metre below the hat. */
  looseness = LOOSEN,
): Float32Array => {
  const out = position.slice();
  for (let i = 0; i < out.length; i += 3) {
    const ear = byEar(out[i], out[i + 2]);
    if (out[i + 1] < LOWEST) continue;
    const x = out[i] - SKULL[0];
    const y = out[i + 1] - SKULL[1];
    const z = out[i + 2] - SKULL[2];
    const r = Math.hypot(x, y, z);
    let limit = Infinity;
    const lifts = out[i + 2] < TEMPLE ? BACK_LOOK_UP : LOOK_UP;
    const loosen = ear ? EAR_LOOSEN : looseness;
    for (const lift of lifts) {
      limit = Math.min(limit, hat.reach(x, y + lift, z) + Math.max(0, lift - 0.01) * loosen);
    }
    if (r <= limit - gap) continue;
    const k = (limit - gap) / r;
    out[i] = SKULL[0] + x * k;
    out[i + 1] = SKULL[1] + y * k;
    out[i + 2] = SKULL[2] + z * k;
  }
  return out;
};

/** The skin of a head goes down behind the jersey's buttons: from here on it leans back … */
const CHEST = 1.49;
const CHEST_FADE = 0.05;
/** … this far, so that no shirt shows it. Shirts of slim people lie closer still. */
const CHEST_BACK = 0.018;
const SLIM_BACK = 0.012;

/** Keeps the skin below the collar behind the shirt. */
export const tuckChest = (position: Float32Array, lean = 0): Float32Array => {
  const out = position.slice();
  for (let i = 0; i < out.length; i += 3) {
    const share = Math.min(1, (CHEST - out[i + 1]) / CHEST_FADE);
    if (share <= 0 || out[i + 2] < 0.05) continue;
    out[i + 2] -= share * CHEST_BACK + Math.min(1, share * 2) * SLIM_BACK * Math.max(0, lean);
  }
  return out;
};
