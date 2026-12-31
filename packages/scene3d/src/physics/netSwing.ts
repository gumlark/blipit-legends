import type { World } from "@dimforge/rapier3d-compat";

import type { Vec3 } from "../field/geometry";
import type { Quat } from "../motion/types";
import { slerp } from "../motion/vec";
import { NET_HEIGHT, NET_OUT, netPlaceOf } from "../renderer/ballpark/bigNet";
import { offsetPoint } from "../renderer/ballpark/layout";
import type { BigNetTouch } from "../timeline/types";
import { NetBodies } from "./netBodies";
import { newWorld, type Rapier } from "./rapier";

/** Metres to each side of the ball that move. */
export const NET_WIDE = 5;
/** Metres between knots at the ball, how much farther apart each next one is, and at most. */
const [NEAR, GROWS, FAR] = [0.18, 1.35, 1.1];
/** Seconds until it hangs still again, and in which the last of the swing fades. */
const LASTS = 5;
const FADES = 1;
/** Seconds in which a net that was only just put up comes to rest, before the ball gets there. */
const SETTLES = 0.4;
/** Steps a second: until when, how many, and how many of them are kept. */
const PACE = [
  { until: 0.15, hz: 480, keeps: 2 },
  { until: 0.6, hz: 240, keeps: 2 },
  { until: LASTS, hz: 120, keeps: 2 },
] as const;
/** Seconds that have to be worked out when the ball gets there. The rest is done while it swings. */
const AHEAD = 0.5;

/** Lines from one place out to both ends, close together where they start. */
const lines = (from: number, at: number, to: number): number[] => {
  const out = (end: number): number[] => {
    const found: number[] = [];
    const way = Math.sign(end - at);
    let [value, step] = [at, NEAR];
    while (Math.abs(end - value) > 1e-6) {
      value += way * step;
      // No sliver at the end.
      if ((end - value) * way < 0.3 * step) value = end;
      found.push(value);
      step = Math.min(FAR, step * GROWS);
    }
    return found;
  };
  return [...out(from).reverse(), at, ...out(to)];
};

/** Four neighbours of a place between lines, and what each counts for on a smooth curve through them. */
export const between = (
  all: readonly number[],
  value: number,
): [index: number, share: number][] => {
  const last = all.length - 1;
  let i = 0;
  while (i < last - 1 && all[i + 1]! < value) i++;
  const [a, b] = [all[i]!, all[i + 1]!];
  const long = b - a;
  const k = Math.min(1, Math.max(0, (value - a) / long));
  const before = Math.max(0, i - 1);
  const after = Math.min(last, i + 2);
  const [k2, k3] = [k * k, k * k * k];
  // How steep the curve is at both, by the lines beside them.
  const m0 = ((k3 - 2 * k2 + k) * long) / (b - all[before]!);
  const m1 = ((k3 - k2) * long) / (all[after]! - a);
  return [
    [before, -m0],
    [i, 2 * k3 - 3 * k2 + 1 - m1],
    [i + 1, 3 * k2 - 2 * k3 + m0],
    [after, m1],
  ];
};

interface Moment {
  t: number;
  /** How far every knot is from where it hangs, three numbers each. */
  knots: Float32Array;
}

/** The two of them around a moment, and how far it is between them. */
const around = <T extends { t: number }>(all: readonly T[], since: number): [T, T, number] => {
  let [low, high] = [0, all.length - 1];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (all[middle]!.t <= since) low = middle;
    else high = middle;
  }
  const [a, b] = [all[low]!, all[high]!];
  return [a, b, b.t > a.t ? Math.min(1, Math.max(0, (since - a.t) / (b.t - a.t))) : 0];
};

/**
 * The big net after a ball flew into it, worked out by Rapier once and written down, so that every
 * replay shows the same. The game doesn't know of it: its own net stands still and has decided
 * already.
 */
export class NetSwing {
  /** Where along the net the ball flew in. */
  readonly u: number;
  readonly us: readonly number[];
  readonly ys: readonly number[];
  readonly seconds = LASTS;
  private readonly moments: Moment[] = [];
  /** Kept apart from the net, since a play is kept longer than how its net swung. */
  private readonly balls: { t: number; ball: Vec3; turn: Quat; spin: Vec3 }[] = [];
  private world: World | null;
  private readonly net: NetBodies;
  private readonly rest: Float32Array;
  private settled = 0;
  private step = 0;
  private now = 0;

  constructor(
    rapier: Rapier,
    private readonly touch: BigNetTouch & { velocity: Vec3 },
  ) {
    const { at, way } = touch;
    const { u, foot } = netPlaceOf(at);
    this.u = u;
    this.us = lines(u - NET_WIDE, u, u + NET_WIDE);
    this.ys = lines(foot, at[1], NET_HEIGHT);
    this.world = newWorld(rapier);
    this.net = new NetBodies(rapier, this.world, {
      us: this.us,
      ys: this.ys,
      way,
      along: u,
      hit: at[1],
      at,
      place: (along, y) => {
        const [x, z] = offsetPoint(along, NET_OUT);
        return [x, y, z];
      },
    });
    this.rest = new Float32Array(3 * this.us.length * this.ys.length);
  }

  /** Whether the ball can fly into it by now. */
  get ready(): boolean {
    return this.done || this.now >= AHEAD;
  }

  get done(): boolean {
    return this.world === null;
  }

  /** Works on until it is done, or for about so many milliseconds, but at least up to `needs`. */
  work(most = Infinity, needs = 0): void {
    const until = performance.now() + most;
    while (this.world && (this.now < needs || performance.now() < until)) this.goOn();
  }

  private goOn(): void {
    const { net, rest } = this;
    if (this.settled < SETTLES) {
      net.step(1 / 120);
      this.settled += 1 / 120;
      if (this.settled < SETTLES) return;
      net.read(rest);
      net.throwIn(this.touch);
      this.moments.push({ t: 0, knots: new Float32Array(rest.length) });
      this.balls.push({ t: 0, ball: this.touch.at, ...net.ballTurn() });
      return;
    }
    const { hz, keeps } = PACE.find(({ until }) => this.now < until - 1e-6)!;
    net.step(1 / hz);
    this.now += 1 / hz;
    if (++this.step % keeps === 0) {
      const knots = new Float32Array(rest.length);
      net.read(knots);
      for (let i = 0; i < knots.length; i++) knots[i]! -= rest[i]!;
      this.moments.push({ t: this.now, knots });
      this.balls.push({ t: this.now, ball: net.ballAt(), ...net.ballTurn() });
    }
    if (this.now >= LASTS - 1e-6) this.dispose();
  }

  /** How far every knot is from where it hangs, `since` seconds after the touch. */
  knots(since: number, into: Float32Array): void {
    const [a, b, k] = around(this.moments, since);
    const fades = Math.min(1, Math.max(0, (LASTS - since) / FADES));
    for (let i = 0; i < into.length; i++)
      into[i] = (a.knots[i]! + (b.knots[i]! - a.knots[i]!) * k) * fades;
  }

  /** Where the ball is by then. */
  get falls(): (since: number) => Vec3 {
    const { balls } = this;
    return (since) => {
      const [a, b, k] = around(balls, since);
      return a.ball.map((v, n) => v + (b.ball[n]! - v) * k) as unknown as Vec3;
    };
  }

  /** Up to when that is worked out so far. */
  get known(): () => number {
    return () => (this.now >= LASTS - 1e-6 ? Infinity : (this.balls.at(-1)?.t ?? 0));
  }

  /** How it has turned since the touch, and how fast it still spins. */
  get turns(): NonNullable<BigNetTouch["turns"]> {
    const { balls } = this;
    return (since) => {
      const [a, b, k] = around(balls, since);
      return { turn: slerp(a.turn, b.turn, k), spin: k < 0.5 ? a.spin : b.spin };
    };
  }

  dispose(): void {
    this.world?.free();
    this.world = null;
  }
}
