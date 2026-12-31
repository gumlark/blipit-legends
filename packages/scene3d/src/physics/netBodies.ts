import type { ImpulseJoint, RigidBody, World } from "@dimforge/rapier3d-compat";

import { BALL_RADIUS, GRAVITY, type Vec3 } from "../field/geometry";
import type { Quat } from "../motion/types";
import { GRIP, spinLeft } from "../renderer/ballpark/bigNet";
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

/** Metres a second below which it can lose its hold, and seconds that this looks back. */
const SLOW = 3;
const SMOOTH = 0.01;
/** Newtons below which the net doesn't press on it any more. */
const HARDLY = 0.05;
/** Metres beside the ball up to which a knot can meet it, and that it swings over it in one step. */
const FAR_OFF = 0.3;
const JUST = 0.05;
/** Seconds in which the knot that holds a ball back gets right behind it. */
const FOLLOWS = 0.01;
const spread = (lines: readonly number[], i: number): number =>
  (lines[Math.min(lines.length - 1, i + 1)]! - lines[Math.max(0, i - 1)]!) / 2;

/** The net as knots with weight, tied to their neighbours by cord that can only pull, in any world. */
export class NetBodies {
  private readonly knots: RigidBody[] = [];
  private readonly areas: number[] = [];
  /** Holds the ball in the net. */
  private seat: ImpulseJoint | null = null;
  private ball: RigidBody | null = null;
  /** How hard the net has pressed on the ball lately, and pulled along itself. */
  private pressed = 0;
  private along = 0;
  /** Whether it only leans on the net, and on which knot. */
  private leans = false;
  private on: RigidBody | null = null;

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

  /** The knot that the ball flies into. */
  private get meets(): [number, number] {
    return [this.spec.us.indexOf(this.spec.along), this.spec.ys.indexOf(this.spec.hit)];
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
    const { ys, way } = spec;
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
    const hit = this.knot(...this.meets);
    this.seat = this.world.createImpulseJoint(
      JointData.spherical({ x: 0, y: 0, z: -BALL_RADIUS }, NOWHERE),
      hit,
      this.ball,
      true,
    );
  }

  /** How hard the net pressed on the ball in the last step, and pulled along itself, smoothed. */
  private feel(before: Vec3, seconds: number): void {
    const { ball, spec } = this;
    if (!ball || !this.seat) return;
    const { x, y, z } = ball.linvel();
    const [dx, dy, dz] = [x - before[0], y - before[1] + GRAVITY * seconds, z - before[2]];
    const mass = BALL_MASS / seconds;
    const pressed = -mass * (dx * spec.way[0] + dz * spec.way[2]);
    const along = mass * Math.hypot(dx * spec.way[2] - dz * spec.way[0], dy);
    const k = Math.min(1, seconds / SMOOTH);
    this.pressed += (pressed - this.pressed) * k;
    this.along += (along - this.along) * k;
  }

  /**
   * A ball that flies in sits deep in the squares and can't slide in them while the net stops it. As
   * soon as the cords would need more grip than they have to hold it up, it only leans on them: they
   * still push it back, but it slides and rolls down them. A net can't pull, so it is free at last.
   */
  private letGo(): void {
    const { ball, seat, world } = this;
    if (!ball || !seat) return;
    if (this.leans) {
      if (this.pressed > HARDLY) return;
      world.removeImpulseJoint(seat, true);
      this.seat = null;
      this.on = null;
      return;
    }
    const { x, y, z } = ball.linvel();
    if (Math.hypot(x, y, z) > SLOW || this.along < GRIP * this.pressed) return;
    world.removeImpulseJoint(seat, true);
    this.leanOn(this.knot(...this.meets));
  }

  /** From now on that knot pushes the ball back, and lets it move along the net. */
  private leanOn(knot: RigidBody): void {
    const { JointAxesMask, JointData } = this.rapier;
    const behind = { x: 0, y: 0, z: -BALL_RADIUS };
    const into = JointData.generic(behind, NOWHERE, { x: 0, y: 0, z: 1 }, JointAxesMask.LinX);
    this.seat = this.world.createImpulseJoint(into, knot, this.ball!, true);
    this.leans = true;
    this.on = knot;
  }

  /**
   * The net gives way right behind a ball that slides down it, whichever cords those are by then. So the
   * knot that holds it back goes with it along the net, and the rest hangs on that.
   */
  private follow(seconds: number): void {
    const { ball, leans, on, seat, spec } = this;
    if (!ball || !leans || !on || !seat || on.isFixed()) return;
    const [wx, , wz] = spec.way;
    const [at, is, v, goes] = [ball.translation(), on.translation(), ball.linvel(), on.linvel()];
    const k = Math.min(1, seconds / FOLLOWS);
    const beside = ((at.x - is.x) * wz - (at.z - is.z) * wx) * k;
    const along = v.x * wz - v.z * wx;
    const out = goes.x * wx + goes.z * wz;
    on.setTranslation({ x: is.x + beside * wz, y: is.y + (at.y - is.y) * k, z: is.z - beside * wx }, true); // prettier-ignore
    on.setLinvel({ x: out * wx + along * wz, y: v.y, z: out * wz - along * wx }, true);
  }

  /** The net swings back faster than a ball that it let go, and meets it again. */
  private meetAgain(): void {
    const { ball, leans, seat, spec } = this;
    if (!ball || !leans || seat) return;
    const at = ball.translation();
    // Its foot is laced to the wall, and what lies on the ground is out of its reach.
    if (at.y < spec.ys[0]! + BALL_RADIUS) return;
    const v = ball.linvel();
    const [wx, , wz] = spec.way;
    let [closest, least]: [RigidBody | null, number] = [null, FAR_OFF];
    for (const knot of this.knots) {
      if (knot.isFixed()) continue;
      const { x, y, z } = knot.translation();
      const beside = Math.hypot((x - at.x) * wz - (z - at.z) * wx, y - at.y);
      if (beside < least) [closest, least] = [knot, beside];
    }
    if (!closest) return;
    const [is, goes] = [closest.translation(), closest.linvel()];
    const out = (is.x - at.x) * wx + (is.z - at.z) * wz;
    const nears = (v.x - goes.x) * wx + (v.z - goes.z) * wz;
    if (out > BALL_RADIUS || out < BALL_RADIUS - JUST || nears <= 0) return;
    this.pressed = this.along = 2 * HARDLY;
    this.leanOn(closest);
  }

  /** The cords that it slides over rub on the skin of a ball, which slows its fall and turns it. */
  private rub(seconds: number): void {
    const { ball, leans, seat, spec } = this;
    if (!ball || !seat || !leans) return;
    const [v, spin] = [ball.linvel(), ball.angvel()];
    const [wx, wz] = [spec.way[0] * BALL_RADIUS, spec.way[2] * BALL_RADIUS];
    // Its skin where the net is, which hangs still but for its swing, without what goes into the net.
    const over = [v.x + spin.y * wz, v.y + spin.z * wx - spin.x * wz, v.z - spin.y * wx];
    const into = over[0]! * spec.way[0] + over[2]! * spec.way[2];
    const slips = [over[0]! - into * spec.way[0], over[1]!, over[2]! - into * spec.way[2]];
    const speed = Math.hypot(slips[0]!, slips[1]!, slips[2]!);
    if (speed < 1e-6) return;
    // A push on the skin of a solid ball moves it and turns it, 1 to 2.5.
    const impulse = Math.min(GRIP * Math.max(0, this.pressed) * seconds, (speed * BALL_MASS) / 3.5);
    const [x, y, z] = slips.map((s) => (-s * impulse) / speed) as [number, number, number];
    ball.applyImpulse({ x, y, z }, true);
    ball.applyTorqueImpulse({ x: -wz * y, y: wz * x - wx * z, z: wx * y }, true);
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
    if (!ball || !seat || this.leans) return;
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
    this.rub(seconds);
    const into = this.into();
    const { x, y, z } = this.ball?.linvel() ?? NOWHERE;
    this.world.step();
    this.grip(into);
    this.feel([x, y, z], seconds);
    this.letGo();
    this.meetAgain();
    this.follow(seconds);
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
