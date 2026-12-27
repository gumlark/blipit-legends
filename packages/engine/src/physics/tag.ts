import type { FielderNow, GroundSpot, RunnerNow, Triple } from "../contract";
import { hypot } from "../math";
import { TICKS } from "./ball";
import type { BatPhysics, Vector } from "./batPhysics";
import { BAG_AT, distance, HOME } from "./field";
import { add, measured, scale } from "./impact";
import { REACH } from "./move";

type Slide = NonNullable<RunnerNow["slide"]>;
export interface GloveSweep {
  from: Vector;
  delta: Vector;
}

const GLOVE = 0.115;
const BODY = 0.175;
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
  // A metre-long sweep takes at least 125 ms, including the gather time.
  const speed = 8 / TICKS;
  const travel = speed / Math.max(speed, Math.sqrt(x * x + y * y + z * z));
  const offset: Triple = [start[0] + x * travel, start[1] + y * travel, start[2] + z * travel];
  holder.tag = { since, runner: runner.id, offset };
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

/** Axis endpoints relative to the leading hand or shoe. Head and hook slides
 * expose different limbs. A bent knee follows a hook out to the runner's side.
 * The capsule sizes approximate the clothed body. */
const shape = (slide?: Slide): [Vector, Vector, number][] => {
  if (!slide) return [[{ x: 0, y: 0.25, z: 0 }, { x: 0, y: 1.47, z: 0 }, BODY]];
  const bag = BAG_AT[slide.bag];
  const other =
    BAG_AT[(slide.bag === 4 ? 3 : slide.bag - slide.way) as keyof typeof BAG_AT] ?? HOME;
  const dx = other[0] - bag[0],
    dz = other[1] - bag[1];
  const side = slide.kind === "hook" ? Math.sign(slide.lateral) * 0.2 : 0;
  const length = distance(bag, other);
  const at = (back: number, y: number, out = 0) => ({
    x: (dx * back + dz * out) / length,
    y,
    z: (dz * back - dx * out) / length,
  });
  const head = slide.kind === "head";
  const hip = head ? 0.57 : 0.76;
  return [
    [at(0, head ? 0.055 : 0.075), at(hip, 0.2, side), head ? 0.043 : 0.055],
    [at(hip, 0.2, side), at(hip + (head ? 0.88 : 0.65), head ? 0.21 : 0.56, side), BODY],
  ];
};

/** Sweep in the runner's translating frame. Within this interval the capsule
 * orientation stays fixed. Convert the contact point back to park coordinates. */
export const touchRunner = (
  physics: BatPhysics,
  glove: GloveSweep,
  from: GroundSpot,
  to: GroundSpot,
  slide: Slide | undefined,
  start: number,
  end: number,
): { when: number; point: Triple } | null => {
  if (end <= start) return null;
  const lead = add(glove.from, glove.delta, start);
  const span = end - start;
  const drift = { x: (to[0] - from[0]) / span, y: 0, z: (to[1] - from[1]) / span };
  const position = { x: lead.x - from[0], y: lead.y, z: lead.z - from[1] };
  const velocity = scale(add(glove.delta, drift, -1), TICKS);
  let earliest: { when: number; point: Triple } | null = null;
  for (const [a, b, radius] of shape(slide)) {
    const hit = physics.sweepSphereCapsule({
      duration: span / TICKS,
      sphere: { position, velocity, radius: GLOVE },
      capsule: { start: a, end: b, radius, pivot: a, angularVelocity: STILL },
    });
    if (hit.status !== "hit") continue;
    const when = start + hit.time * TICKS;
    if (!earliest || when < earliest.when)
      earliest = {
        when,
        point: measured(add(add(hit.point, drift, when - start), { x: from[0], y: 0, z: from[1] })),
      };
  }
  return earliest;
};
