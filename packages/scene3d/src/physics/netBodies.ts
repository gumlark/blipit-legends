import type { ImpulseJoint, RigidBody, World } from "@dimforge/rapier3d-compat";

import { BALL_RADIUS, type Vec3 } from "../field/geometry";
import type { Quat } from "../motion/types";
import { spinLeft } from "../renderer/ballpark/bigNet";
import type { Rapier } from "./rapier";

/** A piece of a hanging net as it is before anything hits it. */
export interface NetSpec {
  /** Metres along the net and up at which its knots are. One of each is where the ball hits. */
  us: readonly number[];
  ys: readonly number[];
  /** Where the ball hits, along the net and up. */
  along: number;
  hit: number;
  at: Vec3;
  /** Where a knot hangs. */
  place: (u: number, y: number) => Vec3;
  /** Out of the net, away from whoever hits it. */
  way: Vec3;
}

export interface Thrown {
  at: Vec3;
  velocity: Vec3;
  /** Radians a second about each axis. */
  spin?: Vec3 | undefined;
}

/**
 * Kilograms: a square metre of the knotless netting that ballparks hang (0.009 lb a square foot), and
 * a metre of the rope along its foot.
 * https://www.sportsfield.com/download/971/bssnucg/28038/bssnucg-ultra-cross-knotless-dyneema-netting-1-75-square-mesh-green.pdf
 */
const CORD = 0.044;
const FOOT_ROPE = 0.05;
/**
 * How much longer than the net is wide its cord is, and the metres of play it has at its foot. Both
 * are estimates, set so that a hard foul goes in about as far as on television.
 */
const SLACK = { across: 1.025, down: 1.002, foot: 0.25 };
/** Share of the net that is cord, and what air does to a round thread. */
const SOLID = 0.05;
const THREAD = 1.1;
const AIR = 1.2;
const BALL_MASS = 0.145;
/** Times that a step is solved. */
const SOLVED = 8;
/** Share of its speed that the cord loses in a second, rubbing where it crosses. A guess. */
const RUBS = 1.5;
/** Metres above its foot at which a ball meets the net as loose as it hangs. */
const LOW = 2;
const FLIES = 2;
const GROUND = 4;
const meeting = (is: number, meets: number): number => ((is << 16) | meets) >>> 0;
const NOWHERE = { x: 0, y: 0, z: 0 };

/** Metres a second that a ball loses in every second that it rolls, as in the game's own path of it. */
const ROLL = 4.2;
/** Metres above the ground up to which it rolls, and metres a second down or up at most. */
const ROLLS = { over: 0.01, hops: 0.3 };

/** Metres a second at most that a ball leaves with. One that hits near the cable would glance off. */
const LEAVES = 4;
const spread = (lines: readonly number[], i: number): number =>
  (lines[Math.min(lines.length - 1, i + 1)]! - lines[Math.max(0, i - 1)]!) / 2;

/** The net as knots with weight, tied to their neighbours by cord that can only pull, in any world. */
export class NetBodies {
  private readonly knots: RigidBody[] = [];
  private readonly areas: number[] = [];
  /** Holds the ball in the net. */
  private seat: ImpulseJoint | null = null;
  private ball: RigidBody | null = null;
  /** Metres a second by which the ball last went on into the net. */
  private deeper = Infinity;

  constructor(
    private readonly rapier: Rapier,
    private readonly world: World,
    private readonly spec: NetSpec,
  ) {
    const { RigidBodyDesc } = rapier;
    const { us, ys, place, way } = spec;
    const ahead = { x: 0, y: Math.sin(Math.atan2(way[0], way[2]) / 2), z: 0, w: Math.cos(Math.atan2(way[0], way[2]) / 2) }; // prettier-ignore
    ys.forEach((y, row) =>
      us.forEach((u, i) => {
        // The steel cable along its top is so tight that a ball moves it by a few centimetres.
        const isSide = i === 0 || i === us.length - 1 || row === ys.length - 1;
        const [x, up, z] = place(u, y);
        const area = spread(us, i) * spread(ys, row);
        const body = world.createRigidBody(
          (isSide ? RigidBodyDesc.fixed() : RigidBodyDesc.dynamic())
            .setTranslation(x, up, z)
            .setRotation(ahead)
            .lockRotations()
            .setLinearDamping(RUBS)
            .setCanSleep(false),
        );
        const edge = row === 0 ? FOOT_ROPE : 0;
        if (!isSide) body.setAdditionalMass(CORD * area + edge * spread(us, i), true);
        this.knots.push(body);
        this.areas.push(isSide ? 0 : area);
      }),
    );
    // A ball that comes in low would lift a loose foot and get out under it.
    const loose = Math.min(1, (spec.hit - ys[0]!) / LOW);
    ys.forEach((_, row) =>
      us.forEach((_, i) => {
        if (i > 0) this.tie(this.knot(i - 1, row), this.knot(i, row), SLACK.across);
        if (row > 0) this.tie(this.knot(i, row - 1), this.knot(i, row), SLACK.down);
        if (row > 0 || i === 0 || i === us.length - 1) return;
        // Along its foot it is laced to the wall.
        const { x, y, z } = this.knot(i, 0).translation();
        const ring = world.createRigidBody(RigidBodyDesc.fixed().setTranslation(x, y, z));
        this.pull(ring, this.knot(i, 0), SLACK.foot * loose);
      }),
    );
  }

  private knot(i: number, row: number): RigidBody {
    return this.knots[row * this.spec.us.length + i]!;
  }

  private tie(a: RigidBody, b: RigidBody, slack: number): void {
    if (a.isFixed() && b.isFixed()) return;
    const [p, q] = [a.translation(), b.translation()];
    this.pull(a, b, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) * slack);
  }

  private pull(a: RigidBody, b: RigidBody, long: number): void {
    const { JointData } = this.rapier;
    this.world.createImpulseJoint(JointData.rope(long, NOWHERE, NOWHERE), a, b, true);
  }

  /**
   * What a ball falls on: flat ground, and the wall under the net, `foot` high, with the first row
   * behind it.
   */
  private putGround(foot: number, at: Vec3): void {
    const { ColliderDesc } = this.rapier;
    const { way } = this.spec;
    const meets = meeting(GROUND, FLIES);
    const { world } = this;
    world.createCollider(ColliderDesc.cuboid(30, 1, 30).setTranslation(at[0], -1, at[2]).setFriction(0.6).setRestitution(0.2).setCollisionGroups(meets)); // prettier-ignore
    const turn = Math.atan2(way[0], way[2]) / 2;
    world.createCollider(
      ColliderDesc.cuboid(6, foot / 2, 1)
        .setTranslation(at[0] + way[0] * 0.83, foot / 2, at[2] + way[2] * 0.83)
        .setRotation({ x: 0, y: Math.sin(turn), z: 0, w: Math.cos(turn) })
        .setFriction(0.4)
        .setRestitution(0.2)
        .setCollisionGroups(meets),
    );
  }

  /** Lets a ball fly into it. */
  throwIn({ at, velocity, spin = [0, 0, 0] }: Thrown): void {
    const { ColliderDesc, JointData, RigidBodyDesc } = this.rapier;
    const { spec } = this;
    const { us, ys, way } = spec;
    this.putGround(ys[0]!, at);
    const back = BALL_RADIUS;
    this.ball = this.world.createRigidBody(
      RigidBodyDesc.dynamic()
        .setTranslation(at[0] - way[0] * back, at[1], at[2] - way[2] * back)
        .setLinvel(...velocity)
        .setAngvel({ x: spin[0], y: spin[1], z: spin[2] })
        .setAdditionalSolverIterations(SOLVED)
        .setCanSleep(false),
    );
    this.world.createCollider(
      ColliderDesc.ball(BALL_RADIUS)
        .setMass(BALL_MASS)
        .setRestitution(0.1)
        .setFriction(1)
        .setCollisionGroups(meeting(FLIES, GROUND)),
      this.ball,
    );
    const hit = this.knot(us.indexOf(spec.along), ys.indexOf(spec.hit));
    this.seat = this.world.createImpulseJoint(
      JointData.spherical({ x: 0, y: 0, z: -BALL_RADIUS }, NOWHERE),
      hit,
      this.ball,
      true,
    );
  }

  /**
   * A ball sits deep in the squares, which are a little over half as wide, and can't slide in them
   * while the net presses on it. The net stops it, throws it back a little, and has no hold on it
   * from the moment that it would have to pull.
   */
  private letGo(): void {
    const { ball, seat, spec } = this;
    if (!ball || !seat) return;
    const { x, y, z } = ball.linvel();
    const deeper = x * spec.way[0] + z * spec.way[2];
    const isPressed = deeper > 0 || deeper < this.deeper;
    this.deeper = deeper;
    if (isPressed) return;
    const k = Math.min(1, LEAVES / Math.hypot(x, y, z));
    ball.setLinvel({ x: x * k, y: y * k, z: z * k }, true);
    this.world.removeImpulseJoint(seat, true);
    this.seat = null;
  }

  /** What still air does to it before the next step. */
  slow(): void {
    this.knots.forEach((knot, k) => {
      const area = this.areas[k]!;
      if (!area) return;
      const { x, y, z } = knot.linvel();
      const push = -0.5 * AIR * THREAD * SOLID * 2 * area * Math.hypot(x, y, z);
      knot.resetForces(false);
      knot.addForce({ x: push * x, y: push * y, z: push * z }, false);
    });
  }

  /** The cords around the ball rub off its spin, as hard as the net presses on it. */
  private grip(speed: number): void {
    const { ball, seat } = this;
    if (!ball || !seat) return;
    const { x, y, z } = ball.angvel();
    const k = spinLeft(Math.hypot(x, y, z), speed - this.into());
    ball.setAngvel({ x: x * k, y: y * k, z: z * k }, true);
  }

  /** Metres a second at which the ball goes on into the net. */
  private into(): number {
    const { x, z } = this.ball?.linvel() ?? NOWHERE;
    return x * this.spec.way[0] + z * this.spec.way[2];
  }

  /** Grass holds a ball that rolls. The flat ground of this world would let it roll forever. */
  private roll(seconds: number): void {
    const { ball } = this;
    if (!ball || this.seat) return;
    const { x, y, z } = ball.linvel();
    if (ball.translation().y > BALL_RADIUS + ROLLS.over || Math.abs(y) > ROLLS.hops) return;
    const speed = Math.hypot(x, z);
    const k = speed > 0 ? Math.max(0, 1 - (ROLL * seconds) / speed) : 0;
    const turns = ball.angvel();
    ball.setLinvel({ x: x * k, y, z: z * k }, true);
    ball.setAngvel({ x: turns.x * k, y: turns.y * k, z: turns.z * k }, true);
  }

  step(seconds: number): void {
    this.world.numSolverIterations = SOLVED;
    this.world.timestep = seconds;
    this.slow();
    const into = this.into();
    this.world.step();
    this.grip(into);
    this.letGo();
    this.roll(seconds);
  }

  /** Writes down where every knot is, three numbers each, row by row from the foot up. */
  read(into: Float32Array, from = 0): void {
    this.knots.forEach((knot, k) => {
      const { x, y, z } = knot.translation();
      into[from + 3 * k] = x;
      into[from + 3 * k + 1] = y;
      into[from + 3 * k + 2] = z;
    });
  }

  ballAt(): Vec3 {
    const { x, y, z } = this.ball!.translation();
    return [x, y, z];
  }

  /** How far it has turned since it was thrown in, and radians a second about each axis. */
  ballTurn(): { turn: Quat; spin: Vec3 } {
    const { x, y, z, w } = this.ball!.rotation();
    const spin = this.ball!.angvel();
    return { turn: [x, y, z, w], spin: [spin.x, spin.y, spin.z] };
  }
}
