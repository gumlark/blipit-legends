import type { World } from "@dimforge/rapier3d-compat";

import { gripInBlow, type Rapier } from "./ballFlight";
import { gapTo, inRapier, lengthOf, ORIGIN, placed } from "./shapes";
import type { Ball, Part, Pose, Vector } from "./things";

/** Something hard and free, such as a bat in a blow that is over before the hands can push back. */
export interface Loose {
  /** Seen from its centre of mass. A livelier spot is a part with more bounce. */
  parts: readonly Part[];
  /** Where its centre of mass is. */
  pose: Pose;
  velocity: Vector;
  spin: Vector;
  mass: number;
  /** About its own x, y and z axis, in kg m². */
  inertia: Vector;
}

/** A ball at the moment of a touch. */
export interface Struck {
  position: Vector;
  velocity: Vector;
  spin: Vector;
}

export type Blow = Pick<Struck, "velocity" | "spin">;

const NO_TURN = { x: 0, y: 0, z: 0, w: 1 };

type Hard = Pick<Ball, "radius" | "mass" | "bounce" | "grip" | "sideways">;

/** A blow is over within a few of these steps. The number is part of the result. */
const HZ = 50_000;
const MOST_STEPS = 40;
/** Tries to get all pushes of one step right at once. A long, thin body needs more than Rapier's 4. */
const TRIES = 30;
/** Things that were placed by a sweep may be this far apart. */
const NEAR = 0.005;
/** A smaller change of speed than this isn't a push. */
const PUSH = 1e-3;

const plus = (a: Vector, b: Vector, k = 1): Vector => ({
  x: a.x + k * b.x,
  y: a.y + k * b.y,
  z: a.z + k * b.z,
});
const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y + a.z * b.z;

/**
 * Rapier lets a ball that grips just roll off. A real one is also twisted by the blow and springs
 * back, so it leaves with more spin. Never more than the grip can hold.
 */
const springsBack = (
  { velocity, spin }: Blow,
  before: Struck,
  normal: Vector,
  sideways: number,
  grip: number,
): Blow => {
  const push = plus(velocity, before.velocity, -1);
  const straight = dot(push, normal);
  const across = plus(push, normal, -straight);
  const size = lengthOf(across);
  if (size === 0) return { velocity, spin };
  const more = Math.max(0, Math.min(sideways, (grip * straight) / size - 1));
  return {
    velocity: plus(velocity, across, more),
    spin: plus(spin, plus(spin, before.spin, -1), more),
  };
};

/** The one part that the ball touches: a livelier one beside it has no say. `normal` points from part
 * to ball. */
const touchedBy = (R: Rapier, ball: Hard, { position }: Struck, { parts, pose }: Loose) => {
  const round = new R.Ball(ball.radius);
  const close = parts.flatMap((part) => {
    // Quick, and never more than the real gap.
    if (gapTo(part, pose, position) - ball.radius > NEAR) return [];
    const { desc: shape, pose: middle } = inRapier(R, part.shape);
    const at = placed(part.pose ?? ORIGIN, middle);
    const there = placed(pose, at);
    const contact = shape.shape.contactShape(
      there.position,
      there.turn,
      round,
      position,
      NO_TURN,
      NEAR,
    );
    if (!contact) return [];
    return [{ shape, at, surface: part.surface, gap: contact.distance, normal: contact.normal1 }];
  });
  return close.sort((a, b) => a.gap - b.gap)[0];
};

/**
 * How a ball leaves something that it has just met. Both have to be placed at the touch, as found by
 * `meet`: two fast things that are only stepped into each other start their blow wherever a step
 * happens to end, and fly off the wrong way. Null if they don't push each other.
 */
export const strike = (R: Rapier, ball: Hard, struck: Struck, body: Loose): Blow | null => {
  const touched = touchedBy(R, ball, struck, body);
  if (!touched) return null;
  const world: World = new R.World({ x: 0, y: 0, z: 0 });
  try {
    world.timestep = 1 / HZ;
    world.numSolverIterations = TRIES;
    const { position: p, velocity: v, spin } = struck;
    const flying = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setCanSleep(false)
        .setTranslation(p.x, p.y, p.z)
        .setLinvel(v.x, v.y, v.z)
        .setAngvel(spin),
    );
    const { Multiply } = R.CoefficientCombineRule;
    world.createCollider(
      R.ColliderDesc.ball(ball.radius)
        .setMass(ball.mass)
        .setRestitution(ball.bounce)
        .setFriction(ball.grip)
        .setRestitutionCombineRule(Multiply)
        .setFrictionCombineRule(Multiply),
      flying,
    );
    const { position: at, turn = NO_TURN } = body.pose;
    const heavy = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setCanSleep(false)
        .setTranslation(at.x, at.y, at.z)
        .setRotation(turn)
        .setLinvel(body.velocity.x, body.velocity.y, body.velocity.z)
        .setAngvel(body.spin)
        .setAdditionalMassProperties(body.mass, { x: 0, y: 0, z: 0 }, body.inertia, {
          x: 0,
          y: 0,
          z: 0,
          w: 1,
        }),
    );
    const { shape, at: inside, surface, normal } = touched;
    world.createCollider(
      shape
        .setTranslation(inside.position.x, inside.position.y, inside.position.z)
        .setRotation(inside.turn)
        .setDensity(0)
        .setRestitution(surface.bounce)
        .setFriction(gripInBlow(ball, surface))
        .setRestitutionCombineRule(Multiply)
        .setFrictionCombineRule(Multiply),
      heavy,
    );

    let blow: Blow | null = null;
    let last: Vector = v;
    for (let i = 0; i < MOST_STEPS; i++) {
      world.step();
      const now = flying.linvel();
      const pushed = lengthOf(plus(now, last, -1)) > PUSH;
      last = now;
      if (pushed) blow = { velocity: now, spin: flying.angvel() };
      else if (blow) break;
    }
    return blow && springsBack(blow, struck, normal, ball.sideways ?? 0, ball.grip * surface.grip);
  } finally {
    world.free();
  }
};
