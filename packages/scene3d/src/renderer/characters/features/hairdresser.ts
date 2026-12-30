import { BufferAttribute, BufferGeometry, type Color } from "three";

import { EXPRESSIONS } from "../expression";
import type { Vector } from "./hairFall";
import type { Hold } from "./hairSwing";

/**
 * What a beard goes along with. A blink moves no hair. three's own morph targets would take seven
 * times the memory, which phones don't have.
 */
export const PULLS = [
  "smile",
  "frown",
  "press",
  "open",
  "chew",
  "wince",
  "pucker",
  "puff",
] as const;
/** Metres; no face pulls its skin further than this. */
export const PULLED = 0.03;

export interface Strand {
  points: readonly Vector[];
  /** What each point follows, or all of them. */
  holds: Hold | ((t: number) => Hold);
  /** Which way the hair around it faces, for the light. */
  normal: Vector;
  color: Color;
  /** How much light there is at its root and at its tip. */
  light: readonly [root: number, tip: number];
  /** Metres. */
  wide: number;
  /** The corner of the skin that it follows when the face moves. */
  follows?: number;
}

const byte = (share: number): number => Math.round(share * 127);
type Bytes = Int8Array | Uint8Array | Float32Array | Uint32Array;
/** The same numbers, with room for more. */
const larger = <T extends Bytes>(numbers: T): T => {
  const Kind = numbers.constructor as new (length: number) => T;
  const more = new Kind(numbers.length * 2);
  more.set(numbers);
  return more;
};
/** Corners there is room for at first, which is enough for most. */
const ROOM = 16_384;

/** Collects single hairs, and the solid hair under them, into one shape. */
export class Hairdresser {
  private position = new Float32Array(ROOM * 3);
  private normal = new Int8Array(ROOM * 4);
  /** Which way a hair runs, and on which side of it a corner is: -1, 1, or 0 for solid hair. */
  private along = new Int8Array(ROOM * 4);
  private tone = new Uint8Array(ROOM * 4);
  private wide = new Float32Array(ROOM);
  private bones = new Uint8Array(ROOM * 4);
  private weights = new Uint8Array(ROOM * 4);
  private follows = new Uint32Array(ROOM);
  private index = new Uint32Array(ROOM * 3);
  private corners = 0;
  private drawn = 0;
  /** How much the next hair shines, 0 to 1. */
  gloss = 1;

  get empty(): boolean {
    return this.drawn === 0;
  }

  private grow(): void {
    this.position = larger(this.position);
    this.normal = larger(this.normal);
    this.along = larger(this.along);
    this.tone = larger(this.tone);
    this.wide = larger(this.wide);
    this.bones = larger(this.bones);
    this.weights = larger(this.weights);
    this.follows = larger(this.follows);
  }

  private add(
    at: Vector,
    normal: Vector,
    along: Vector,
    side: number,
    wide: number,
    color: Color,
    light: number,
    [bones, weights]: Hold,
    follows: number,
  ): number {
    const i = this.corners++;
    if (i >= this.wide.length) this.grow();
    const four = i * 4;
    for (let k = 0; k < 3; k++) {
      this.position[i * 3 + k] = at[k];
      this.normal[four + k] = byte(normal[k]);
      this.along[four + k] = byte(along[k]);
    }
    this.along[four + 3] = byte(side);
    this.tone[four] = 255 * Math.sqrt(Math.min(1, color.r * light)) + 0.5;
    this.tone[four + 1] = 255 * Math.sqrt(Math.min(1, color.g * light)) + 0.5;
    this.tone[four + 2] = 255 * Math.sqrt(Math.min(1, color.b * light)) + 0.5;
    this.tone[four + 3] = 255 * this.gloss;
    this.wide[i] = wide;
    // Rounding must not make anything shrink or grow, so the largest makes up for it.
    let [left, most] = [255, 0];
    for (let k = 0; k < bones.length; k++) {
      this.bones[four + k] = bones[k];
      const weight = Math.round(weights[k] * 255);
      this.weights[four + k] = weight;
      left -= weight;
      if (weights[k] > weights[most]) most = k;
    }
    this.weights[four + most] += left;
    this.follows[i] = follows;
    return i;
  }

  /** A corner of solid hair, which runs along `along`. */
  corner(
    at: Vector,
    normal: Vector,
    along: Vector,
    color: Color,
    light: number,
    hold: Hold,
    follows = 0,
  ): number {
    // prettier-ignore
    return this.add(at, normal, along, 0, 0, color, light, hold, follows);
  }
  triangle(a: number, b: number, c: number): void {
    if (this.drawn + 3 > this.index.length) this.index = larger(this.index);
    this.index[this.drawn++] = a;
    this.index[this.drawn++] = b;
    this.index[this.drawn++] = c;
  }

  /** One hair, or a few that stick together: a ribbon that always turns its flat side to you. */
  strand({ points, holds, normal, color, light, wide, follows = 0 }: Strand): void {
    const last = points.length - 1;
    let before = -1;
    for (let i = 0; i <= last; i++) {
      const t = i / last;
      const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(last, i + 1)]];
      const along: Vector = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const long = Math.hypot(...along) || 1;
      along.forEach((value, k) => (along[k] = value / long));
      const hold = typeof holds === "function" ? holds(t) : holds;
      const shade = light[0] + (light[1] - light[0]) * t;
      const half = (wide / 2) * (1 - 0.55 * t * t);
      const corner = (side: number) =>
        this.add(points[i], normal, along, side, half, color, shade, hold, follows);
      if (i === last) {
        this.triangle(before, before + 1, corner(0));
        break;
      }
      const left = corner(-1);
      corner(1);
      if (before >= 0) {
        this.triangle(before, before + 1, left);
        this.triangle(left, before + 1, left + 1);
      }
      before = left;
    }
  }

  /** `moves` are the shapes that the skin under it can take, in the order of `EXPRESSIONS`. */
  finish(moves?: readonly { getComponent(i: number, k: number): number }[]): BufferGeometry {
    const { corners } = this;
    const geometry = new BufferGeometry();
    const give = (name: string, numbers: Bytes, size: number, share = true) =>
      geometry.setAttribute(
        name,
        new BufferAttribute(numbers.slice(0, corners * size), size, share),
      );
    give("position", this.position, 3, false);
    give("normal", this.normal, 4);
    give("along", this.along, 4);
    give("tone", this.tone, 4);
    give("wide", this.wide, 1, false);
    give("skinIndex", this.bones, 4, false);
    give("skinWeight", this.weights, 4);
    const Index = corners > 65_535 ? Uint32Array : Uint16Array;
    geometry.setIndex(new BufferAttribute(new Index(this.index.subarray(0, this.drawn)), 1));
    if (moves)
      PULLS.forEach((name, n) => {
        const move = moves[EXPRESSIONS.indexOf(name)];
        const pull = new Int8Array(corners * 4);
        for (let i = 0; i < corners; i++)
          for (let k = 0; k < 3; k++) {
            const share = move.getComponent(this.follows[i], k) / PULLED;
            pull[i * 4 + k] = byte(Math.min(1, Math.max(-1, share)));
          }
        geometry.setAttribute(`pull${n}`, new BufferAttribute(pull, 4, true));
      });
    return geometry;
  }
}
