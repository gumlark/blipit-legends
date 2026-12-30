import type { FielderNow, GroundSpot, RunnerNow, Triple } from "../contract";
import { hypot } from "../math";
import { TICKS } from "./ball";
import type { BatPhysics, Vector } from "./batPhysics";
import { add, measured, scale } from "./impact";
import { REACH } from "./move";
import { runnerShapes } from "./runnerShapes";

type Slide = NonNullable<RunnerNow["slide"]>;
export interface GloveSweep {
  from: Vector;
  delta: Vector;
}

const GLOVE = 0.115;
const BODY = 0.175;
// The joint solve starts when the defender actually goes for the tag. A
// receiver waiting at the bag can have had the ball for several seconds.
const sweepDistance = (arm: BatPhysics["tagArm"], down: boolean, age: number) => {
  if (!arm) return 8 / TICKS;
  const samples = down ? arm.skid : arm.standing;
  const last = samples.length - 1;
  const distanceAt = (tick: number) => {
    const frame = tick / (TICKS * arm.stepSeconds);
    // Blend the last extension velocity into the follow speed over three
    // samples. Integrating the ramp keeps distance continuous at both ends.
    if (frame > last) {
      const tail = frame - last;
      const blend = Math.min(tail, 3);
      const final = samples[last]! - samples[last - 1]!;
      const mean = samples[last]! / last;
      return samples[last]! + tail * mean + (final - mean) * blend * (1 - blend / 6);
    }
    if (frame === last) return samples[last]!;
    const i = Math.floor(frame);
    return samples[i]! + (samples[i + 1]! - samples[i]!) * (frame - i);
  };
  return distanceAt(age + 1) - distanceAt(age);
};

const STILL = { x: 0, y: 0, z: 0 };

/** A glove moves relative to its owner's body. Aim from the previous sample only.
 * A receiver has to gather and sweep down from chest height. A hook can slip
 * under or around a glove still reaching for the line. All distances in metres. */
export const reachForTag = (
  holder: FielderNow,
  since: number,
  previous: GroundSpot,
  runner: RunnerNow,
  limb: GroundSpot,
  slide: Slide | undefined,
  tick: number,
  arm: BatPhysics["tagArm"],
): GloveSweep => {
  const down = !!holder.skid;
  const dx = limb[0] - previous[0];
  const dz = limb[1] - previous[1];
  const reach = (down ? 0.88 : REACH.standing.reach) - GLOVE - BODY;
  const part = reach / Math.max(reach, hypot(dx, dz));
  const aim: Triple = [dx * part, slide ? 0.15 : down ? 0.45 : 0.92, dz * part];
  const start: Triple =
    holder.tag?.since === since ? holder.tag.offset : [0, down ? 0.39 : 0.92, 0];
  const x = aim[0] - start[0],
    y = aim[1] - start[1],
    z = aim[2] - start[2];
  const began = holder.tag?.since === since ? (holder.tag.began ?? since) : tick;
  const budget = sweepDistance(arm, down, tick - began);
  const travel = Math.min(1, budget / Math.max(1e-9, Math.sqrt(x * x + y * y + z * z)));
  const offset: Triple = [start[0] + x * travel, start[1] + y * travel, start[2] + z * travel];
  holder.tag = { since, began, runner: runner.id, offset };
  const from = { x: previous[0] + start[0], y: start[1], z: previous[1] + start[2] };
  return {
    from,
    delta: {
      x: holder.x + offset[0] - from.x,
      y: offset[1] - from.y,
      z: holder.z + offset[2] - from.z,
    },
  };
};

/** Sweep in the runner's frame. Transform one glove into the reference pose
 * rather than rotating each capsule. The pose translates over this interval.
 * Use the original approach for the stationary tail after a mid-tick arrival. */
export const touchRunner = (
  physics: BatPhysics,
  glove: GloveSweep,
  from: GroundSpot,
  to: GroundSpot,
  slide: Slide | undefined,
  start: number,
  end: number,
  approach: GroundSpot = from,
): { when: number; point: Triple } | null => {
  if (end <= start) return null;
  const { parts, x, z, side } = runnerShapes({ approach, to, slide });
  const local = (v: Vector): Vector => ({
    x: v.x * x + v.z * z,
    y: v.y,
    z: side * (v.z * x - v.x * z),
  });
  const span = end - start;
  const origin = { x: from[0], y: 0, z: from[1] };
  const drift = { x: (to[0] - from[0]) / span, y: 0, z: (to[1] - from[1]) / span };
  const position = local(add(add(glove.from, glove.delta, start), origin, -1));
  const delta = local(add(glove.delta, drift, -1));
  const sphere = { position, velocity: scale(delta, TICKS), radius: GLOVE };

  // Bounds over the entire sweep only discard impossible pairs. Rapier
  // determines the contact, including a swipe that ends clear on both sides.
  const last = add(position, delta, span);
  const minX = Math.min(position.x, last.x) - GLOVE,
    maxX = Math.max(position.x, last.x) + GLOVE;
  const minY = Math.min(position.y, last.y) - GLOVE,
    maxY = Math.max(position.y, last.y) + GLOVE;
  const minZ = Math.min(position.z, last.z) - GLOVE,
    maxZ = Math.max(position.z, last.z) + GLOVE;
  let earliest: { when: number; point: Triple } | null = null;
  for (const { start: a, end: b, radius, low, high } of parts) {
    if (
      minX > high.x ||
      maxX < low.x ||
      minY > high.y ||
      maxY < low.y ||
      minZ > high.z ||
      maxZ < low.z
    )
      continue;
    const hit = physics.sweepSphereCapsule({
      duration: span / TICKS,
      sphere,
      capsule: { start: a, end: b, radius, pivot: a, angularVelocity: STILL },
    });
    if (hit.status !== "hit") continue;
    const when = start + hit.time * TICKS;
    if (earliest && earliest.when <= when) continue;
    const p = hit.point;
    const offset = { x: p.x * x - side * p.z * z, y: p.y, z: p.x * z + side * p.z * x };
    earliest = { when, point: measured(add(add(origin, drift, when - start), offset)) };
    if (hit.time === 0) break;
  }
  return earliest;
};
