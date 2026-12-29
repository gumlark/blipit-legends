/**
 * Bat on ball in a Rapier world. Rapier finds the touch and works out the blow: recoil of the bat,
 * bounce, friction and spin. We only say what a bat is made of, and how the hands swing it.
 */
import R from "@dimforge/rapier3d-compat";

import type { Vector } from "../../../packages/engine/src/physics/batPhysics";
import {
  add,
  BALL_MASS,
  BAT,
  dot,
  RADIUS,
  scale,
  SWEET,
} from "../../../packages/engine/src/physics/impact";
import { crossed, type Hit, type Swing } from "./swings";

/**
 * The share of a sideways push that leather and yarn give back once the ball grips the wood, as
 * `TRANSVERSE` in the engine's `impact.ts`. Rapier has no setting for it: a ball that grips just rolls.
 */
const SPRING = 0.3;

/** What a bat is made of. The mass, balance and inertia are those of the engine's `impact.ts`. */
export interface Wood {
  /** Bounce of ball on bat at the liveliest spot. */
  bounce: number;
  grip: number;
  /** Metres from the knob: from, to, and how thick. */
  sections: readonly (readonly [number, number, number])[];
  /** Length of one piece. Each has the bounce of its middle. */
  piece: number;
}

export const ASH: Wood = {
  bounce: 0.452,
  grip: 0.15,
  sections: [
    [0.56, 0.827, 0.033],
    [0.38, 0.56, 0.024],
    [0.215, 0.38, 0.015],
  ],
  piece: 0.01,
};

const INERTIA = BAT.knobInertia - BAT.mass * BAT.balance * BAT.balance;
const POLAR = BAT.mass * 0.0231 * 0.0231;
const STILL = { x: 0, y: 0, z: 0 };

/** Turns the bat's own length, +y, toward `to`. */
const toward = ({ x, y, z }: Vector) => {
  const q = { x: z, y: 0, z: -x, w: 1 + y };
  const size = Math.hypot(q.x, q.z, q.w) || 1;
  return { x: q.x / size, y: 0, z: q.z / size, w: q.w / size };
};

/** Adds the spring to the sideways part of Rapier's push, never beyond what the grip can hold. */
const sprung = (hit: Hit, before: Swing["ball"], normal: Vector, wood: Wood): Hit => {
  const push = add(hit.velocity, before.velocity, -1);
  const straight = dot(push, normal);
  const sideways = add(push, normal, -straight);
  const size = Math.sqrt(dot(sideways, sideways));
  if (size < 1e-6) return hit;
  const more = Math.max(1, Math.min(1 + SPRING, (wood.grip * straight) / size)) - 1;
  return {
    ...hit,
    velocity: add(hit.velocity, sideways, more),
    spin: add(hit.spin, add(hit.spin, before.spin, -1), more),
  };
};

export const blow = (
  swing: Swing,
  hz: number,
  /** Seconds to the first touch, when a sweep has already found it. */
  touch = 0,
  tries = 4,
  wood: Wood = ASH,
): { hit: Hit | null; steps: number } => {
  const world = new R.World(STILL);
  try {
    world.timestep = 1 / hz;
    world.numSolverIterations = tries;
    const { hands, axis, turning, ball: pitch } = swing;
    const rate = Math.hypot(turning.x, turning.y, turning.z);
    const forward = scale(crossed(turning, axis), 1 / rate);
    const pointing = (t: number) =>
      add(scale(axis, Math.cos(rate * t)), forward, Math.sin(rate * t));
    const arm = BAT.balance - BAT.pivot;
    const middle = (t: number) => add(hands, pointing(t), arm);

    const bat = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setCanSleep(false)
        .setCcdEnabled(true)
        .setAdditionalMassProperties(
          BAT.mass,
          STILL,
          { x: INERTIA, y: POLAR, z: INERTIA },
          { x: 0, y: 0, z: 0, w: 1 },
        ),
    );
    for (const [from, to, radius] of wood.sections) {
      const pieces = Math.ceil((to - from) / wood.piece);
      const long = (to - from) / pieces;
      for (let i = 0; i < pieces; i++) {
        const at = from + (i + 0.5) * long;
        const off = (at - SWEET) / 0.13;
        const bounce = wood.bounce / (1 + off * off);
        world.createCollider(
          R.ColliderDesc.capsule(long / 2, radius)
            .setTranslation(0, at - BAT.balance, 0)
            .setDensity(0)
            .setRestitution(bounce)
            .setRestitutionCombineRule(R.CoefficientCombineRule.Multiply)
            // Rapier limits grip by the push that stops the ball, and leaves out the push that sends it back.
            .setFriction(wood.grip * (1 + bounce))
            .setFrictionCombineRule(R.CoefficientCombineRule.Multiply),
          bat,
        );
      }
    }
    const { position: p, velocity: v } = pitch;
    const ball = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setCanSleep(false)
        .setCcdEnabled(true)
        .setTranslation(p.x + v.x * touch, p.y + v.y * touch, p.z + v.z * touch)
        .setLinvel(v.x, v.y, v.z)
        .setAngvel(pitch.spin),
    );
    ball.setAllowFastRotation(true);
    world.createCollider(
      R.ColliderDesc.ball(RADIUS).setMass(BALL_MASS).setRestitution(1).setFriction(1),
      ball,
    );

    const last = touch ? 40 : Math.ceil(swing.seconds * hz) + 3;
    let hit: Hit | null = null;
    /** From the wood to the middle of the ball. */
    let touchedAt: Vector | null = null;
    for (let i = 0; i < last; i++) {
      const t = touch + i / hz;
      if (!hit) {
        // The hands lead the bat along its arc. A blow lasts too short for them to matter.
        const [now, next] = [middle(t), middle(t + 1 / hz)];
        bat.setTranslation(now, true);
        bat.setRotation(toward(pointing(t)), true);
        bat.setLinvel(scale(add(next, now, -1), hz), true);
        bat.setAngvel(turning, true);
      }
      const before = ball.linvel();
      world.step();
      const after = ball.linvel();
      const changed = Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z);
      if (!hit && changed > 1e-3) {
        const c = ball.translation();
        const spot =
          BAT.pivot +
          (c.x - hands.x) * pointing(t).x +
          (c.y - hands.y) * pointing(t).y +
          (c.z - hands.z) * pointing(t).z;
        const wide = add(add(c, hands, -1), pointing(t), BAT.pivot - spot);
        touchedAt = scale(wide, 1 / Math.hypot(wide.x, wide.y, wide.z));
        hit = { after: t, spot, velocity: after, spin: ball.angvel() };
      } else if (hit) {
        hit.velocity = after;
        hit.spin = ball.angvel();
        if (changed < 1e-3) return { hit: sprung(hit, pitch, touchedAt!, wood), steps: i + 1 };
      }
    }
    return { hit: hit && sprung(hit, pitch, touchedAt!, wood), steps: last };
  } finally {
    world.free();
  }
};
