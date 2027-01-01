import type { Collider, World } from "@dimforge/rapier3d-compat";

import type { Rapier } from "./ballFlight";
import { pushOf } from "./contact";

/** Somebody on his feet, seen from above. */
export interface Upright {
  /** The middle of his body on the ground, in metres, and how fast it goes, in metres a second. */
  at: readonly [x: number, z: number];
  velocity: readonly [x: number, z: number];
  /** Seconds until a runner plants. Cancel only his approach then, keeping any shove. */
  plant?: number;
  mass: number;
  /** Limiting centre and unit outward normal at a fixed obstacle. */
  wall?: { at: readonly [number, number]; normal: readonly [number, number] };
  /** Bones and muscle: nothing gets in there. In metres from the middle. */
  core: number;
  /** Metres of skin, fat and cloth around that, which give way and push back. */
  soft: number;
}

export interface Jostled {
  /** Index of the strongest direct contact in the input group. */
  by: number | null;
  /** Velocity change from people alone, excluding wall and plant reactions, in m/s. */
  push?: [x: number, z: number];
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

/** All stops inside this sample, in time order, retaining the player indices. */
export const plantsDuring = (people: readonly Pick<Upright, "plant">[], seconds: number) =>
  people
    .flatMap(({ plant }, i) =>
      plant !== undefined && plant > 0 && plant <= seconds ? [{ plant, i }] : [],
    )
    .sort((a, b) => a.plant - b.plant);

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
    const walls: { i: number; edge: Collider; impulse: number }[] = [];
    const bodies = people.map(({ at, velocity, mass, core, wall }, i) => {
      const body = world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setCanSleep(false)
          .setTranslation(at[0], 0, at[1])
          .setLinvel(velocity[0], 0, velocity[1])
          .enabledTranslations(true, false, true)
          .lockRotations(),
      );
      // Bit zero for people, one further bit per person (at most thirteen).
      // Only he meets his own tangent. A neighbour may be wider, or round a corner.
      const mask = wall ? 1 << (i + 1) : 0;
      world.createCollider(
        R.ColliderDesc.ball(core)
          .setMass(mass)
          .setRestitution(0)
          .setFriction(RUB)
          .setCollisionGroups((1 << 16) | 1 | mask),
        body,
      );
      if (wall) {
        const [nx, nz] = wall.normal;
        const plane = new R.HalfSpace({ x: -nx, y: 0, z: -nz });
        const edge = world.createCollider(
          new R.ColliderDesc(plane)
            .setTranslation(wall.at[0] + core * nx, 0, wall.at[1] + core * nz)
            .setFriction(0)
            .setFrictionCombineRule(R.CoefficientCombineRule.Multiply)
            .setRestitution(0)
            .setCollisionGroups((mask << 16) | 1),
        );
        walls.push({ i, edge, impulse: 0 });
      }
      return body;
    });
    // A player pinned between two hard surfaces needs both contacts solved together.
    if (walls.length) {
      world.numInternalPgsIterations = 4;
      // Cover one 1 ms step at 12 m/s so a pinned body needn't sink into the fence
      // before the solver feels the second contact.
      world.integrationParameters.normalizedPredictionDistance = 0.012;
    }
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
    // Split steps at the exact instant a shoe plants. Keep everybody in
    // one world so partner ranking and pushes span the entire tick.
    const plants = plantsDuring(people, seconds);
    let next = 0,
      elapsed = 0;
    for (let step = 1; step <= steps; ) {
      const boundary = step === steps ? seconds : (step * seconds) / steps;
      const end = Math.min(plants[next]?.plant ?? Infinity, boundary);
      const dt = end - elapsed;
      if (plants.length) world.timestep = dt;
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
        pair.impulse += plants.length ? force * dt : (force * seconds) / steps;
        const middle = { x: 0, y: 0, z: 0 };
        const spring = R.JointData.spring(rest, PUSH, BRAKE, middle, middle);
        return [world.createImpulseJoint(spring, one, other, true)];
      });
      world.step();
      for (const wall of walls)
        wall.impulse += pushOf(world, bodies[wall.i]!.collider(0), wall.edge);
      for (const pair of pairs) {
        // Once a pair has touched, only a group of three or more needs a rank.
        if (pairs.length > 1 || !pair.impulse) pair.impulse += pushOf(world, pair.left, pair.right);
      }
      for (const spring of springs) world.removeImpulseJoint(spring, true);
      elapsed = end;
      if (end === boundary) step++;
      while (plants[next]?.plant === end) {
        const { i } = plants[next++]!;
        const body = bodies[i]!;
        const current = body.linvel();
        const [vx, vz] = people[i]!.velocity;
        body.setLinvel({ x: current.x - vx, y: 0, z: current.z - vz }, true);
      }
    }
    const by = partners(bodies.length, pairs);
    const result = bodies.map((body, i): Jostled => {
      const [at, velocity] = [body.translation(), body.linvel()];
      const hit: Jostled = { at: [at.x, at.z], velocity: [velocity.x, velocity.z], by: by[i]! };
      if (plants.some((p) => p.i === i) && hit.by !== null) hit.push = [velocity.x, velocity.z];
      return hit;
    });
    for (const { i, impulse } of walls) {
      const hit = result[i]!;
      if (hit.by === null || !impulse) continue;
      // A wall can stop a player or hold him still against a hard blow.
      // Subtract its inward impulse before attributing a fall to his neighbour.
      const { velocity, mass, wall } = people[i]!;
      const [vx, vz] = hit.push ?? [hit.velocity[0] - velocity[0], hit.velocity[1] - velocity[1]];
      const [nx, nz] = wall!.normal;
      hit.push = [vx + (nx * impulse) / mass, vz + (nz * impulse) / mass];
    }
    return result;
  } finally {
    world.free();
  }
};
