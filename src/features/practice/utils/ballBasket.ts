import { BASKET, basketSpot, type LooseBall } from "@blipit/scene3d/field/ballBasket";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { CAGE, openSide } from "@blipit/scene3d/field/practiceNets";
import type Rapier from "@dimforge/rapier3d-compat";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";

/** The balls that the pitcher takes his from. They only are something to look at. */
export interface BallBasket {
  arm: "L" | "R";
  balls: LooseBall[];
  /** How many he can still reach. */
  readonly left: number;
  /** Takes out the one on top, and the others settle. */
  take(): void;
  /** Throws a new lot in from the plate. */
  refill(): void;
  /** Says whether any ball moved. */
  step(seconds: number): boolean;
  dispose(): void;
}

const STEP = 1 / 120;
/** Seconds of falling at most before the first picture. */
const SETTLES = 2;
const COARSE = 1 / 60;
/** Its surface is multiplied by that of what it touches, so every surface has its own share. */
const BASEBALL = { radius: 0.0368, mass: 0.145, friction: 1, bounce: 0.55 } as const;
const GRASS = { friction: 0.4, bounce: 0.73 } as const;
/** Nobody has measured one. These look right. */
const WIRE = { friction: 0.3, bounce: 0.5 } as const;
const GRAVITY = 9.81;
const WALL = 0.02;
/** From one ball thrown in to the next, and how long each is in the air, in seconds. */
const APART = 0.07;
const FLIES = 1.25;
/** Until the last one is in and lies still. */
export const REFILL_SECONDS = BASKET.holds * APART + FLIES + 0.4;

export const createBasket = (
  rapier: typeof Rapier,
  arm: "L" | "R",
  count: number = BASKET.holds,
): BallBasket => {
  const [x, ground, z] = basketSpot(arm);
  const { half, floor, rim, holds } = BASKET;
  const world = new rapier.World({ x: 0, y: -GRAVITY, z: 0 });
  world.timestep = COARSE;
  const wall = (
    size: Vec3,
    at: Vec3,
    { friction, bounce }: { friction: number; bounce: number } = WIRE,
  ) =>
    world.createCollider(
      rapier.ColliderDesc.cuboid(...size)
        .setTranslation(...at)
        .setFriction(friction)
        .setRestitution(bounce),
    );
  const [tall, middle] = [(rim - floor) / 2, ground + (floor + rim) / 2];
  wall([half + WALL, WALL, half + WALL], [x, ground + floor - WALL, z]);
  wall([5, 0.1, 25], [x, ground - 0.1, z], GRASS);
  for (const side of [-1, 1]) {
    wall([WALL, tall, half + WALL], [x + side * (half + WALL), middle, z]);
    wall([half + WALL, tall, WALL], [x, middle, z + side * (half + WALL)]);
  }
  let bodies: Rapier.RigidBody[] = [];
  let coming = 0;
  let next = 0;
  let owed = 0;
  let isStill = false;
  const add = (at: Vec3, speed: Vec3 = [0, 0, 0]) => {
    const body = world.createRigidBody(
      rapier.RigidBodyDesc.dynamic()
        .setTranslation(...at)
        .setLinvel(...speed)
        .setAngvel({ x: bodies.length % 5, y: 2, z: bodies.length % 3 })
        .setCcdEnabled(true),
    );
    const { radius, mass, friction, bounce } = BASEBALL;
    const { Multiply } = rapier.CoefficientCombineRule;
    world.createCollider(
      rapier.ColliderDesc.ball(radius)
        .setMass(mass)
        .setFriction(friction)
        .setFrictionCombineRule(Multiply)
        .setRestitution(bounce)
        .setRestitutionCombineRule(Multiply),
      body,
    );
    bodies.push(body);
    isStill = false;
  };
  /** Never twice the same way, and still the same in every basket. */
  const aside = (n: number, by: number) => Math.sin(n * by) * half * 0.35;
  const isIn = (body: Rapier.RigidBody) => {
    const at = body.translation();
    return Math.abs(at.x - x) < half && Math.abs(at.z - z) < half && at.y > ground + floor;
  };
  const throwIn = (n: number) => {
    // Beside the cage, where somebody has the line to the basket free.
    const from: Vec3 = [openSide(arm) * (CAGE.half + 0.6), 1.5, CAGE.mouth];
    const to: Vec3 = [x + aside(n, 2.4), ground + rim, z + aside(n, 5.1)];
    add(from, [
      (to[0] - from[0]) / FLIES,
      (to[1] - from[1]) / FLIES + (GRAVITY * FLIES) / 2,
      (to[2] - from[2]) / FLIES,
    ]);
  };
  const advance = () => {
    if (coming > 0 && (next -= STEP) <= 0) {
      throwIn(coming);
      coming -= 1;
      next = APART;
    }
    world.step();
    isStill = coming === 0 && bodies.every((body) => body.isSleeping());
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
      return bodies.filter(isIn).length + coming;
    },
    take() {
      const inside = bodies.filter(isIn);
      if (!inside.length) return;
      const top = inside.reduce((a, b) => (b.translation().y > a.translation().y ? b : a));
      bodies = bodies.filter((body) => body !== top);
      world.removeRigidBody(top);
      for (const body of bodies) body.wakeUp();
      isStill = false;
      place();
    },
    refill() {
      // Those that bounced out are picked up and thrown again.
      // A body that is gone can't be asked where it is, so they are told apart first.
      const outside = bodies.filter((body) => !isIn(body));
      bodies = bodies.filter(isIn);
      for (const body of outside) world.removeRigidBody(body);
      coming = holds - bodies.length;
      isStill = false;
    },
    step(seconds) {
      if (isStill) return false;
      for (owed += seconds; owed >= STEP; owed -= STEP) advance();
      place();
      return true;
    },
    dispose: () => world.free(),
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
