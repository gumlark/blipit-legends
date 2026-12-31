import R from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";

import { BALL_RADIUS, type Vec3 } from "../field/geometry";
import { bigNetBetween, NET_HEIGHT, netPlaceOf } from "../renderer/ballpark/bigNet";
import type { BigNetTouch } from "../timeline/types";
import { between, NetSwing } from "./netSwing";
import type { Rapier } from "./rapier";

const rapier = R as unknown as Rapier;
beforeAll(() => R.init());

/** Straight back into the net at that height, metres a second along, up and into it. */
const into = (up: number, velocity: Vec3): BigNetTouch & { velocity: Vec3 } => {
  const { at, way } = bigNetBetween([0, up, 0], [0.5, up, 30])!;
  return { t: 3, at, way, speed: velocity[2], velocity };
};
const swingOf = (touch: BigNetTouch & { velocity: Vec3 }): NetSwing => {
  const swing = new NetSwing(rapier, touch);
  swing.work();
  return swing;
};
const deepest = (swing: NetSwing, since: number): number => {
  const knots = new Float32Array(3 * swing.us.length * swing.ys.length);
  swing.knots(since, knots);
  return Math.max(...knots.filter((_, i) => i % 3 === 2));
};

describe("a net that swings by its own weight", () => {
  it("keeps the top cable pinned when the ball hits it directly", () => {
    const swing = swingOf(into(NET_HEIGHT, [2, 4, 40]));
    const knots = new Float32Array(3 * swing.us.length * swing.ys.length);
    for (const t of [0.01, 0.05, 0.1, 0.25]) {
      swing.knots(t, knots);
      const cable = knots.slice(-3 * swing.us.length);
      expect(Math.max(...cable.map(Math.abs))).toBe(0);
    }
    expect(swing.falls(1)[1]).toBeLessThan(NET_HEIGHT - 3);
  });
  it.each([
    ["low", 1.6, [1, 1, 32]],
    ["hard", 3, [2, 5, 38]],
    ["rising", 5, [1, 9, 30]],
    ["soft", 4, [1, 2, 13]],
    ["just under the cable", 8.5, [0, 3, 30]],
    ["from the side", 4, [20, 3, 22]],
  ] as [string, number, Vec3][])("catches a ball and lets it drop: %s", (_, up, velocity) => {
    const touch = into(up, velocity);
    const { falls } = swingOf(touch);
    let was = falls(0);
    let most = 0;
    for (let since = 0; since < 5; since += 1 / 120) {
      const is = falls(since);
      // Never through the net into the seats, nor under the ground, nor with a jump.
      most = Math.max(most, is[2] - touch.at[2]);
      expect(is[1]).toBeGreaterThan(BALL_RADIUS - 0.02);
      expect(Math.hypot(...is.map((v, n) => v - was[n]!))).toBeLessThan(0.45);
      was = is;
    }
    expect(most).toBeLessThan(1.6);
    expect(was[1]).toBeLessThan(up < 2 ? 1.6 : 0.2);
    expect(was[2]).toBeLessThan(touch.at[2] + 0.2);
  });

  it("catches fouls from anywhere, soft and hard, and lets go of every one", () => {
    let last = 11;
    const any = (from: number, to: number) =>
      from + ((to - from) * (last = (last * 16807) % 2147483647)) / 2147483647;
    for (let caught = 0; caught < 14; ) {
      const [turn, speed, up] = [any(-1.3, 1.3), any(10, 45), any(-0.02, 1)];
      const flat = speed * Math.cos(up);
      const seconds = 13 / speed;
      const way = [flat * Math.sin(turn), 0, flat * Math.cos(turn)] as const;
      const climb = speed * Math.sin(up) - 9.8 * seconds;
      const high = 1 + (speed * Math.sin(up) + climb) * 0.5 * seconds;
      const before: Vec3 = [way[0] * seconds * 0.9, high, way[2] * seconds * 0.9];
      const after = before.map((v, n) => v + 1.5 * (n === 1 ? climb : way[n]!));
      const hit = bigNetBetween(before, after as unknown as Vec3);
      if (!hit) continue;
      const out = ([x, , z]: Vec3) => (x - hit.at[0]) * hit.way[0] + (z - hit.at[2]) * hit.way[2];
      const touch = { ...hit, t: 0, speed: way[0] * hit.way[0] + way[2] * hit.way[2] };
      if (touch.speed < 5) continue;
      const { falls } = swingOf({ ...touch, velocity: [way[0], climb, way[2]] });
      for (let since = 0; since < 5; since += 0.05) expect(out(falls(since))).toBeLessThan(1.7);
      const lies = falls(5);
      expect(out(lies)).toBeLessThan(0.3);
      expect(lies[1]).toBeLessThan(netPlaceOf(hit.at).foot + 0.15);
      // It has rolled to a stop by then.
      expect(Math.hypot(...falls(4.5).map((v, n) => v - lies[n]!))).toBeLessThan(0.02);
      caught++;
    }
  }, 60000);

  it("rubs the spin off the ball quickly, and turns it only as it rolls down the cords", () => {
    // Backspin of 2,400 turns a minute.
    const came = 251;
    const { turns, falls } = swingOf({ ...into(5, [1, 5, 32]), spin: [-came, 0, 0] });
    const left = (since: number) => -turns(since).spin[0] / came;
    expect(left(0.001)).toBeGreaterThan(0.9);
    expect(left(0.06)).toBeLessThan(0.05);
    let was = 1;
    for (let since = 0; since < 0.08; since += 0.002) {
      expect(left(since)).toBeGreaterThan(-0.001);
      expect(left(since)).toBeLessThan(was + 0.001);
      was = left(since);
    }
    for (let since = 0.08; since < 0.5; since += 0.002)
      expect(Math.abs(left(since))).toBeLessThan(0.15);
    // On the ground it rolls the way that it goes, and lies still with the ball.
    const rolls = Array.from({ length: 300 }, (_, i) => 1 + i / 100).filter((t) => falls(t)[1] < BALL_RADIUS + 0.005); // prettier-ignore
    const fast = rolls.find((t) => falls(t + 0.05)[2] - falls(t)[2] < -0.02);
    if (fast) expect(turns(fast + 0.03).spin[0]).toBeLessThan(0);
    expect(Math.hypot(...turns(5).spin)).toBeLessThan(0.5);
  });

  it("lets the ball fall freely as soon as the cords can't hold it", () => {
    for (const touch of [into(4, [0, 4, 35]), into(6.9, [-1, 2, 22]), into(4, [20, 3, 22])]) {
      const { falls } = swingOf(touch);
      const fast = (since: number) => (falls(since + 0.02)[1] - falls(since - 0.02)[1]) / 0.04;
      // It hangs in the net for a few tenths of a second at most.
      expect(fast(0.3)).toBeLessThan(-1);
      for (let since = 0.45; falls(since)[1] > touch.at[1] - 2; since += 0.05)
        expect((fast(since + 0.05) - fast(since)) / 0.05).toBeCloseTo(-9.8, -0.3);
    }
  });

  it("gives way at the ball first, passes that on, and swings out", () => {
    const swing = swingOf(into(4, [1, 3, 30]));
    expect(deepest(swing, 0.08)).toBeGreaterThan(0.5);
    const knots = (since: number) => {
      const all = new Float32Array(3 * swing.us.length * swing.ys.length);
      swing.knots(since, all);
      return all;
    };
    const row = swing.ys.indexOf(4);
    const beside = swing.us.findIndex((u) => u > swing.u + 2.4);
    const pushed = (since: number) => knots(since)[3 * (row * swing.us.length + beside) + 2]!;
    expect(Math.abs(pushed(0.02))).toBeLessThan(0.03);
    expect(pushed(0.2)).toBeGreaterThan(0.1);
    expect(deepest(swing, 1.5)).toBeLessThan(0.45);
    expect(deepest(swing, 5)).toBe(0);
  });

  it("comes out the same every time, however it was worked out", () => {
    const touch = into(4, [1, 3, 30]);
    const [one, two] = [swingOf(touch), new NetSwing(rapier, touch)];
    expect(two.ready).toBe(false);
    for (let i = 0; i < 1e5 && !two.done; i++) two.work(0.5);
    for (const since of [0.03, 0.2, 0.9, 2.5]) {
      expect(two.falls(since)).toEqual(one.falls(since));
      expect(deepest(two, since)).toBe(deepest(one, since));
    }
  });
});

it("runs a smooth curve through what the lines say", () => {
  const lines = [0, 0.4, 1, 2.5, 3];
  const at = (values: number[], x: number) =>
    between(lines, x).reduce((sum, [i, share]) => sum + values[i]! * share, 0);
  const slope = lines.map((x) => 3 * x + 1);
  const bump = [0, 0, 1, 0, 0];
  for (let x = 0; x <= 3; x += 0.1) expect(at(slope, x)).toBeCloseTo(3 * x + 1, 6);
  lines.forEach((x, i) => expect(at(bump, x)).toBeCloseTo(bump[i]!, 6));
});
