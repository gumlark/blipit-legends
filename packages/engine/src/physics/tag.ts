import type { FielderNow, GroundSpot, RunnerNow, Triple } from "../contract";
import { hypot } from "../math";
import { TICKS } from "./ball";
import type { BatPhysics, Vector } from "./batPhysics";
import { facing } from "./heads";
import { add, dot, measured, scale } from "./impact";
import { REACH } from "./move";
import { gloveAt } from "./pocket";
import { fallOf, runnerBody, type RunnerFall, runnerShapes } from "./runnerShapes";
import type { Part, Turn } from "./solid";

type Slide = NonNullable<RunnerNow["slide"]>;
export interface GloveSweep {
  from: Vector;
  delta: Vector;
  /** The glove itself, shut around the ball, and how it is held. */
  held?: { parts: readonly Part[]; turn: Turn };
}

/** Around the middle of a glove. */
const GLOVE = 0.115;
/** From the middle of a shut glove to its farthest corner. */
const LONGEST = 0.175;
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
/** The shoulder's height, standing and on the ground, in metres. */
const SHOULDER = { standing: 1.35, down: 0.45 };

/** Fingers away from the shoulder. The palm looks to where the glove is going, and once it is there,
 * away from its owner. */
const alongArm = (hand: Triple, aim: Triple, down: boolean): Turn => {
  const arm = { x: hand[0], y: hand[1] - (down ? SHOULDER.down : SHOULDER.standing), z: hand[2] };
  const length = Math.sqrt(dot(arm, arm));
  const fingers = length > 0.05 ? scale(arm, 1 / length) : { x: 0, y: 1, z: 0 };
  const way = { x: aim[0] - hand[0], y: aim[1] - hand[1], z: aim[2] - hand[2] };
  const palm = add(way, fingers, -dot(way, fingers));
  // A steep arm has "away" in front of the body, and a level one has it below the hand.
  const front = { x: hand[0], y: 0, z: hand[2] };
  const steep = fingers.y * fingers.y > 0.5 && dot(front, front) > 1e-4;
  const level = steep
    ? front
    : fingers.y * fingers.y > 0.5
      ? { x: 1, y: 0, z: 0 }
      : { x: 0, y: -1, z: 0 };
  const looks = dot(palm, palm) > 1e-4 ? palm : add(level, fingers, -dot(level, fingers));
  return facing(scale(looks, -1), fingers);
};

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
  // The glove can follow a fall only after the defender has seen the blow.
  const fall = runner.pushed?.tick === tick ? undefined : fallOf(runner, tick - 1);
  const high = down ? 0.45 : 0.92;
  const aim: Triple = [
    dx * part,
    slide ? 0.15 : fall ? Math.min(high, BODY + fall.up * (0.92 - BODY)) : high,
    dz * part,
  ];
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
    held: { parts: gloveAt(holder.spot).shut, turn: alongArm(offset, aim, down) },
  };
};

/** Sweep in the runner's frame. Transform one glove into the reference pose
 * rather than rotating each capsule. The pose translates over this interval.
 * Use the original approach for the stationary tail after a mid-tick arrival.
 * With the ball's own radius it tells whether a ball strikes him. */
export const touchRunner = (
  physics: BatPhysics,
  glove: GloveSweep,
  from: GroundSpot,
  to: GroundSpot,
  slide: Slide | undefined,
  start: number,
  end: number,
  approach: GroundSpot = from,
  round = GLOVE,
  fall?: RunnerFall,
): { when: number; point: Triple } | null => {
  if (end <= start) return null;
  const shape = runnerShapes({ approach, to, slide, fall });
  const { parts, x, z, side } = shape;
  const local = (v: Vector): Vector => ({
    x: v.x * x + v.z * z,
    y: v.y,
    z: side * (v.z * x - v.x * z),
  });
  const span = end - start;
  const origin = { x: from[0], y: 0, z: from[1] };
  const drift = { x: (to[0] - from[0]) / span, y: 0, z: (to[1] - from[1]) / span };
  const middle = add(glove.from, glove.delta, start);
  const position = local(add(middle, origin, -1));
  const delta = local(add(glove.delta, drift, -1));

  // Bounds over the entire sweep only discard impossible pairs. Rapier
  // determines the contact, including a swipe that ends clear on both sides.
  const real = physics.meet && glove.held;
  const reach = real ? LONGEST : round;
  const last = add(position, delta, span);
  const minX = Math.min(position.x, last.x) - reach,
    maxX = Math.max(position.x, last.x) + reach;
  const minY = Math.min(position.y, last.y) - reach,
    maxY = Math.max(position.y, last.y) + reach;
  const minZ = Math.min(position.z, last.z) - reach,
    maxZ = Math.max(position.z, last.z) + reach;
  const near = ({ low, high }: (typeof parts)[number]) =>
    minX <= high.x &&
    maxX >= low.x &&
    minY <= high.y &&
    maxY >= low.y &&
    minZ <= high.z &&
    maxZ >= low.z;
  if (real) {
    const body = runnerBody(shape, from);
    const limbs = body.parts.filter((_, i) => near(parts[i]!));
    if (!limbs.length) return null;
    const touch = physics.meet!(
      {
        parts: real.parts,
        pose: { position: middle, turn: real.turn },
        velocity: scale(glove.delta, TICKS),
      },
      { parts: limbs, pose: body.pose, velocity: scale(drift, TICKS) },
      span / TICKS,
    );
    return touch && { when: start + touch.seconds * TICKS, point: measured(touch.at) };
  }

  const sphere = { position, velocity: scale(delta, TICKS), radius: round };
  let earliest: { when: number; point: Triple } | null = null;
  for (const part of parts) {
    if (!near(part)) continue;
    const { start: a, end: b, radius } = part;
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
