import type { World } from "@dimforge/rapier3d-compat";

import type { Rapier } from "./ballFlight";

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
        return { one, other, rest };
      }),
    );
    for (let step = 0; step < steps; step++) {
      // A spring only while they touch: soft parts push, they never pull.
      const springs = pairs.flatMap(({ one, other, rest }) => {
        const [p, q] = [one.translation(), other.translation()];
        const [x, z] = [q.x - p.x, q.z - p.z];
        const [v, w] = [one.linvel(), other.linvel()];
        const far = Math.sqrt(x * x + z * z);
        const parting = ((w.x - v.x) * x + (w.z - v.z) * z) / Math.max(far, 1e-6);
        if (far >= rest || PUSH * (rest - far) <= BRAKE * parting) return [];
        const middle = { x: 0, y: 0, z: 0 };
        const spring = R.JointData.spring(rest, PUSH, BRAKE, middle, middle);
        return [world.createImpulseJoint(spring, one, other, true)];
      });
      world.step();
      for (const spring of springs) world.removeImpulseJoint(spring, true);
    }
    return bodies.map((body) => {
      const [at, velocity] = [body.translation(), body.linvel()];
      return { at: [at.x, at.z], velocity: [velocity.x, velocity.z] };
    });
  } finally {
    world.free();
  }
};
