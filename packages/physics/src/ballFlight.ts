import type { Collider, ColliderDesc, World } from "@dimforge/rapier3d-compat";

import type { Ball, Place, Surface, Vector } from "./things";

/** The loaded package, handed in, so that there is only one. */
export type Rapier = typeof import("@dimforge/rapier3d-compat").default;

/** A ball at the end of a step. */
export interface Moment {
  /** Since the start. */
  seconds: number;
  /** Its centre. */
  position: Vector;
  velocity: Vector;
  spin: Vector;
  /** On the ground, not in the air. */
  down: boolean;
  /** What it struck in this step. The first time that a ball is down counts, however softly. */
  touch: "ground" | "wall" | null;
}

export interface Throw {
  position: Vector;
  velocity: Vector;
  spin: Vector;
}

/** The speed at which the pace of a surface was measured. */
export const PACE_SPEED = 31;
/** Behind their faces. Thick, so that a fast ball can't come out on the other side. */
export const WALL_DEPTH = 0.3;

const LONGEST = 24;
const AIR_HZ = 50;
/** Near something to hit, so that a ball doesn't touch it a step too early. Also on the ground:
 * a ball turns by radians in a longer step, and Rapier then lets it sink in and roll wrongly. */
const NEAR_HZ = 200;
/** A slower hop than this isn't one. */
const MIN_HOP = 0.7;
/** A push of less than this in a step isn't a blow. */
const BLOW = 0.5;
/** A ball slides while its underside is faster than this share of its own speed. */
const SLIDES = 0.1;
/** As good as at rest. */
const STILL = 0.1;
/** Share of its speed that a blow takes from a ball without spin that grips. By the book it is 2/7,
 * but Rapier leaves a little slip, and measured in it this is what's gone. */
const GRIPPING = 0.239;
/** Speed that a push at the centre of a rolling ball adds to its spin as well: 1 + 2/5. */
const ROLLING_MASS = 1.4;

const lengthOf = ({ x, y, z }: Vector) => Math.sqrt(x * x + y * y + z * z);
const flat = ({ x, z }: Vector) => Math.sqrt(x * x + z * z);

/** The share of its forward speed that yielding ground leaves to a ball that hops. */
const keptBy = (ball: Ball, surface: Surface, into: Vector): number => {
  if (surface.pace === undefined) return 1;
  const bounce = ball.bounce * surface.bounce;
  const forward = Math.sqrt(3) / 2;
  const rigid =
    forward - Math.min(forward * GRIPPING, (ball.grip * surface.grip * (1 + bounce)) / 2);
  const left = Math.sqrt(Math.max(0, surface.pace * surface.pace - (bounce * bounce) / 4));
  const speed = lengthOf(into);
  const load = Math.min(1, (-2 * into.y) / speed) * Math.min(1, speed / PACE_SPEED);
  return 1 - Math.max(0, 1 - left / rigid) * load;
};

/**
 * Rapier limits the friction of a blow by the push that stops the ball, and adds the bounce after
 * that. In a real blow the push of the bounce rubs as well, so its share is added to the grip here.
 */
const gripInBlow = (ball: Ball, { bounce, grip }: Surface) => grip * (1 + ball.bounce * bounce);

/** Every collider is made here: the two things that touch have to be multiplied. */
const add = (R: Rapier, world: World, shape: ColliderDesc, surface: Surface): Collider =>
  world.createCollider(
    shape
      .setRestitution(surface.bounce)
      .setFriction(surface.grip)
      .setRestitutionCombineRule(R.CoefficientCombineRule.Multiply)
      .setFrictionCombineRule(R.CoefficientCombineRule.Multiply),
  );

const build = (R: Rapier, world: World, ball: Ball, { walls }: Place): void => {
  for (const { from, to, height, surface } of walls) {
    const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
    const length = Math.sqrt(dx * dx + dz * dz);
    const [ux, uz] = [dx / length, dz / length];
    // From the middle of the face back into the wall, to the right of its direction.
    const x = (from[0] + to[0]) / 2 - (uz * WALL_DEPTH) / 2;
    const z = (from[1] + to[1]) / 2 + (ux * WALL_DEPTH) / 2;
    // Half the turn about y that takes the x axis onto the wall, without a sine.
    const w = Math.sqrt(Math.max(0, (1 + ux) / 2));
    const y = (uz > 0 ? -1 : 1) * Math.sqrt(Math.max(0, (1 - ux) / 2));
    add(
      R,
      world,
      // A little longer than the line, so that there is no gap at an outer corner.
      R.ColliderDesc.cuboid(length / 2 + 0.02, height / 2, WALL_DEPTH / 2)
        .setTranslation(x, height / 2, z)
        .setRotation({ x: 0, y, z: 0, w }),
      { ...surface, grip: gripInBlow(ball, surface) },
    );
  }
};

/**
 * Lets a ball go in a world of its own and tells of each step, until it lies still or `see` says
 * that it has seen enough. The world is new each time, so the same start always gives the same path.
 */
export const flyBall = (
  R: Rapier,
  ball: Ball,
  { position, velocity: thrown, spin }: Throw,
  place: Place,
  see: (moment: Moment) => boolean | void,
): void => {
  const { radius, mass } = ball;
  const world = new R.World({ x: 0, y: 0, z: 0 });
  try {
    let surface = place.surfaceAt(position.x, position.z);
    const floor = add(
      R,
      world,
      R.ColliderDesc.cuboid(500, 5, 500).setTranslation(0, -5, 0),
      surface,
    );
    /** Every shape costs time in every step, so the walls are put up when the ball first gets near. */
    let walled = false;
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setCanSleep(false)
        .setTranslation(position.x, Math.max(radius, position.y), position.z)
        .setLinvel(thrown.x, thrown.y, thrown.z)
        .setAngvel(spin),
    );
    body.setAllowFastRotation(true);
    world.createCollider(
      R.ColliderDesc.ball(radius)
        .setMass(mass)
        .setRestitution(ball.bounce)
        .setFriction(ball.grip)
        .setRestitutionCombineRule(R.CoefficientCombineRule.Multiply)
        .setFrictionCombineRule(R.CoefficientCombineRule.Multiply),
      body,
    );

    let at: Vector = body.translation();
    let velocity: Vector = body.linvel();
    let turn: Vector = body.angvel();
    let everDown = false;
    /** In steps of the finer kind, so that no rounding adds up. */
    let steps = 0;
    while (steps < LONGEST * NEAR_HZ) {
      const speed = lengthOf(velocity);
      const reach = radius + 0.05 + (1.5 * speed) / AIR_HZ;
      const byWall = place.room(at.x, at.z) < reach;
      if (byWall && !walled) {
        build(R, world, ball, place);
        walled = true;
      }
      const near =
        steps % (NEAR_HZ / AIR_HZ) !== 0 ||
        at.y - radius < 0.05 + (1.5 * Math.max(0, -velocity.y)) / AIR_HZ ||
        byWall;
      const hz = near ? NEAR_HZ : AIR_HZ;
      world.timestep = 1 / hz;

      const next = place.surfaceAt(at.x + velocity.x / hz, at.z + velocity.z / hz);
      if (next !== surface) {
        surface = next;
        floor.setRestitution(surface.bounce);
      }
      floor.setFriction(velocity.y < -MIN_HOP ? gripInBlow(ball, surface) : surface.grip);
      const pull = ball.pull(velocity, Math.max(0, at.y - radius), turn);
      const force = { ...pull };
      // Between two steps gravity alone can lift or drop a rolling ball by this much.
      const rolls =
        at.y < radius + 0.004 + 9.81 / (hz * hz) && Math.abs(velocity.y) < 0.15 + 9.81 / hz;
      const pace = flat(velocity);
      if (rolls && pace > 0) {
        // How fast its underside slides over the ground. Until it grips, friction brakes it.
        const slip = flat({
          x: velocity.x + turn.z * radius,
          y: 0,
          z: velocity.z - turn.x * radius,
        });
        if (slip < SLIDES * pace) {
          const brake = Math.min(ROLLING_MASS * place.roll, pace * hz) / pace;
          force.x -= brake * velocity.x;
          force.z -= brake * velocity.z;
        }
      }
      body.resetForces(true);
      body.addForce({ x: force.x * mass, y: force.y * mass, z: force.z * mass }, true);
      world.step();
      steps += NEAR_HZ / hz;

      const before = velocity;
      at = body.translation();
      velocity = body.linvel();
      turn = body.angvel();
      const down = at.y < radius + 0.004 + 9.81 / (hz * hz);
      let touch: Moment["touch"] = null;
      if (before.y < -MIN_HOP && velocity.y > before.y + BLOW && at.y < radius + 0.3) {
        touch = "ground";
        const kept = keptBy(ball, surface, before);
        velocity = {
          x: velocity.x * kept,
          y: velocity.y < MIN_HOP ? 0 : velocity.y,
          z: velocity.z * kept,
        };
        turn = { x: turn.x * kept, y: turn.y, z: turn.z * kept };
        body.setLinvel(velocity, true);
        body.setAngvel(turn, true);
      } else if (
        flat({
          x: velocity.x - before.x - pull.x / hz,
          y: 0,
          z: velocity.z - before.z - pull.z / hz,
        }) > BLOW &&
        byWall
      )
        touch = "wall";
      // One that comes down faster is about to bounce.
      if (down && !everDown && velocity.y > -MIN_HOP) {
        everDown = true;
        touch ??= "ground";
      }
      const enough = see({
        seconds: steps / NEAR_HZ,
        position: at,
        velocity,
        spin: turn,
        down,
        touch,
      });
      if (enough || (down && Math.abs(velocity.y) < STILL && flat(velocity) < STILL)) return;
    }
  } finally {
    world.free();
  }
};
