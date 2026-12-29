import type { Launch, Triple } from "../contract";
import { atan2, hypot, keep, PI } from "../math";
import type { BatTouch, Vector } from "./batPhysics";

/** SI. Nathan et al., comparative study, wood bat W. See docs/pitch.md. */
export const BAT = { length: 0.86, mass: 0.88, balance: 0.58, knobInertia: 0.346, pivot: 0.0165 };
export const SWEET = BAT.length - 6 * 0.0254;
const INERTIA = BAT.knobInertia - BAT.mass * BAT.balance * BAT.balance;
const POLAR = BAT.mass * 0.0231 * 0.0231;
export const BALL_MASS = 0.145;
export const RADIUS = 0.0368;
const SPHERE_INERTIA = 0.4;
const NORMAL = 0.452;
const TRANSVERSE = 0.3;
const FRICTION = 0.15;

/** Compact measurements for replay. Keep at most a tenth of a millimetre in positions. */
export const measured = (v: Vector): Triple => [keep(v.x, 4), keep(v.y, 4), keep(v.z, 4)];

export const dot = (a: Vector, b: Vector): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const scale = (a: Vector, k: number): Vector => ({ x: a.x * k, y: a.y * k, z: a.z * k });
export const add = (a: Vector, b: Vector, k = 1): Vector => ({
  x: a.x + k * b.x,
  y: a.y + k * b.y,
  z: a.z + k * b.z,
});
export const cross = (a: Vector, b: Vector): Vector => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});

/** Translational and rotational recoil of a free bat, for a force across its axis. */
export const effectiveMass = (at: number): number => {
  const arm = at - BAT.balance;
  return 1 / (1 / BAT.mass + (arm * arm) / INERTIA);
};

/** Normal and friction impulses in the frame moving with the struck point. */
export const rebound = (
  incoming: { velocity: Vector; spin: Vector },
  { surfaceVelocity, normal }: BatTouch,
  at: number,
  radius: number,
): Launch | null => {
  const { velocity, spin } = incoming;
  const relative = add(velocity, surfaceVelocity, -1);
  const closing = -dot(relative, normal);
  if (!(closing > 0)) return null;
  const recoil = BALL_MASS / effectiveMass(at);
  // A local quadratic falloff away from the barrel's liveliest point, with a bounded tail.
  const off = (at - SWEET) / 0.13;
  const elasticity = NORMAL / (1 + off * off);
  const impulse = (closing * (1 + elasticity)) / (1 + recoil);
  const slip = add(add(relative, normal, closing), cross(spin, normal), -RADIUS);
  const transfer =
    (1 + TRANSVERSE) / (1 + 1 / SPHERE_INERTIA + recoil + (BALL_MASS * radius * radius) / POLAR);
  const speed = Math.sqrt(dot(slip, slip));
  const tangent = scale(slip, speed > 0 ? -Math.min(transfer, (FRICTION * impulse) / speed) : 0);
  const exit = add(add(velocity, normal, impulse), tangent);
  const turn = add(spin, cross(normal, tangent), -1 / (SPHERE_INERTIA * RADIUS));
  const flat = hypot(exit.x, exit.z);
  return {
    speed: keep(hypot(flat, exit.y), 2),
    angle: keep((atan2(exit.y, flat) * 180) / PI, 2),
    spray: keep((atan2(exit.x, -exit.z) * 180) / PI, 2),
    spin: [keep(turn.x, 2), keep(turn.y, 2), keep(turn.z, 2)],
  };
};
