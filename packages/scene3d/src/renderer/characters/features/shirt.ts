import { type BufferGeometry, Matrix4, type Skeleton, Vector3 } from "three";

import { aside, headFallAt, MIDDLE, outward, type Vector } from "./hairFall";

/** The part of a shirt that hair can reach: heights, and how far out the shoulders go. */
const LOW = 1.36;
const HIGH = 1.64;
const WIDEST = 0.24;
const TABLE = { low: 1.38, step: 0.01, rows: 38, turn: 7.5, columns: 25 };
/** Metres out for every metre up at which hair starts to come away from the neck above a collar. */
const LEAD = 2;
/** How much it comes in again for every metre below something that stands out. */
const RETURN = 0.25;
/** Metres; hair gets from the neck onto the shirt in a curve of about this size. */
const EASY = 0.012;

/** Metres between the places where a shirt is felt, and how far each one is felt. */
const APART = 0.025;
const FELT = 0.055;
/** Whatever is further inside than this got there some other way than by falling. */
const DEEPEST = 0.07;

interface Spot {
  rest: Vector3;
  normal: Vector3;
  bones: number[];
  weights: number[];
}
const now = new Matrix4();
const DEGREES = 180 / Math.PI;

/** The shirt of one person, for hair to lie on: in the pose it was made in, and in any other. */
export class Shirt {
  private readonly table: Float32Array;
  private readonly spots: Spot[] = [];
  private readonly bones: number[];
  private readonly matrices: Matrix4[] = [];
  /** Where each spot is in the world, now that the body has its pose, and which way it faces. */
  private readonly posed: Float64Array;
  private everPosed = false;

  /** `worn` is the jersey with its collar, in the wearer's own shape. */
  constructor(
    worn: BufferGeometry,
    private readonly body: Skeleton | null = null,
  ) {
    this.table = drape(worn);
    this.feel(worn);
    this.bones = [...new Set(this.spots.flatMap(({ bones }) => bones))];
    for (const bone of this.bones) this.matrices[bone] = new Matrix4();
    this.posed = new Float64Array(this.spots.length * 6);
  }

  /**
   * Which places somebody could touch who can reach that far from there, in the bind pose. They are
   * at least `apart` from each other.
   */
  within(reach: number, from: readonly Vector3[], apart: number): number[] {
    const found: number[] = [];
    this.spots.forEach(({ rest }, i) => {
      if (!from.some((at) => at.distanceTo(rest) < reach)) return;
      if (found.every((k) => this.spots[k].rest.distanceTo(rest) >= apart)) found.push(i);
    });
    return found;
  }

  /** Six numbers for each of these places, now that it is posed: where it is and how it faces. */
  placesOf(which: readonly number[], out: Float64Array): void {
    which.forEach((i, k) => {
      for (let n = 0; n < 6; n++) out[k * 6 + n] = this.posed[i * 6 + n];
    });
  }

  /** Picks corners all over it that are about equally far apart. */
  private feel({ attributes }: BufferGeometry): void {
    const { position, normal, skinIndex, skinWeight } = attributes;
    const outer: { rest: Vector3; normal: Vector3 }[] = [];
    for (let i = 0; i < position.count; i++) {
      const rest = new Vector3().fromBufferAttribute(position, i);
      const flat = Math.hypot(rest.x, rest.z - MIDDLE[2]);
      if (rest.y < LOW || rest.y > HIGH || flat > WIDEST) continue;
      const n = new Vector3().fromBufferAttribute(normal, i);
      // The lining of a collar faces the neck.
      if ((n.x * rest.x + n.z * (rest.z - MIDDLE[2])) / flat + Math.max(0, n.y) < 0.2) continue;
      outer.push({ rest, normal: n });
      if (this.spots.some((spot) => spot.rest.distanceTo(rest) < APART)) continue;
      const [bones, weights]: [number[], number[]] = [[], []];
      for (let k = 0; k < 4; k++) {
        const weight = skinWeight.getComponent(i, k);
        if (weight < 0.02) continue;
        bones.push(skinIndex.getComponent(i, k));
        weights.push(weight);
      }
      // They have to add up to one, or the shirt would stay behind far from the middle of the park.
      const held = weights.reduce((sum, weight) => sum + weight, 0);
      this.spots.push({ rest, normal: n.clone(), bones, weights: weights.map((w) => w / held) });
    }
    // One corner alone may be in a crease, and face aside.
    for (const spot of this.spots) {
      spot.normal.set(0, 0, 0);
      for (const { rest, normal: faces } of outer)
        if (rest.distanceTo(spot.rest) < APART) spot.normal.add(faces);
      spot.normal.normalize();
    }
  }

  /** How far hanging hair is from the middle line of the head, where the shirt holds it off. */
  fallAt(around: number, y: number): number {
    const { low, step, rows, turn, columns } = TABLE;
    const [across, up] = [aside(around) / turn, Math.max(0, (y - low) / step)];
    if (up >= rows - 1) return headFallAt(around, y);
    const [column, row] = [Math.min(columns - 2, Math.floor(across)), Math.floor(up)];
    const at = row * columns + column;
    const [s, t] = [across - column, up - row];
    const above = this.table[at + columns] * (1 - s) + this.table[at + columns + 1] * s;
    return (this.table[at] * (1 - s) + this.table[at + 1] * s) * (1 - t) + above * t;
  }
  /** A place in hair that hangs still, that far from whatever it hangs on. */
  hangAt(around: number, y: number, out: number): Vector {
    return outward(around, y, this.fallAt(around, y) + out);
  }

  /** Call once the body has its pose. Both hair and a beard do so in every picture. */
  pose(): void {
    const { body, matrices, posed } = this;
    if (!body) return;
    let moved = !this.everPosed;
    this.everPosed = true;
    for (const bone of this.bones) {
      body.bones[bone].updateWorldMatrix(true, false);
      now.multiplyMatrices(body.bones[bone].matrixWorld, body.boneInverses[bone]);
      if (matrices[bone].equals(now)) continue;
      matrices[bone].copy(now);
      moved = true;
    }
    if (!moved) return;
    // Written out, because this is asked of every shirt with long hair on it, sixty times a second.
    this.spots.forEach(({ rest, normal, bones, weights }, i) => {
      let [x, y, z, nx, ny, nz] = [0, 0, 0, 0, 0, 0];
      for (let k = 0; k < bones.length; k++) {
        const e = matrices[bones[k]].elements;
        const weight = weights[k];
        x += weight * (e[0] * rest.x + e[4] * rest.y + e[8] * rest.z + e[12]);
        y += weight * (e[1] * rest.x + e[5] * rest.y + e[9] * rest.z + e[13]);
        z += weight * (e[2] * rest.x + e[6] * rest.y + e[10] * rest.z + e[14]);
        const ox = e[0] * normal.x + e[4] * normal.y + e[8] * normal.z;
        const oy = e[1] * normal.x + e[5] * normal.y + e[9] * normal.z;
        const oz = e[2] * normal.x + e[6] * normal.y + e[10] * normal.z;
        const share = weight / (Math.sqrt(ox * ox + oy * oy + oz * oz) || 1);
        nx += share * ox;
        ny += share * oy;
        nz += share * oz;
      }
      const long = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      const at = i * 6;
      posed[at] = x;
      posed[at + 1] = y;
      posed[at + 2] = z;
      posed[at + 3] = nx / long;
      posed[at + 4] = ny / long;
      posed[at + 5] = nz / long;
    });
  }

  /**
   * Moves a place in the world straight away from the cloth until it is `off` metres from it.
   * `behind` is how far the shirt has yet to come to where it was posed.
   */
  push(place: Vector3, off: number, behind: Vector3): void {
    const { posed } = this;
    const px = place.x - behind.x;
    const py = place.y - behind.y;
    const pz = place.z - behind.z;
    let sum = 0;
    let deep = 0;
    let x = 0;
    let y = 0;
    let z = 0;
    // Asked hundreds of times for every picture.
    for (let i = 0; i < posed.length; i += 6) {
      const dy = py - posed[i + 1];
      if (dy > FELT || dy < -FELT) continue;
      const dx = px - posed[i];
      const dz = pz - posed[i + 2];
      const near = 1 - (dx * dx + dy * dy + dz * dz) / (FELT * FELT);
      if (near <= 0) continue;
      const share = near * near;
      sum += share;
      deep += share * (dx * posed[i + 3] + dy * posed[i + 4] + dz * posed[i + 5]);
      x += share * posed[i + 3];
      y += share * posed[i + 4];
      z += share * posed[i + 5];
    }
    if (sum < 1e-4) return;
    const inside = off - deep / sum;
    if (inside <= 0 || inside > DEEPEST) return;
    // It is felt less and less past its edge at the neck.
    const far = (inside * Math.min(1, sum / 0.25)) / (Math.hypot(x, y, z) || 1);
    place.x += x * far;
    place.y += y * far;
    place.z += z * far;
  }
}

/** For every direction and height, how far from the middle hair hangs that lies on this shirt. */
const drape = ({ attributes: { position }, index }: BufferGeometry): Float32Array => {
  const { low, step, rows, turn, columns } = TABLE;
  const shirt = new Float32Array(rows * columns);
  const corners = Array.from({ length: position.count }, (_, i) => {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i) - MIDDLE[2]];
    // From the middle of the back, so that only the front has a seam.
    return [(Math.atan2(x, -z) * DEGREES) / turn, (y - low) / step, Math.hypot(x, z)];
  });
  const wide = WIDEST;
  for (let t = 0; t < index!.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => corners[index!.getX(t + k)]);
    if (Math.max(a[1], b[1], c[1]) < 0 || Math.min(a[2], b[2], c[2]) > wide) continue;
    const [left, right] = [Math.min(a[0], b[0], c[0]), Math.max(a[0], b[0], c[0])];
    if (right - left > columns - 1) continue;
    const whole = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(whole) < 1e-9) continue;
    const [bottom, top] = [Math.min(a[1], b[1], c[1]), Math.max(a[1], b[1], c[1])];
    for (let row = Math.max(0, Math.ceil(bottom)); row <= Math.min(rows - 1, top); row++)
      for (let column = Math.ceil(left); column <= right; column++) {
        const s = ((column - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (row - a[1])) / whole;
        const r = ((b[0] - a[0]) * (row - a[1]) - (column - a[0]) * (b[1] - a[1])) / whole;
        if (s < 0 || r < 0 || s + r > 1) continue;
        const flat = Math.min(wide, a[2] + (b[2] - a[2]) * s + (c[2] - a[2]) * r);
        const at = row * columns + (columns - 1 - Math.abs(column));
        shirt[at] = Math.max(shirt[at], flat);
      }
  }
  return shirt.map((_, i) => {
    const [row, column] = [Math.floor(i / columns), i % columns];
    let cloth = 0;
    for (let other = 0; other < rows; other++) {
      const far = Math.abs(row - other) * step * (other < row ? LEAD : RETURN);
      cloth = Math.max(cloth, shirt[other * columns + column] - far);
    }
    const head = headFallAt(column * turn, low + row * step);
    return cloth ? (head + cloth + Math.hypot(head - cloth, EASY)) / 2 : head;
  });
};
