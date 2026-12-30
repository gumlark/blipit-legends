import type { Collider, ColliderDesc, RigidBody, World } from "@dimforge/rapier3d-compat";

import { gapTo, inRapier, lengthOf, ORIGIN, placed, type Round, roundThing } from "./shapes";
import type { Ball, Mover, Name, Place, Pose, Surface, Thing, Vector } from "./things";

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
  touch: Name | null;
}

/** What `touch` says when it was the ground. */
export const GROUND: Name = { id: "ground", kind: "ground" };

export interface Throw {
  position: Vector;
  velocity: Vector;
  spin: Vector;
}

/** The speed at which the pace of a surface was measured. */
export const PACE_SPEED = 31;

const LONGEST = 24;
const AIR_HZ = 50;
/** Near something to hit, so that a ball doesn't touch it a step too early. */
const NEAR_HZ = 200;
/** Right before it meets something that moves. Rapier's sweep misses some of those in a longer step. */
const MEET_HZ = 1600;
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
export const gripInBlow = (ball: Ball, { bounce, grip }: Surface) =>
  grip * (1 + ball.bounce * bounce);

/** Every collider is made here: the two things that touch have to be multiplied. */
const add = (
  R: Rapier,
  world: World,
  shape: ColliderDesc,
  { bounce, grip }: Surface,
  body?: RigidBody,
): Collider =>
  world.createCollider(
    shape
      .setRestitution(bounce)
      .setFriction(grip)
      .setRestitutionCombineRule(R.CoefficientCombineRule.Multiply)
      .setFrictionCombineRule(R.CoefficientCombineRule.Multiply),
    body,
  );

/** Metres from a spot to the nearest part. */
const gap = ({ parts }: Thing | Mover, pose: Pose, spot: Vector) =>
  Math.min(...parts.map((part) => gapTo(part, pose, spot)));

/** Whether a spot is so far from something fixed that its parts needn't be looked at. */
const isFar = ({ middle, radius }: Round, spot: Vector, reach: number): boolean => {
  const [x, y, z] = [spot.x - middle.x, spot.y - middle.y, spot.z - middle.z];
  return x * x + y * y + z * z > (radius + reach) * (radius + reach);
};

/** Something hard, which is put into the world when the ball first gets near: every shape costs time. */
interface Obstacle {
  thing: Thing | Mover;
  colliders: Collider[] | null;
  /** Only for what moves. */
  body: RigidBody | null;
  gone?: true;
  /** Only for what never moves. A park has hundreds of those, so the far ones are passed over. */
  round: Round | null;
}

const poseOf = (thing: Thing | Mover, seconds: number): Pose =>
  "poseAt" in thing ? thing.poseAt(seconds) : (thing.pose ?? ORIGIN);

const putUp = (R: Rapier, world: World, ball: Ball, obstacle: Obstacle, seconds: number) => {
  const { thing } = obstacle;
  const whole = poseOf(thing, seconds);
  if ("poseAt" in thing) {
    const { x, y, z } = whole.position;
    const desc = R.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z);
    if (whole.turn) desc.setRotation(whole.turn);
    obstacle.body = world.createRigidBody(desc);
  }
  obstacle.colliders = thing.parts.map(({ shape, pose, surface }) => {
    const { desc, pose: middle } = inRapier(R, shape);
    const inThing = placed(pose ?? ORIGIN, middle);
    // A part of something that moves stays as it is placed in it. The others stand in the world.
    const { position, turn } = obstacle.body ? inThing : placed(whole, inThing);
    desc.setTranslation(position.x, position.y, position.z).setRotation(turn);
    const rough = { ...surface, grip: gripInBlow(ball, surface) };
    return add(R, world, desc, rough, obstacle.body ?? undefined);
  });
};

/** What pushed a ball at this spot: the nearest thing, or null if that is the ground. */
const pusherOf = (obstacles: readonly Obstacle[], spot: Vector, push: Vector): Name | null => {
  // The ground pushes up and holds the ball back by less than that. A wall pushes it aside.
  let [name, least]: [Name | null, number] = [null, push.y > flat(push) ? spot.y : Infinity];
  for (const { thing, colliders } of obstacles) {
    for (const collider of colliders ?? []) {
      // Rapier knows the true shape of a hull. `gap` only knows the box around it.
      const { point } = collider.projectPoint(spot, true)!;
      const far = lengthOf({ x: point.x - spot.x, y: point.y - spot.y, z: point.z - spot.z });
      if (far < least) [name, least] = [{ id: thing.id, kind: thing.kind }, far];
    }
  }
  return name;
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
  /** Whatever moves while the ball flies, in a fixed order. */
  movers: readonly Mover[] = [],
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
    const obstacles: Obstacle[] = [...place.things, ...movers].map((thing) => ({
      thing,
      colliders: null,
      body: null,
      round: "poseAt" in thing ? null : roundThing(thing),
    }));
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setCanSleep(false)
        // Fixed things are safe without it. Something that moves would let a fast ball through.
        .setCcdEnabled(movers.length > 0)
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
    /** In steps of the finest kind, so that no rounding adds up. */
    let steps = 0;
    while (steps < LONGEST * MEET_HZ) {
      const speed = lengthOf(velocity);
      const reach = radius + 0.05 + (1.5 * speed) / AIR_HZ;
      const now = steps / MEET_HZ;
      let [close, meets] = [false, false];
      for (const obstacle of obstacles) {
        const { thing, round } = obstacle;
        if (obstacle.gone || (round && isFar(round, at, reach))) continue;
        if ("until" in thing && now >= thing.until!) {
          obstacle.colliders?.forEach((collider) => world.removeCollider(collider, false));
          obstacle.colliders = null;
          obstacle.gone = true;
          continue;
        }
        const pose = poseOf(thing, now);
        let extra = 0;
        if ("poseAt" in thing) {
          const { x, y, z } = thing.poseAt(now + 1 / AIR_HZ).position;
          const { position } = pose;
          extra = 1.5 * lengthOf({ x: x - position.x, y: y - position.y, z: z - position.z });
        }
        const away = gap(thing, pose, at);
        if (away >= reach + extra) continue;
        close = true;
        if ("poseAt" in thing)
          meets ||= away < radius + 0.05 + ((1.5 * speed) / AIR_HZ + extra) * (AIR_HZ / NEAR_HZ);
        if (!obstacle.colliders) putUp(R, world, ball, obstacle, now);
      }
      // One that stays down has nothing to hit.
      const settled = at.y < radius + 0.002 && Math.abs(velocity.y) < 0.05;
      const near =
        steps % (MEET_HZ / AIR_HZ) !== 0 ||
        (!settled && at.y - radius < 0.05 + (1.5 * Math.max(0, -velocity.y)) / AIR_HZ) ||
        close;
      const fine = meets || steps % (MEET_HZ / NEAR_HZ) !== 0;
      const hz = fine ? MEET_HZ : near ? NEAR_HZ : AIR_HZ;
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
      for (const { thing, body: moving } of obstacles) {
        if (!moving) continue;
        const { position, turn } = poseOf(thing, now + 1 / hz);
        moving.setNextKinematicTranslation(position);
        if (turn) moving.setNextKinematicRotation(turn);
      }
      world.step();
      steps += MEET_HZ / hz;

      const before = velocity;
      at = body.translation();
      velocity = body.linvel();
      turn = body.angvel();
      const down = at.y < radius + 0.004 + 9.81 / (hz * hz);
      let touch: Moment["touch"] = null;
      // One that hopped can't be higher than its new speed takes it in one step. Anything else that turned
      // it back up is a thing low down.
      const fromGround = at.y < radius + 0.01 + Math.max(0, velocity.y) / hz;
      if (before.y < -MIN_HOP && velocity.y > before.y + BLOW && fromGround) {
        touch = GROUND;
        const kept = keptBy(ball, surface, before);
        velocity = {
          x: velocity.x * kept,
          y: velocity.y < MIN_HOP ? 0 : velocity.y,
          z: velocity.z * kept,
        };
        turn = { x: turn.x * kept, y: turn.y, z: turn.z * kept };
        body.setLinvel(velocity, true);
        body.setAngvel(turn, true);
      } else if (close) {
        const push = {
          x: velocity.x - before.x - pull.x / hz,
          y: velocity.y - before.y - pull.y / hz,
          z: velocity.z - before.z - pull.z / hz,
        };
        if (lengthOf(push) > BLOW) touch = pusherOf(obstacles, at, push);
      }
      // One that comes down faster is about to bounce.
      if (down && !everDown && velocity.y > -MIN_HOP) {
        everDown = true;
        touch ??= GROUND;
      }
      const enough = see({
        seconds: steps / MEET_HZ,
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
