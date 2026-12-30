import type { Hand } from "../contract";
import { clamp } from "../math";
import type { Vector } from "./batPhysics";
import type { Pose, Turn } from "./solid";

/**
 * Where people hold their heads. For now one place for each job, measured in the 3D picture as the
 * pitch gets to the plate. Once the movements give a head for every tick, only this file changes.
 */
export interface HeadPose extends Pose {
  /** The joint between neck and skull, in the park. */
  position: Vector;
  turn: Turn;
}

export type Standing =
  | { who: "batter"; bats: Hand; heightCm?: number }
  /**
   * `pitch` is the height in metres at the plate of a pitch that he reaches for. Leave it out for one
   * that the bat has touched, even barely: he stays in his crouch for those.
   */
  | { who: "catcher"; pitch?: number; heightCm?: number }
  | { who: "umpire"; heightCm?: number }
  | { who: "pitcher"; throws: Hand; heightCm?: number };

/** The height of the body that was measured. */
const USUAL = 183;

interface Held {
  at: Vector;
  /** Which way the face points, and the top of the head. */
  face: Vector;
  top: Vector;
}

const v = (x: number, y: number, z: number): Vector => ({ x, y, z });
/**
 * Medians over the 475 pitches of two games (seeds 3 and 42) as they were drawn. From one pitch to
 * the next a batter's head is up to 0.12 m off.
 */
const HELD: Record<Standing["who"], Held> = {
  /** From the right side. The left is its mirror image. */
  batter: { at: v(-0.69, 1.39, -0.13), face: v(0.5, -0.46, -0.72), top: v(0.36, 0.88, -0.3) },
  catcher: { at: v(0, 0.92, 1.6), face: v(0, 0, -1), top: v(0, 1, 0) },
  umpire: { at: v(0.23, 1.25, 2.56), face: v(0, 0, -1), top: v(0, 1, 0) },
  /** A right-hander 0.3 s later, when a ball hit back at him arrives. */
  pitcher: { at: v(-0.66, 1.48, -16.45), face: v(0, 0, 1), top: v(0, 1, 0) },
};

/** A catcher who reaches: his head for a pitch at or below the first height, and from the second on. */
const REACHES = {
  low: { pitch: 0.3, at: v(0, 0.73, 1.42) },
  high: { pitch: 0.65, at: v(0, 0.87, 1.54) },
};
const reaching = (pitch: number): Vector => {
  const { low, high } = REACHES;
  const k = clamp((pitch - low.pitch) / (high.pitch - low.pitch), 0, 1);
  const between = (a: number, b: number) => a + (b - a) * k;
  return v(0, between(low.at.y, high.at.y), between(low.at.z, high.at.z));
};

const cross = (a: Vector, b: Vector): Vector =>
  v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const unit = ({ x, y, z }: Vector): Vector => {
  const length = Math.sqrt(x * x + y * y + z * z);
  return v(x / length, y / length, z / length);
};

/** The turn that points a face, modelled looking along z with its top along y. No sine needed. */
export const facing = (face: Vector, top: Vector): HeadPose["turn"] => {
  const f = unit(face);
  const l = unit(cross(top, f));
  const t = cross(f, l);
  // Each is right for any turn that has its own part large, so take the largest.
  const w = 1 + l.x + t.y + f.z;
  const x = 1 + l.x - t.y - f.z;
  const y = 1 - l.x + t.y - f.z;
  const z = 1 - l.x - t.y + f.z;
  const most = Math.max(w, x, y, z);
  const k = 1 / (2 * Math.sqrt(most));
  if (most === w) return { x: (t.z - f.y) * k, y: (f.x - l.z) * k, z: (l.y - t.x) * k, w: w * k };
  if (most === x) return { x: x * k, y: (l.y + t.x) * k, z: (f.x + l.z) * k, w: (t.z - f.y) * k };
  if (most === y) return { x: (l.y + t.x) * k, y: y * k, z: (t.z + f.y) * k, w: (f.x - l.z) * k };
  return { x: (f.x + l.z) * k, y: (t.z + f.y) * k, z: z * k, w: (l.y - t.x) * k };
};

/** Somebody's head as the pitch gets to the plate. */
export const headAtPitch = (standing: Standing): HeadPose => {
  const { at, face, top } = HELD[standing.who];
  const side =
    standing.who === "batter" ? standing.bats : standing.who === "pitcher" ? standing.throws : "R";
  const mirror = (a: Vector) => (side === "L" ? v(-a.x, a.y, a.z) : a);
  const reaches = standing.who === "catcher" && standing.pitch !== undefined;
  const { x, y, z } = mirror(reaches ? reaching(standing.pitch!) : at);
  return {
    position: v(x, (y * (standing.heightCm ?? USUAL)) / USUAL, z),
    turn: facing(mirror(face), mirror(top)),
  };
};
