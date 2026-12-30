import type { World } from "@dimforge/rapier3d-compat";

import { gripInBlow, type Rapier } from "./ballFlight";
import { inRapier, lengthOf, ORIGIN, placed } from "./shapes";
import type { Struck } from "./strike";
import type { Ball, Part, Turn, Vector } from "./things";

/**
 * Something soft and open that is held out for a ball, such as a glove. Seen from its own middle,
 * with the opening towards -z.
 */
export interface Pouch {
  /** Its sides. They hold their shape. */
  walls: readonly Part[];
  /** Its bottom. It is pushed back along +z when something lands in it. */
  bottom: Part;
  /** Of the whole, with what holds it, in kg. */
  mass: number;
  /** About every axis, in kg m². */
  inertia: number;
  /** The share of its speed that whoever holds it takes away, per second. */
  braked: number;
  /** The bottom as a loose sheet: kg, N/m, N s/m, and how many metres it can be pushed back. */
  sheet: { mass: number; push: number; brake: number; give: number };
}

/** A ball in or beside a pouch. */
export interface Landed extends Struck {
  /** Its velocity as seen from the pouch, which moves and turns itself by then. */
  seen: Vector;
  /** Ball and pouch from the first moment to the last, for somebody who moves as the pouch did at first. */
  way: readonly OnTheWay[];
}

/** Where a ball and the pouch around it are. */
export interface OnTheWay {
  seconds: number;
  ball: Vector;
  /** The middle of the pouch, and how the ball has turned it. */
  pouch: { position: Vector; turn: Turn };
}

/**
 * How far the ball goes in a step, in metres, and the longest step in seconds. In a longer one it is
 * pushed away by an edge that it would just miss. All of these numbers are part of the result.
 */
const STRIDE = 0.004;
const LONGEST = 1 / 1000;
/** Seconds between two moments of the way through it. */
const NOTED = 0.002;
/** Tries to get all pushes of one step right at once. */
const TRIES = 8;
/** Nothing else changes the ball's speed here, so any change is a touch. In m/s, above rounding. */
const TOUCH = 0.001;

const minus = (a: Vector, b: Vector): Vector => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross = (a: Vector, b: Vector): Vector => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
/** A direction seen by something that is turned. */
const seenFrom = ({ x, y, z, w }: Turn, v: Vector): Vector => {
  const back = { x: -x, y: -y, z: -z };
  const once = cross(back, v);
  const twice = cross(back, once);
  return {
    x: v.x + 2 * (w * once.x + twice.x),
    y: v.y + 2 * (w * once.y + twice.y),
    z: v.z + 2 * (w * once.z + twice.z),
  };
};

/**
 * Where a ball is `after` seconds from the moment that it touches a pouch, for example when fingers
 * have closed. It starts in front of the pouch, as seen from there. The position that comes back is
 * seen from the pouch, which the ball has pushed and turned by then, and so is `seen`; its velocity and
 * spin are those for somebody who moves as the pouch did at first. Null if the ball flies past.
 */
export const flyInto = (
  R: Rapier,
  ball: Pick<Ball, "radius" | "mass" | "bounce" | "grip">,
  { position, velocity, spin }: Struck,
  { walls, bottom, mass, inertia, braked, sheet }: Pouch,
  after: number,
): Landed | null => {
  // Without a speed it would never get there.
  if (!(lengthOf(velocity) > 0)) return null;
  const world: World = new R.World({ x: 0, y: 0, z: 0 });
  try {
    world.numSolverIterations = TRIES;
    const { Multiply } = R.CoefficientCombineRule;
    const flying = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setCanSleep(false)
        .setCcdEnabled(true)
        .setTranslation(position.x, position.y, position.z)
        .setLinvel(velocity.x, velocity.y, velocity.z)
        .setAngvel(spin),
    );
    world.createCollider(
      R.ColliderDesc.ball(ball.radius)
        .setMass(ball.mass)
        .setRestitution(ball.bounce)
        .setFriction(ball.grip)
        .setRestitutionCombineRule(Multiply)
        .setFrictionCombineRule(Multiply),
      flying,
    );
    const loose = (kilos: number, turning: number) =>
      world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setCanSleep(false)
          .setAdditionalMassProperties(
            kilos,
            { x: 0, y: 0, z: 0 },
            { x: turning, y: turning, z: turning },
            { x: 0, y: 0, z: 0, w: 1 },
          ),
      );
    const pouch = loose(mass, inertia);
    pouch.setLinearDamping(braked);
    pouch.setAngularDamping(2 * braked);
    const back = loose(sheet.mass, inertia * (sheet.mass / mass));
    const slides = world.createImpulseJoint(
      R.JointData.prismatic(ORIGIN.position, ORIGIN.position, { x: 0, y: 0, z: 1 }),
      pouch,
      back,
      true,
    ) as InstanceType<Rapier["PrismaticImpulseJoint"]>;
    slides.setContactsEnabled(false);
    slides.setLimits(0, sheet.give);
    slides.configureMotorModel(R.MotorModel.ForceBased);
    slides.configureMotorPosition(0, sheet.push, sheet.brake);
    for (const part of [...walls, bottom]) {
      const { desc, pose: middle } = inRapier(R, part.shape);
      const at = placed(part.pose ?? ORIGIN, middle);
      world.createCollider(
        desc
          .setTranslation(at.position.x, at.position.y, at.position.z)
          .setRotation(at.turn)
          .setDensity(0)
          .setRestitution(part.surface.bounce)
          .setFriction(gripInBlow(ball, part.surface))
          .setRestitutionCombineRule(Multiply)
          .setFrictionCombineRule(Multiply),
        part === bottom ? back : pouch,
      );
    }

    const far = lengthOf(position) + 0.1;
    let last: Vector = velocity;
    let left: number | null = null;
    let seconds = 0;
    const way: OnTheWay[] = [];
    const note = () => {
      const [ball, middle, turn] = [flying.translation(), pouch.translation(), pouch.rotation()];
      way.push({
        seconds,
        ball: { x: ball.x, y: ball.y, z: ball.z },
        pouch: {
          position: { x: middle.x, y: middle.y, z: middle.z },
          turn: { x: turn.x, y: turn.y, z: turn.z, w: turn.w },
        },
      });
    };
    note();
    while (left === null || left > 1e-9) {
      const step = Math.min(LONGEST, STRIDE / lengthOf(last), left ?? Infinity);
      world.timestep = step;
      world.step();
      seconds += step;
      const now = flying.linvel();
      const touched = lengthOf(minus(now, last)) > TOUCH;
      if (left !== null) left -= step;
      else if (touched) left = after;
      else if (lengthOf(flying.translation()) > far) return null;
      last = now;
      const done = left !== null && left <= 1e-9;
      if (touched || done || seconds - way[way.length - 1]!.seconds >= NOTED) note();
    }
    const [at, turn] = [flying.translation(), pouch.rotation()];
    const leather = pouch.velocityAtPoint(at);
    return {
      position: seenFrom(turn, minus(at, pouch.translation())),
      velocity: flying.linvel(),
      spin: flying.angvel(),
      seen: seenFrom(turn, minus(flying.linvel(), leather)),
      way,
    };
  } finally {
    world.free();
  }
};
