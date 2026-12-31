import type { World } from "@dimforge/rapier3d-compat";

import type { Rapier } from "./ballFlight";
import { pushOf } from "./contact";

/** Somebody on his feet, seen from above. */
export interface Upright {
  /** The middle of his body on the ground, in metres, and how fast it goes, in metres a second. */
  at: readonly [x: number, z: number];
  velocity: readonly [x: number, z: number];
  mass: number;
  /** Bones and muscle: nothing gets in there. In metres from the middle. */
  core: number;
  /** Metres of skin, fat and cloth around that, which give way and push back. */
  soft: number;
}

export interface Jostled {
  /** Index of the strongest direct contact in the input group. */
  by: number | null;
  at: [x: number, z: number];
  velocity: [x: number, z: number];
}

/** Steps a second. Halving them moves nobody by a millimetre. The number is part of the result. */
const HZ = 1000;
/**
 * How the soft part of two trunks pushes back, in N/m and N s/m. An estimate from tackles, where
 * two bodies push each other for a tenth to a fifth of a second.
 */
const PUSH = 20_000;
const BRAKE = 700;
/** Non-negative estimate for ranking soft contacts. The spring acts only in compression. */
export const compression = (depth: number, parting: number): number =>
  depth > 0 ? Math.max(0, PUSH * depth - BRAKE * parting) : 0;

interface Pair {
  a: number;
  b: number;
  impulse: number;
}

/** Each end of a chain was struck by its neighbour. Ties keep the first pair in roster order. */
export const partners = (count: number, pairs: readonly Pair[]): (number | null)[] => {
  const best = Array<number>(count).fill(0);
  const by = Array<number | null>(count).fill(null);
  for (const { a, b, impulse } of pairs) {
    if (impulse > best[a]!) {
      by[a] = b;
      best[a] = impulse;
    }
    if (impulse > best[b]!) {
      by[b] = a;
      best[b] = impulse;
    }
  }
  return by;
};

/** Two shirts that rub against each other. */
const RUB = 0.3;

/**
 * Where people who run into each other are after some seconds, and how fast. Rapier shares out the
 * blow by their weight. Their legs push only between two calls, by the velocity that comes in.
 */
export const jostle = (R: Rapier, people: readonly Upright[], seconds: number): Jostled[] => {
  const world: World = new R.World({ x: 0, y: 0, z: 0 });
  try {
    const steps = Math.max(1, Math.round(seconds * HZ));
    world.timestep = seconds / steps;
    const bodies = people.map(({ at, velocity, mass, core }) => {
      const body = world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setCanSleep(false)
          .setTranslation(at[0], 0, at[1])
          .setLinvel(velocity[0], 0, velocity[1])
          .enabledTranslations(true, false, true)
          .lockRotations(),
      );
      world.createCollider(
        R.ColliderDesc.ball(core).setMass(mass).setRestitution(0).setFriction(RUB),
        body,
      );
      return body;
    });
    const pairs = bodies.flatMap((one, i) =>
      bodies.slice(i + 1).map((other, k) => {
        const [a, b] = [people[i]!, people[i + 1 + k]!];
        const rest = a.core + a.soft + b.core + b.soft;
        return {
          one,
          other,
          rest,
          a: i,
          b: i + 1 + k,
          impulse: 0,
          left: one.collider(0),
          right: other.collider(0),
        };
      }),
    );
    for (let step = 0; step < steps; step++) {
      // A spring only while they touch: soft parts push, they never pull.
      const springs = pairs.flatMap((pair) => {
        const { one, other, rest } = pair;
        const [p, q] = [one.translation(), other.translation()];
        const [x, z] = [q.x - p.x, q.z - p.z];
        const [v, w] = [one.linvel(), other.linvel()];
        const far = Math.sqrt(x * x + z * z);
        const parting = ((w.x - v.x) * x + (w.z - v.z) * z) / Math.max(far, 1e-6);
        const force = compression(rest - far, parting);
        if (!force) return [];
        // Only the rank matters. A joint doesn't report its impulse, so use
        // the spring estimate in N s alongside the measured core impulse.
        pair.impulse += (force * seconds) / steps;
        const middle = { x: 0, y: 0, z: 0 };
        const spring = R.JointData.spring(rest, PUSH, BRAKE, middle, middle);
        return [world.createImpulseJoint(spring, one, other, true)];
      });
      world.step();
      for (const pair of pairs) {
        // Once a pair has touched, only a group of three or more needs a rank.
        if (pairs.length > 1 || !pair.impulse) pair.impulse += pushOf(world, pair.left, pair.right);
      }
      for (const spring of springs) world.removeImpulseJoint(spring, true);
    }
    const by = partners(bodies.length, pairs);
    return bodies.map((body, i) => {
      const [at, velocity] = [body.translation(), body.linvel()];
      return { at: [at.x, at.z], velocity: [velocity.x, velocity.z], by: by[i]! };
    });
  } finally {
    world.free();
  }
};
