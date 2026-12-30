/** One ball in a Rapier world, from the hit until it lies still. The whole path is worked out at once,
 * as the engine does today, so that fielders can look ahead along it. */
import type { Ball, Surface } from "./things";

/** Structural, so that the published package and our own build both fit. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Rapier = any;

interface Vector {
  x: number;
  y: number;
  z: number;
}

export interface Hit {
  ball: Ball;
  /** Height of the centre above the ground. */
  height: number;
  velocity: Vector;
  spin: Vector;
}

export interface Place {
  /** What the ground is made of here. */
  surfaceAt: (x: number, z: number) => Surface;
  wall: Surface;
  /** Boxes standing on the ground: centre, half length, height and turn about the upright axis. */
  walls: readonly { x: number; z: number; half: number; height: number; turn: number }[];
  celsius: number;
}

export interface Settings {
  /** Steps a second in the air. */
  hz: number;
  /** Lets the ball spin freely. Only in our own build. */
  freeSpin: boolean;
  /**
   * formulas: a surface takes speed from each hop and from a roll, by our own numbers.
   * numbers: only Rapier's bounce, friction and damping.
   */
  ground: "formulas" | "numbers";
  /** Damping of a ball on the ground, for "numbers". */
  damping?: number;
}

export interface Path {
  /** Seconds, then the ball's place, 50 a second. */
  points: [number, number, number, number][];
  hops: { time: number; x: number; z: number }[];
  steps: number;
}

const GAS = 101325 / 287.05;
const LONGEST = 24;
const MIN_HOP = 0.7;
/** A ball slides while its underside is faster than this share of its own speed. */
const SLIDES = 0.1;
/**
 * Steps a second for a ball that rolls or slides. It turns by more than a radian in a longer step,
 * and then Rapier lets it sink into the ground and roll at the wrong speed.
 */
const ROLL_HZ = 200;

/** Air on a spinning ball: drag with the square of its speed, and lift across its spin. */
export const airOn = (ball: Ball, celsius: number) => {
  const push = (0.5 * GAS * Math.PI * ball.radius ** 2) / ((273.15 + celsius) * ball.mass);
  const { fast, slow, from, to } = ball.drag;
  return (v: Vector, w: Vector): Vector => {
    const speed = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
    if (speed === 0) return { x: 0, y: 0, z: 0 };
    const cd = fast + (slow - fast) * Math.min(1, Math.max(0, (from - speed) / (from - to)));
    const cx = w.y * v.z - w.z * v.y;
    const cy = w.z * v.x - w.x * v.z;
    const cz = w.x * v.y - w.y * v.x;
    const across = Math.sqrt(cx * cx + cy * cy + cz * cz);
    const factor = Math.min(0.6, (ball.radius * across) / (speed * speed));
    const cl = ball.lift * Math.min(1.5 * factor, 0.09 + 0.6 * factor);
    const up = across > 0 ? (push * cl * speed * speed) / across : 0;
    const back = push * cd * speed;
    return { x: cx * up - v.x * back, y: cy * up - v.y * back, z: cz * up - v.z * back };
  };
};

/** The share of its forward speed that yielding ground leaves, as in the engine's `hop`. */
const kept = (ball: Ball, surface: Surface, into: Vector): number => {
  if (surface.pace === undefined) return 1;
  const bounce = ball.bounce * surface.bounce;
  const forward = Math.sqrt(3) / 2;
  const rigid =
    forward - Math.min((forward * 2) / 7, (ball.grip * surface.grip * (1 + bounce)) / 2);
  const target = Math.sqrt(Math.max(0, surface.pace ** 2 - bounce ** 2 / 4));
  const speed = Math.sqrt(into.x ** 2 + into.y ** 2 + into.z ** 2);
  const load = Math.min(1, (-2 * into.y) / speed) * Math.min(1, speed / 31);
  return 1 - Math.max(0, 1 - target / rigid) * load;
};

export const fly = (R: Rapier, hit: Hit, place: Place, settings: Settings): Path => {
  const { ball } = hit;
  const { hz, freeSpin, ground, damping = 0 } = settings;
  const { radius, mass } = ball;
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  const rule = R.CoefficientCombineRule.Multiply;
  const made = (shape: Rapier, surface: Surface) =>
    shape
      .setRestitution(surface.bounce)
      .setFriction(surface.grip)
      .setRestitutionCombineRule(rule)
      .setFrictionCombineRule(rule);
  const floor = world.createCollider(
    made(R.ColliderDesc.cuboid(300, 1, 300).setTranslation(0, -1, 0), place.surfaceAt(0, 0)),
  );
  for (const { x, z, half, height, turn } of place.walls)
    world.createCollider(
      made(R.ColliderDesc.cuboid(half, height / 2, 0.15), place.wall)
        .setTranslation(x, height / 2, z)
        .setRotation({ x: 0, y: Math.sin(turn / 2), z: 0, w: Math.cos(turn / 2) }),
    );
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setCanSleep(false)
      .setTranslation(0, hit.height, 0)
      .setLinvel(hit.velocity.x, hit.velocity.y, hit.velocity.z)
      .setAngvel(hit.spin),
  );
  if (freeSpin) body.setAllowFastRotation(true);
  world.createCollider(
    made(R.ColliderDesc.ball(radius).setMass(mass), {
      name: ball.name,
      bounce: ball.bounce,
      grip: ball.grip,
    }),
    body,
  );

  const air = airOn(ball, place.celsius);
  const path: Path = { points: [[0, 0, hit.height, 0]], hops: [], steps: 0 };
  let surface = place.surfaceAt(0, 0);
  let [at, velocity] = [body.translation() as Vector, body.linvel() as Vector];
  let time = 0;
  /** Steps left of this 50th of a second, and how many a second they are. */
  let left = 0;
  let rate = hz;
  while (time < LONGEST) {
    if (left === 0) {
      rate = at.y < radius + 0.05 && Math.abs(velocity.y) < 1 ? Math.max(hz, ROLL_HZ) : hz;
      left = rate / 50;
      world.timestep = 1 / rate;
    }
    // Between two steps gravity alone can lift or drop a rolling ball by this much.
    const down = at.y < radius + 0.004 + 9.81 / (rate * rate);
    const rolling = down && Math.abs(velocity.y) < 0.15 + 9.81 / rate;
    const next = place.surfaceAt(at.x + velocity.x / rate, at.z + velocity.z / rate);
    if (next !== surface) {
      surface = next;
      floor.setRestitution(surface.bounce);
      floor.setFriction(surface.grip);
    }
    const turn = body.angvel() as Vector;
    const push = air(velocity, turn);
    const flat = Math.sqrt(velocity.x ** 2 + velocity.z ** 2);
    // How fast the bottom of the ball still slides over the ground. Until it grips, friction brakes it.
    const slip = Math.hypot(velocity.x + turn.z * radius, velocity.z - turn.x * radius);
    if (rolling && ground === "formulas" && flat > 0 && slip < SLIDES * flat) {
      // Pushed at its centre, a rolling ball keeps 2 parts in 7 of the push for its spin.
      const brake = Math.min(1.4 * (surface.roll ?? 0), flat * rate) / flat;
      push.x -= brake * velocity.x;
      push.z -= brake * velocity.z;
    }
    if (ground === "numbers") body.setLinearDamping(down ? damping : 0);
    body.resetForces(true);
    body.addForce({ x: push.x * mass, y: push.y * mass, z: push.z * mass }, true);
    world.step();
    path.steps++;
    const before = velocity;
    at = body.translation();
    velocity = body.linvel();
    time += 1 / rate;
    left--;
    if (before.y < -MIN_HOP && velocity.y > before.y + 1 && at.y < radius + 0.3) {
      path.hops.push({ time, x: at.x, z: at.z });
      if (ground === "formulas") {
        const share = kept(ball, surface, before);
        const spin = body.angvel();
        velocity = {
          x: velocity.x * share,
          y: velocity.y < MIN_HOP ? 0 : velocity.y,
          z: velocity.z * share,
        };
        body.setLinvel(velocity, true);
        body.setAngvel({ x: spin.x * share, y: spin.y, z: spin.z * share }, true);
      }
    }
    if (left === 0) path.points.push([time, at.x, at.y, at.z]);
    if (path.hops.length > 0 && at.y < radius + 0.01 && Math.hypot(velocity.x, velocity.z) < 0.1)
      break;
  }
  path.points.push([time, at.x, at.y, at.z]);
  world.free();
  return path;
};
