import type { BallPath, FielderNow, Weather } from "../contract";
import { clamp, hypot } from "../math";
import type { Dice } from "../random";
import { ballAt, freeFlight, TICKS } from "./ball";
import type { BatPhysics, Vector } from "./batPhysics";
import { add, cross, dot, RADIUS, scale } from "./impact";

const zero = { x: 0, y: 0, z: 0 };
const length = (v: Vector) => Math.sqrt(dot(v, v));
const unit = (v: Vector) => scale(v, 1 / length(v));

/**
 * Local moving frame of a rounded palm with a longer pocket along the fingers.
 * Errors here are metres of glove placement, never a roll deciding the result.
 * Only the last segment of the flight is known to the receiver.
 */
export function gloveContact(
  physics: BatPhysics,
  incoming: Vector,
  hand: Vector,
  across: number,
  high: number,
) {
  const v = add(incoming, hand, -1);
  const speed = length(v);
  if (speed < 0.1) return { kind: "held" } as const;
  const forward = unit(v);
  const right = hypot(v.x, v.z) > 0.001 ? unit({ x: v.z, y: 0, z: -v.x }) : { x: 1, y: 0, z: 0 };
  const vertical = cross(forward, right);
  const centre = add(scale(right, across), vertical, high);
  const contact = physics.sweepSphereCapsule({
    duration: 0.35 / speed,
    sphere: { position: scale(forward, -0.18), velocity: v, radius: RADIUS },
    capsule: {
      start: add(centre, vertical, -0.045),
      end: add(centre, vertical, 0.045),
      radius: 0.09,
      pivot: centre,
      angularVelocity: zero,
    },
  });
  if (contact.status !== "hit") return { kind: "missed" } as const;
  const n = contact.normal;
  const closing = -dot(v, n);
  if (closing <= 0) return { kind: "missed" } as const;
  const tangent = add(v, n, closing);
  // A central hit can be enveloped. Near the rim, a faster sideways
  // component can carry the ball out before the fingers close.
  if (closing / speed >= 0.74 && length(tangent) <= 24) return { kind: "held" } as const;
  // A padded contact absorbs most of the normal speed. Keep part of the
  // sliding component and transform back into the park frame.
  const exit = add(hand, add(scale(tangent, 0.36), n, closing * 0.12));
  return { kind: "deflected", exit } as const;
}

export function receiveThrow(
  physics: BatPhysics,
  path: BallPath,
  tick: number,
  receiver: FielderNow,
  throwNo: number,
  drop: number,
  dice: Dice,
  weather?: Weather,
) {
  const at = ballAt(path, tick);
  const age = tick - path.startTick;
  // After a bounce, don't average across the reversal in vertical speed.
  const dt = age > path.lands ? Math.min(1, age - path.lands) : 1;
  const last = ballAt(path, tick - dt);
  const velocity = scale(
    { x: at.x - last.x, y: at.height - last.height, z: at.z - last.z },
    TICKS / dt,
  );
  const hand = { x: receiver.vx, y: 0, z: receiver.vz };
  const reach = hypot(at.x - receiver.x, at.z - receiver.z);
  const low = clamp((0.65 - at.height) / 0.65, 0, 1);
  const high = clamp((at.height - 1.6) / 0.8, 0, 1);
  const moving = clamp(length(hand) / 8, 0, 1);
  const stretch = clamp((reach - 1.1) / 0.4, 0, 1);
  const hop = age >= path.lands && age <= path.lands + TICKS * 0.16;
  // Placement spread is a tuning parameter. The player's glove rating and
  // fatigue already feed the ordinary error risk. Draw once per receiver.
  const spread =
    (0.012 + 0.32 * clamp(drop, 0, 0.06)) *
    (1 + 0.45 * low + 0.4 * high + 0.25 * moving + 0.2 * stretch + (hop ? 0.6 : 0));
  const offset = (key: string) => spread * dice.normal(key, throwNo, receiver.spot);
  const contact = gloveContact(physics, velocity, hand, offset("gloveSide"), offset("gloveHeight"));
  if (contact.kind !== "deflected") return contact;
  const loose = freeFlight([at.x, at.z], at.height, contact.exit, tick, weather);
  return { kind: "deflected", path: loose } as const;
}
