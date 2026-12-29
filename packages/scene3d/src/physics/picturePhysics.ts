import type { World } from "@dimforge/rapier3d-compat";
import { Vector3 } from "three";

import { HairBodies, type HairSpec } from "./hairBodies";
import { newWorld, type Rapier, STEP, stepsIn } from "./rapier";

/** Close to the ground, wind is slower than where it is measured. */
const LOW_DOWN = 0.7;
const MPH = 0.44704;
/** Hair that nobody saw fall falls in these steps, and comes to rest sooner than it would. */
const SETTLING = { steps: 6, seconds: 1 / 20, calm: 8, solved: 4 };
/** Milliseconds that all of it may take for a picture. A slow device has fewer people in it. */
const BUDGET = 3;
/** How far it may go over that before somebody has to leave. */
const PATIENCE = 1.3;
/** What a link takes for a picture on a phone, until it is known for this one. */
const USUAL = 0.04;
/** How much one picture counts, so that a single slow one sends nobody away. */
const COUNTS = 0.04;
/** How much of a slow spell is forgotten in a picture that measures nothing, to try it again. */
const FORGETS = 1 / 1600;
/** Seconds after which a camera, or somebody who was let in, isn't expected any more. */
const EXPECTED = 0.35;

/** A lock that nobody ever sees. */
const PRACTICE: HairSpec = {
  strands: [
    { root: new Vector3(0, 0.3, 0), ends: [new Vector3(0, 0.25, 0), new Vector3(0, 0.2, 0)] },
  ],
  thick: 0.006,
  sags: 1,
  lifts: 1,
  skull: [],
  spots: 1,
  size: 1,
};

const linksOf = ({ spec }: Mover): number =>
  spec.strands.reduce((sum, { ends }) => sum + ends.length, 0);

/** Somebody's hair, on its way from the last picture to this one. */
export interface Mover {
  readonly spec: HairSpec;
  /** Seconds since the last picture. */
  readonly passed: number;
  /** Acts as if its last picture was that many seconds ago, with the hair as it hung in it. */
  catchUp(passed: number): void;
  /** Puts it where it was then. */
  put(bodies: HairBodies): void;
  /** Tells it where head and shirt are at that share of the way. */
  aim(bodies: HairBodies, share: number): void;
  /** Draws it where it is now, and says whether it still moves. */
  show(bodies: HairBodies): boolean;
  /** Goes on without any of this, from where it is. */
  leave(): void;
  /** Starts anew without any of this, for the picture that is about to be drawn. */
  giveUp(): void;
}

interface Crowd {
  world: World;
  members: Map<Mover, HairBodies>;
  /** The moment that it was last at. */
  at: number;
}

/**
 * The physics of one picture: Rapier, as soon as somebody hands it in, one world with everybody
 * who is close enough, and the air. It only reads what the game shows and never changes a play. If
 * it ever fails, everybody goes on without it.
 */
export class PicturePhysics {
  private rapier: Rapier | null = null;
  private broken = false;
  private readonly blows = new Vector3();
  private readonly air = new Vector3();
  private readonly asked = new Set<Mover>();
  /** Who may join from the next picture on, and the moment they were let in. */
  private readonly expected = new Map<Mover, number>();
  /**
   * A camera that shows the same moment again may see somebody that the first one didn't. The world
   * of that moment has moved on by then, so they are in a second one.
   */
  private readonly crowds: (Crowd | undefined)[] = [];
  private moment = NaN;
  /** Milliseconds that a link takes for a picture. */
  private each = USUAL;
  private pass = 0;

  /** Whether nobody was let in for this picture yet. That takes a while, so it is one at a time. */
  private free = true;

  constructor(private readonly budget = BUDGET) {}

  get ready(): boolean {
    return this.rapier !== null && !this.broken;
  }

  /** Whether this device is quick enough for one more. */
  hasRoom(mover: Mover): boolean {
    const all = new Set([mover, ...this.asked, ...this.expected.keys()]);
    for (const crowd of this.crowds)
      for (const other of crowd?.members.keys() ?? []) all.add(other);
    return [...all].reduce((sum, one) => sum + linksOf(one), 0) * this.each <= this.budget;
  }

  /** Whether this one can join from the next picture on. Only one can in every picture. */
  letIn(mover: Mover): boolean {
    if (!this.free || !this.hasRoom(mover)) return false;
    this.free = false;
    this.expected.set(mover, this.moment);
    return true;
  }

  /**
   * `rapier` has to be started already. The first steps take a tenth of a second, in which the
   * browser gets it ready, so they are done here and not when somebody is first seen.
   */
  use(rapier: Rapier): void {
    this.rapier = rapier;
    try {
      const world = newWorld(rapier);
      const bodies = new HairBodies(rapier, world, PRACTICE);
      for (let step = 0; step < SETTLING.steps; step++) {
        bodies.blow(this.air, STEP);
        world.step();
      }
      world.free();
    } catch (error) {
      this.fail(error);
    }
  }

  /** The way the wind goes, as x and z, and how fast in miles an hour. */
  setWind(mph: number, [x, z]: readonly [number, number]): void {
    this.blows.set(x, 0, z).multiplyScalar(mph * MPH * LOW_DOWN);
  }

  /** The air at a moment of the game, in metres a second. A replay shows the same gusts again. */
  airAt(time: number, out: Vector3): Vector3 {
    const gust = 0.22 * Math.sin(time * 0.9) + 0.16 * Math.sin(time * 2.3 + 1.7);
    return out.copy(this.blows).multiplyScalar(1 + gust);
  }

  /** Moves this one along with everybody else in the next `move`. */
  ask(mover: Mover): void {
    this.asked.add(mover);
  }

  /**
   * Lets hair that was only just seen for the first time go to where it hangs, in air of that
   * speed. It does so in a world of its own, or everybody else's would move on too. Says whether
   * that worked.
   */
  settle(mover: Mover, air: Vector3): boolean {
    let world: World | null = null;
    try {
      world = newWorld(this.rapier!);
      const bodies = new HairBodies(this.rapier!, world, mover.spec);
      mover.put(bodies);
      world.numSolverIterations = SETTLING.solved;
      world.timestep = SETTLING.seconds;
      for (let step = 0; step < SETTLING.steps; step++) {
        bodies.blow(air, SETTLING.seconds, SETTLING.calm);
        world.step();
      }
      mover.show(bodies);
      world.free();
      return true;
    } catch (error) {
      this.fail(error, world);
      return false;
    }
  }

  /**
   * Moves on everybody who asked, once all of them have their pose for this moment of the game.
   * Says whether anything still moves.
   */
  move(time: number): boolean {
    this.free = true;
    this.pass = time === this.moment ? this.pass + 1 : 0;
    this.moment = time;
    this.forget(time);
    const { asked } = this;
    if (asked.size === 0 && this.pass === 0) this.each += (USUAL - this.each) * FORGETS;
    if (!this.ready || (asked.size === 0 && !this.crowds[this.pass])) return this.none();
    try {
      const links = [...asked].reduce((sum, mover) => sum + linksOf(mover), 0);
      const from = performance.now();
      const moving = this.moveOn(time);
      if (links > 0) this.weigh(performance.now() - from, links);
      asked.clear();
      return moving;
    } catch (error) {
      this.fail(error);
      return this.none();
    }
  }

  /** Sends the last one who asked away if all of it takes too long, picture after picture. */
  private weigh(took: number, links: number): void {
    const each = Math.min(took, this.budget * 4) / links;
    this.each += (each - this.each) * COUNTS;
    if (this.each * links <= this.budget * PATIENCE) return;
    const last = [...this.asked].pop()!;
    this.leave(last);
    last.leave();
  }

  /** Lets go of whoever was expected and never came, and of cameras that stopped. */
  private forget(time: number): void {
    const late = (at: number) => time < at || time - at > EXPECTED;
    for (const [mover, at] of this.expected)
      if (this.asked.has(mover) || late(at)) this.expected.delete(mover);
    this.crowds.forEach((crowd, i) => {
      if (i <= this.pass || !crowd || !late(crowd.at)) return;
      this.crowds[i] = undefined;
      crowd.world.free();
    });
  }

  private none(): boolean {
    const left = [...this.asked];
    this.asked.clear();
    for (const mover of left) mover.giveUp();
    return left.length > 0;
  }

  private moveOn(time: number): boolean {
    const { asked, crowds, pass } = this;
    const crowd = (crowds[pass] ??= {
      world: newWorld(this.rapier!),
      members: new Map(),
      at: time,
    });
    const { world, members } = crowd;
    for (const mover of [...members.keys()]) if (!asked.has(mover)) this.drop(mover, [crowd]);
    if (asked.size === 0) {
      crowds[pass] = undefined;
      world.free();
      return false;
    }
    crowd.at = time;
    // Whoever was in the last picture says how long ago it was, and nobody who was away longer.
    const here = members.size > 0 ? members : asked;
    const passed = Math.min(...[...here.keys()].map((mover) => mover.passed));
    for (const mover of asked) {
      if (members.has(mover)) continue;
      this.drop(mover, crowds);
      if (Math.abs(mover.passed - passed) > 1e-6) mover.catchUp(passed);
      const bodies = new HairBodies(this.rapier!, world, mover.spec);
      members.set(mover, bodies);
      mover.put(bodies);
    }
    const steps = stepsIn(passed);
    this.airAt(time, this.air);
    world.timestep = passed / steps;
    for (let step = 1; step <= steps; step++) {
      for (const [mover, bodies] of members) {
        mover.aim(bodies, step / steps);
        bodies.blow(this.air, passed / steps);
      }
      world.step();
    }
    let moving = false;
    for (const [mover, bodies] of members) moving = mover.show(bodies) || moving;
    return moving;
  }

  /** Takes somebody's hair out of the picture. They know themselves where it was. */
  leave(mover: Mover): void {
    this.asked.delete(mover);
    this.expected.delete(mover);
    if (!this.broken) this.drop(mover, this.crowds);
  }

  private drop(mover: Mover, from: readonly (Crowd | undefined)[]): void {
    for (const crowd of from) {
      crowd?.members.get(mover)?.remove();
      crowd?.members.delete(mover);
    }
  }

  /** Hair is never a reason to stop a game. */
  private fail(error: unknown, settling: World | null = null): void {
    this.broken = true;
    for (const world of [settling, ...this.crowds.map((crowd) => crowd?.world)]) {
      try {
        world?.free();
      } catch {
        // What broke can't be cleared away either.
      }
    }
    this.crowds.length = 0;
    this.expected.clear();
    console.warn("Hair goes on without physics.", error);
  }

  dispose(): void {
    if (!this.broken) for (const crowd of this.crowds) crowd?.world.free();
    this.crowds.length = 0;
    this.rapier = null;
  }
}
