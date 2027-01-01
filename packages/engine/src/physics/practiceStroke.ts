import type { Triple } from "../contract";
import { atan2, cos, radians, sin } from "../math";
import type { BatPhysics, Vector } from "./batPhysics";
import { add, BAT, cross, dot, scale } from "./impact";
import type { BatInterval } from "./measuredSwing";
import { plate } from "./pitchFlight3d";

/** Approved middle motion, right-handed. Milliseconds from the scheduled cut,
 * then two positions in metres [toward pitcher, up, away from hitter]. */
export type PracticeStrokeRow = readonly [
  ms: number,
  knob: Readonly<Triple>,
  tip: Readonly<Triple>,
];

// The rig measures its target 620 mm beyond the lower grip, 70 mm up
// from the knob. This is an aiming reference, independent of restitution.
const TARGET = 0.07 + 0.62;
const field = ([forward, up, away]: Readonly<Triple>): Vector => ({ x: away, y: up, z: -forward });
const length = (v: Vector) => Math.sqrt(dot(v, v));

/** Prepare once when the drill opts in. Timing stays on the original clock.
 * Only the collision solver compares the scheduled cut with the actual pitch. */
export function practiceStroke(
  rows: readonly PracticeStrokeRow[],
): NonNullable<BatPhysics["measuredBat"]> {
  const poses = rows.map(([ms, knob, tip]) => {
    const start = field(knob);
    const axis = add(field(tip), start, -1);
    const size = length(axis);
    if (!(size > 0 && Number.isFinite(size) && Number.isFinite(ms))) {
      throw new RangeError("Invalid practice bat sample");
    }
    const direction = scale(axis, 1 / size);
    return { offset: ms / 1000, direction, pivot: add(start, direction, BAT.pivot) };
  });
  const zero = poses.find((pose) => pose.offset === 0);
  if (!zero || poses.length < 2) throw new RangeError("Practice stroke needs a path through zero");
  const target = add(zero.pivot, zero.direction, TARGET - BAT.pivot);
  const path = poses.slice(1).map((next, i): BatInterval => {
    const { offset, direction, pivot } = poses[i]!;
    const duration = next.offset - offset;
    // Two endpoints measure the turn of the shaft, without any axial roll.
    const turn = cross(direction, next.direction);
    const sine = length(turn);
    const cosine = dot(direction, next.direction);
    if (duration <= 0 || (sine === 0 && cosine < 0)) {
      throw new RangeError("Practice stroke needs forward time and an unambiguous turn");
    }
    return {
      offset,
      duration,
      direction,
      pivot: add(pivot, target, -1),
      velocity: scale(add(next.pivot, pivot, -1), 1 / duration),
      angularVelocity: sine ? scale(turn, atan2(sine, cosine) / sine / duration) : turn,
    };
  });

  return ({ heightCm }, { side }, { aim, shape }) => {
    const point = plate(aim, heightCm);
    const hand = side === "R" ? 1 : -1;
    // The practice flick is in degrees. Rotate the whole path about the
    // target so positive loft carries forward (-z) velocity upward.
    const loft = radians(shape?.loft ?? 0);
    const c = cos(loft);
    const s = sin(loft);
    const orient = ({ x, y, z }: Vector) => ({ x: hand * x, y: c * y - s * z, z: s * y + c * z });
    return path.map(({ offset, duration, direction, pivot, velocity, angularVelocity }) => ({
      offset,
      duration,
      direction: orient(direction),
      pivot: add(point, orient(pivot)),
      velocity: orient(velocity),
      // Angular velocity is an axial vector, so reflection also reverses its sign.
      angularVelocity: scale(orient(angularVelocity), hand),
    }));
  };
}
