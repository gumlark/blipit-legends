import { BASKET, basketSpot, type LooseBall } from "@blipit/scene3d/field/ballBasket";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import {
  cross,
  fromBasis,
  length,
  mix,
  normalize,
  perpendicular,
  slerp,
  sub,
} from "@blipit/scene3d/motion/vec";
import { BUCKET, type BucketPose, inBucket } from "@blipit/scene3d/timeline/bucket";
import type Rapier from "@dimforge/rapier3d-compat";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";

/** What a ball can knock on. */
export type KnocksOn = "bucket" | "basket" | "ball" | "grass";

/** A ball that hit something, hard enough to be heard. */
export interface Knock {
  on: KnocksOn;
  at: Vec3;
  /** By how many metres a second it was turned or stopped. */
  speed: number;
}

/** Part of somebody's body, round and as long as it was the first time. */
export interface BodyPart {
  from: Vec3;
  to: Vec3;
  radius: number;
}

/** The balls that the pitcher takes his from. They only are something to look at. */
export interface BallBasket {
  arm: "L" | "R";
  balls: LooseBall[];
  /** How many he can still reach. */
  readonly left: number;
  /** Takes out the one on top, and the others settle. */
  take(): void;
  /** Picks up those that lie beside it, before more come. */
  tidy(): void;
  /**
   * Where the coach has the bucket at the end of the next step. The first time it comes full of
   * balls, or empty. Without one it is gone, with whatever is still in it.
   */
  carry(bucket: BucketPose | null, isFull?: boolean): void;
  /** Where his body is at the end of the next step, always the same parts. No ball goes through. */
  stand(parts: readonly BodyPart[]): void;
  readonly hasBucket: boolean;
  /** Says whether any ball moved. */
  step(seconds: number): boolean;
  /** What the balls knocked on in the last step. */
  readonly knocks: readonly Knock[];
  dispose(): void;
}

/**
 * Short enough that no ball gets through anything. Rapier's own guard against that (CCD) has to stay
 * off: it holds a ball back while the wall of a bucket on the move goes on, right through it.
 */
const STEP = 1 / 120;
/** Seconds of falling at most before the first picture. */
const SETTLES = 2;
const COARSE = 1 / 60;
/** Its surface is multiplied by that of what it touches, so every surface has its own share. */
const BASEBALL = { radius: 0.0368, mass: 0.145, friction: 1, bounce: 0.55 } as const;
const GRASS = { friction: 0.4, bounce: 0.73 } as const;
/** Nobody has measured one. These look right. */
const WIRE = { friction: 0.3, bounce: 0.5 } as const;
/** How quickly the grass stops a ball that rolls, each second. */
const ROLLS = 3;
const GRAVITY = 9.81;
const WALL = 0.02;
/** Metres a second under which nobody hears a knock. A ball that only lies there makes none. */
const HEARD = 0.5;
const PLASTIC = { friction: 0.25, bounce: 0.45 } as const;
const CLOTH = { friction: 0.4, bounce: 0.2 } as const;
/** The wall of the bucket is made of this many boards. */
const BOARDS = 12;
/**
 * Half as thick as its wall is at the rim, where the balls roll over it, and as the rest of it. The
 * balls lie against that as he walks, and a thin one goes right through them. It grows outward.
 */
const SHELL = { rim: 0.012, rest: 0.035 } as const;
/** Metres from the rim down to where it is thicker. */
const LIP = 0.1;
/** Balls that lie round the one in the middle, and how far from it. */
const ROUND = { balls: 6, out: 0.082, each: 0.076 } as const;
/** Metres more to every side in which a ball still is in the bucket. */
const ABOUT = 0.03;

export const createBasket = (
  rapier: typeof Rapier,
  arm: "L" | "R",
  count: number = BASKET.holds,
): BallBasket => {
  const [x, ground, z] = basketSpot(arm);
  const { half, floor, rim, holds } = BASKET;
  const world = new rapier.World({ x: 0, y: -GRAVITY, z: 0 });
  world.timestep = COARSE;
  /** Tells which balls have just met something. */
  const meets = new rapier.EventQueue(true);
  /** What the things are made of that a ball can knock on, by their number. */
  const madeOf = new Map<number, KnocksOn>();
  const bodyOf = new Map<number, Rapier.RigidBody>();
  let knocks: Knock[] = [];
  const wall = (
    size: Vec3,
    at: Vec3,
    { friction, bounce }: { friction: number; bounce: number } = WIRE,
  ) => {
    const { handle } = world.createCollider(
      rapier.ColliderDesc.cuboid(...size)
        .setTranslation(...at)
        .setFriction(friction)
        .setRestitution(bounce),
    );
    madeOf.set(handle, "basket");
    return handle;
  };
  const [tall, middle] = [(rim - floor) / 2, ground + (floor + rim) / 2];
  wall([half + WALL, WALL, half + WALL], [x, ground + floor - WALL, z]);
  madeOf.set(wall([5, 0.1, 25], [x, ground - 0.1, z], GRASS), "grass");
  for (const side of [-1, 1]) {
    wall([WALL, tall, half + WALL], [x + side * (half + WALL), middle, z]);
    wall([half + WALL, tall, WALL], [x, middle, z + side * (half + WALL)]);
  }
  let bodies: Rapier.RigidBody[] = [];
  let isStill = false;
  const add = (at: Vec3, speed: Vec3 = [0, 0, 0]) => {
    const body = world.createRigidBody(
      rapier.RigidBodyDesc.dynamic()
        .setTranslation(...at)
        .setLinvel(...speed)
        .setAngvel({ x: bodies.length % 5, y: 2, z: bodies.length % 3 })
        .setAngularDamping(ROLLS),
    );
    const { radius, mass, friction, bounce } = BASEBALL;
    const { Multiply } = rapier.CoefficientCombineRule;
    const { handle } = world.createCollider(
      rapier.ColliderDesc.ball(radius)
        .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS)
        .setMass(mass)
        .setFriction(friction)
        .setFrictionCombineRule(Multiply)
        .setRestitution(bounce)
        .setRestitutionCombineRule(Multiply),
      body,
    );
    madeOf.set(handle, "ball");
    bodyOf.set(handle, body);
    bodies.push(body);
    isStill = false;
  };
  /** Never twice the same way, and still the same in every basket. */
  const aside = (n: number, by: number) => Math.sin(n * by) * half * 0.35;
  const isIn = (body: Rapier.RigidBody) => {
    const at = body.translation();
    return (
      Math.abs(at.x - x) < half &&
      Math.abs(at.z - z) < half &&
      at.y > ground + floor &&
      at.y < ground + rim + 0.05
    );
  };
  let bucket: {
    body: Rapier.RigidBody;
    was: BucketPose;
    now: BucketPose;
  } | null = null;
  let parts: { body: Rapier.RigidBody; was: BodyPart; now: BodyPart }[] = [];
  const poseOf = ({ from, to }: BodyPart) => {
    const along = normalize(sub(to, from));
    const aside = perpendicular(along);
    return { at: mix(from, to, 0.5), turn: fromBasis(aside, along, cross(aside, along)) };
  };
  const buildPart = (part: BodyPart) => {
    const { at, turn } = poseOf(part);
    const body = world.createRigidBody(
      rapier.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(...at)
        .setRotation(quat(turn)),
    );
    world.createCollider(
      rapier.ColliderDesc.capsule(length(sub(part.to, part.from)) / 2, part.radius)
        .setFriction(CLOTH.friction)
        .setRestitution(CLOTH.bounce),
      body,
    );
    return { body, was: part, now: part };
  };
  const place3 = ([a, b, c]: Vec3) => ({ x: a, y: b, z: c });
  const quat = ([a, b, c, w]: BucketPose["turn"]) => ({ x: a, y: b, z: c, w });
  /** A bottom and boards all round, open at the top. Its middle is that of its rim. */
  const buildBucket = (pose: BucketPose) => {
    const { radius, deep } = BUCKET;
    const body = world.createRigidBody(
      rapier.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(...pose.at)
        .setRotation(quat(pose.turn)),
    );
    const board = (desc: Rapier.ColliderDesc) => {
      desc.setFriction(PLASTIC.friction).setRestitution(PLASTIC.bounce);
      madeOf.set(world.createCollider(desc, body).handle, "bucket");
    };
    board(
      rapier.ColliderDesc.cylinder(SHELL.rest, radius).setTranslation(0, -deep - SHELL.rest, 0),
    );
    for (let i = 0; i < BOARDS; i++) {
      const angle = (i * 2 * Math.PI) / BOARDS;
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
      for (const [thick, from, to] of [
        [SHELL.rim, 0, LIP],
        [SHELL.rest, LIP, deep],
      ] as const) {
        const out = radius + thick;
        const wide = (radius + 2 * thick) * Math.tan(Math.PI / BOARDS);
        board(
          rapier.ColliderDesc.cuboid(wide, (to - from) / 2, thick)
            .setTranslation(sin * out, -(from + to) / 2, cos * out)
            .setRotation({ x: 0, y: Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) }),
        );
      }
    }
    return body;
  };
  const isInBucket = (body: Rapier.RigidBody) => {
    if (!bucket) return false;
    const at = body.translation();
    const { at: top } = bucket.now;
    const down = inBucket({ ...bucket.now, at: [0, 0, 0] }, [0, 1, 0]);
    const off: Vec3 = [at.x - top[0], at.y - top[1], at.z - top[2]];
    const deep = off[0] * down[0] + off[1] * down[1] + off[2] * down[2];
    const aside = Math.hypot(...off.map((v, i) => v - down[i]! * deep));
    return deep > -ABOUT && deep < BUCKET.deep + ABOUT && aside < BUCKET.radius + ABOUT;
  };
  /** Settled before anybody sees it, like the basket. */
  const fillBucket = (pose: BucketPose) => {
    const { balls, out, each } = ROUND;
    for (let n = 0; n < holds; n++) {
      const layer = Math.floor(n / (balls + 1));
      const i = n % (balls + 1);
      const angle = (i * 2 * Math.PI) / balls + layer * 0.5;
      const from = i === balls ? 0 : out;
      const down = BUCKET.deep - BASEBALL.radius - 0.005 - layer * each;
      add(inBucket(pose, [Math.cos(angle) * from, down, Math.sin(angle) * from]));
    }
    world.timestep = COARSE;
    for (let t = 0; t < SETTLES / 2; t += COARSE) advance();
    world.timestep = STEP;
  };
  const forget = (body: Rapier.RigidBody) => {
    for (let i = 0; i < body.numColliders(); i++) {
      const { handle } = body.collider(i);
      madeOf.delete(handle);
      bodyOf.delete(handle);
    }
    world.removeRigidBody(body);
  };
  const drop = (gone: (body: Rapier.RigidBody) => boolean) => {
    // A body that is gone can't be asked where it is, so they are told apart first.
    const away = new Set(bodies.filter(gone));
    bodies = bodies.filter((body) => !away.has(body));
    for (const body of away) forget(body);
  };
  const isLost = (body: Rapier.RigidBody) => body.translation().y < ground - 1;
  /** How much faster, slower or otherwise a ball goes than before the step, but for its fall. */
  const turnedBy = (body: Rapier.RigidBody, was: Rapier.Vector | undefined) => {
    if (!was) return 0;
    const now = body.linvel();
    return Math.hypot(now.x - was.x, now.y - was.y + GRAVITY * world.timestep, now.z - was.z);
  };
  const advance = () => {
    const before = new Map(bodies.map((body) => [body.handle, body.linvel()]));
    world.step(meets);
    meets.drainCollisionEvents((a, b, isMeeting) => {
      const ball = bodyOf.get(a) ?? bodyOf.get(b);
      if (!isMeeting || !ball) return;
      const speed = turnedBy(ball, before.get(ball.handle));
      if (speed < HEARD) return;
      const on = madeOf.get(bodyOf.has(a) ? b : a);
      const { x, y, z } = ball.translation();
      // The coach's clothes make no sound.
      if (on) knocks.push({ on, at: [x, y, z], speed });
    });
    // Off the edge of what there is of the grass it would fall for ever.
    if (bodies.some(isLost)) drop(isLost);
    isStill = bodies.every((body) => body.isSleeping());
  };
  const place = () => {
    basket.balls = bodies.map((body) => {
      const [at, turn] = [body.translation(), body.rotation()];
      return { at: [at.x, at.y, at.z], turn: [turn.x, turn.y, turn.z, turn.w] };
    });
  };
  const basket: BallBasket = {
    arm,
    balls: [],
    get left() {
      return bodies.filter(isIn).length;
    },
    get hasBucket() {
      return bucket !== null;
    },
    take() {
      const inside = bodies.filter(isIn);
      if (!inside.length) return;
      const top = inside.reduce((a, b) => (b.translation().y > a.translation().y ? b : a));
      bodies = bodies.filter((body) => body !== top);
      forget(top);
      for (const body of bodies) body.wakeUp();
      isStill = false;
      place();
    },
    tidy() {
      drop((body) => !isIn(body) && !isInBucket(body));
      place();
    },
    carry(pose, isFull = true) {
      if (!pose) {
        if (!bucket) return;
        drop(isInBucket);
        forget(bucket.body);
        bucket = null;
      } else if (bucket) {
        // Of the two ways to write down one turn, the one next to the last: else it would go all the
        // way round in between, and fling the balls away.
        const [a, b, c, w] = pose.turn;
        const isSame = bucket.was.turn.reduce((sum, v, i) => sum + v * pose.turn[i]!, 0) >= 0;
        const next = isSame ? pose : { ...pose, turn: [-a, -b, -c, -w] as const };
        const { was } = bucket;
        const moved = [...next.at.map((v, i) => v - was.at[i]!), ...next.turn.map((v, i) => v - was.turn[i]!)]; // prettier-ignore
        if (Math.hypot(...moved) > 1e-5) {
          // Rapier leaves those that sleep hanging in the air.
          for (const ball of bodies) if (ball.isSleeping() && isInBucket(ball)) ball.wakeUp();
          isStill = false;
        }
        bucket.now = next;
        return;
      } else {
        bucket = { body: buildBucket(pose), was: pose, now: pose };
        if (isFull) fillBucket(pose);
      }
      place();
    },
    stand(next) {
      if (next.length !== parts.length) {
        for (const { body } of parts) world.removeRigidBody(body);
        parts = next.map(buildPart);
      } else parts.forEach((part, i) => (part.now = next[i]!));
    },
    get knocks() {
      return knocks;
    },
    step(seconds) {
      knocks = [];
      if (isStill) return false;
      if (seconds <= 0) return true;
      // Whole steps in every picture. With some left over the bucket would go now faster, now
      // slower, and its wall right through the balls.
      const steps = Math.max(1, Math.round(seconds / STEP));
      world.timestep = seconds / steps;
      const { was, now } = bucket ?? {};
      for (let i = 1; i <= steps; i++) {
        if (bucket && was && now) {
          const k = i / steps;
          const at = was.at.map((v, n) => v + (now.at[n]! - v) * k) as unknown as Vec3;
          bucket.body.setNextKinematicTranslation(place3(at));
          bucket.body.setNextKinematicRotation(quat(slerp(was.turn, now.turn, k)));
        }
        for (const { body, was, now } of parts) {
          const [from, to] = [mix(was.from, now.from, i / steps), mix(was.to, now.to, i / steps)];
          const { at, turn } = poseOf({ ...now, from, to });
          body.setNextKinematicTranslation(place3(at));
          body.setNextKinematicRotation(quat(turn));
        }
        advance();
      }
      if (bucket) bucket.was = bucket.now;
      for (const part of parts) part.was = part.now;
      place();
      return true;
    },
    dispose: () => {
      meets.free();
      world.free();
    },
  };
  // Poured in a layer at a time, before anybody looks.
  for (let n = 0; n < Math.min(count, holds); n++) {
    const [column, row] = [n % 3, Math.floor(n / 3) % 3];
    const gap = half * 0.6;
    const high = ground + floor + 0.06 + Math.floor(n / 9) * 0.09;
    add([
      x + (column - 1) * gap + aside(n, 3) * 0.2,
      high,
      z + (row - 1) * gap + aside(n, 7) * 0.2,
    ]);
  }
  for (let t = 0; t < SETTLES && !isStill; t += COARSE) advance();
  world.timestep = STEP;
  place();
  return basket;
};

/** The physics are there already: the pitches come from them. */
export const loadBasket = async (arm: "L" | "R", count?: number): Promise<BallBasket> => {
  await loadGamePhysics();
  const { default: rapier } = await import("@dimforge/rapier3d-compat");
  return createBasket(rapier, arm, count);
};
