import type { Launch, Triple } from "../contract";
import { atan2, hypot, keep, PI } from "../math";
import type { BatTouch, FreeBat, Vector } from "./batPhysics";

/** SI. Nathan et al., comparative study, wood bat W. See docs/pitch.md. */
export const BAT = { length: 0.86, mass: 0.88, balance: 0.58, knobInertia: 0.346, pivot: 0.0165 };
export const SWEET = BAT.length - 6 * 0.0254;
/** Batting grip ends at 20 cm. Three overlapping sections approximate the taper: from, to, radius. */
export const BARREL = 0.033;
export const WOOD = [
  [0.56, BAT.length - BARREL, BARREL],
  [0.38, 0.56, 0.024],
  [0.215, 0.38, 0.015],
] as const;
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

/** A local quadratic falloff away from the barrel's liveliest point, with a bounded tail. */
const elasticityAt = (at: number): number => {
  const off = (at - SWEET) / 0.13;
  return NORMAL / (1 + off * off);
};

/** The ball as a bat feels it: the wood's bounce and grip were measured with this one. */
export const STRUCK_BALL = {
  radius: RADIUS,
  mass: BALL_MASS,
  bounce: 1,
  grip: 1,
  sideways: TRANSVERSE,
};

/** The handle end is -y. */
const SECTIONS = WOOD.map(([from, to, radius]) => ({
  kind: "capsule" as const,
  from: { x: 0, y: from - BAT.balance, z: 0 },
  to: { x: 0, y: to - BAT.balance, z: 0 },
  radius,
}));

/** The turn that takes +y onto a direction of length 1. */
export const upright = ({ x, y, z }: Vector) => {
  if (y < -0.999999) return { x: 1, y: 0, z: 0, w: 0 };
  const w = Math.sqrt((1 + y) / 2);
  return { x: z / (2 * w), y: 0, z: -x / (2 * w), w };
};

/**
 * The bat at one moment of its swing about the hands, let go. `along` points from knob to barrel, and
 * `spot` is how far from the knob it is struck: all of the wood gets the bounce of that spot.
 */
export const freeBat = (
  pivot: Vector,
  along: Vector,
  angularVelocity: Vector,
  spot: number,
): FreeBat => {
  const arm = scale(along, BAT.balance - BAT.pivot);
  const surface = { bounce: elasticityAt(spot), grip: FRICTION };
  return {
    parts: SECTIONS.map((shape) => ({ shape, surface })),
    pose: { position: add(pivot, arm), turn: upright(along) },
    velocity: cross(angularVelocity, arm),
    spin: angularVelocity,
    mass: BAT.mass,
    inertia: { x: INERTIA, y: POLAR, z: INERTIA },
  };
};

export const launched = (exit: Vector, turn: Vector): Launch => {
  const flat = hypot(exit.x, exit.z);
  return {
    speed: keep(hypot(flat, exit.y), 2),
    angle: keep((atan2(exit.y, flat) * 180) / PI, 2),
    spray: keep((atan2(exit.x, -exit.z) * 180) / PI, 2),
    spin: [keep(turn.x, 2), keep(turn.y, 2), keep(turn.z, 2)],
  };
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
  const impulse = (closing * (1 + elasticityAt(at))) / (1 + recoil);
  const slip = add(add(relative, normal, closing), cross(spin, normal), -RADIUS);
  const transfer =
    (1 + TRANSVERSE) / (1 + 1 / SPHERE_INERTIA + recoil + (BALL_MASS * radius * radius) / POLAR);
  const speed = Math.sqrt(dot(slip, slip));
  const tangent = scale(slip, speed > 0 ? -Math.min(transfer, (FRICTION * impulse) / speed) : 0);
  const exit = add(add(velocity, normal, impulse), tangent);
  const turn = add(spin, cross(normal, tangent), -1 / (SPHERE_INERTIA * RADIUS));
  return launched(exit, turn);
};
