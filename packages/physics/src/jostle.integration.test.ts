import R from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";

import { jostle, type Upright } from "./index";

beforeAll(() => R.init());

const man = (x: number, speed: number, mass = 84, z = 0): Upright => ({
  at: [x, z],
  velocity: [speed, 0],
  mass,
  core: 0.155,
  soft: 0.045,
});
const momentum = (people: readonly Upright[], speeds: readonly number[]) =>
  people.reduce((sum, { mass }, i) => sum + mass * speeds[i]!, 0);

describe("people who run into each other", () => {
  it("removes only the approach at an exact end-of-tick plant", () => {
    const runner = man(-0.16, 8);
    const other = man(0.36, 0);
    const [moving] = jostle(R, [runner, other], 0.02);
    const [stopped, hit] = jostle(R, [{ ...runner, plant: 0.02 }, other], 0.02);
    expect(stopped!.by).toBe(1);
    expect(stopped!.at[0]).toBeCloseTo(moving!.at[0], 6);
    expect(stopped!.velocity[0]).toBeCloseTo(moving!.velocity[0] - 8, 5);
    expect(stopped!.push![0]).toBeCloseTo(-hit!.velocity[0], 4);
  });
  it("ends the approach at the plant without erasing another player's push", () => {
    const arriving = { ...man(-0.11, 8), plant: 0.11 / 8 };
    const [stopped, clear] = jostle(R, [arriving, man(0.42, 0)], 0.02);
    expect(stopped!.at[0]).toBeCloseTo(0, 5);
    expect(stopped!.velocity[0]).toBeCloseTo(0, 5);
    expect(clear!.by).toBeNull();
    const [pushed, other] = jostle(R, [arriving, man(0.36, 0)], 0.02);
    expect(pushed!.by).toBe(1);
    expect(pushed!.velocity[0]).toBeLessThan(0);
    expect(pushed!.push![0]).toBeCloseTo(-other!.velocity[0], 4);
    const later = jostle(R, [arriving, man(0.55, -8)], 0.02);
    expect(later[0]!.by).toBe(1);
    expect(later[0]!.push![0]).toBeLessThan(0);
  });
  it("push by their weight, and nothing is lost or won", () => {
    const people = [man(-0.42, 7, 110), man(0, 0, 75)];
    const after = jostle(R, people, 0.3);
    const speeds = after.map((p) => p.velocity[0]);
    expect(momentum(people, speeds)).toBeCloseTo(110 * 7, 0);
    expect(speeds[1]).toBeGreaterThan(speeds[0]!);
    // Bodies hardly bounce: less movement comes out than went in.
    const energy = 110 * speeds[0]! ** 2 + 75 * speeds[1]! ** 2;
    expect(energy).toBeLessThan(110 * 49);
  });

  it("a heavy runner keeps more of his speed than a light one", () => {
    const speed = (mass: number) =>
      jostle(R, [man(-0.42, 7, mass), man(0, 0)], 0.3)[0]!.velocity[0];
    expect(speed(110)).toBeGreaterThan(speed(75) + 0.5);
  });

  it("the soft part gives, and bones never go into each other", () => {
    const after = jostle(R, [man(-0.42, 7), man(0, 0)], 0.04);
    const gap = after[1]!.at[0] - after[0]!.at[0];
    expect(gap).toBeLessThan(0.4);
    expect(gap).toBeGreaterThan(0.3);
  });

  it("pass each other untouched when they are far enough apart", () => {
    const after = jostle(R, [man(-0.5, 7), man(0, 0, 84, 0.41)], 0.2);
    expect(after.map((p) => p.by)).toEqual([null, null]);
    expect(after[0]!.velocity).toEqual([7, 0]);
    expect(after[1]!.at).toEqual([0, expect.closeTo(0.41, 5)]);
  });

  it("credits each end of a three-player collision to the middle player", () => {
    const left = man(-0.37, 6);
    const middle = man(0, 0);
    const right = man(0.38, -1);
    const after = jostle(R, [right, left, middle], 0.02);
    expect(after.map((p) => p.by)).toEqual([2, 2, 1]);
    expect(after[0]!.velocity[0]).toBeGreaterThan(-1);
    expect(after[1]!.velocity[0]).toBeLessThan(6);
    expect(
      momentum(
        [right, left, middle],
        after.map((p) => p.velocity[0]),
      ),
    ).toBeCloseTo(84 * 5, 1);
  });

  it("detects a strike between hard cores even when there is no soft layer", () => {
    const pair = [man(-0.32, 6), man(0, 0)].map((p) => ({ ...p, soft: 0 }));
    const after = jostle(R, pair, 0.02);
    expect(after.map((p) => p.by)).toEqual([1, 0]);
    expect(after[1]!.velocity[0]).toBeGreaterThan(0);
  });

  it("lets a wall resist a blow without counting its reaction as a player hit", () => {
    const moving = man(-0.43, 7, 110);
    const pinned = man(0, 0, 75);
    pinned.wall = { at: [0, 0], normal: [1, 0] };
    const [a, b] = jostle(R, [moving, pinned], 0.02);
    expect([a!.by, b!.by]).toEqual([1, 0]);
    expect(b!.at[0]).toBeLessThan(0.001);
    expect(b!.at[0] - a!.at[0]).toBeGreaterThan(0.309);
    expect(Math.abs(b!.velocity[0])).toBeLessThan(0.1);
    // Compare only the impulses the two players exert on each other.
    expect(b!.push![0]).toBeGreaterThan(4);
    expect(b!.push![0] * pinned.mass).toBeCloseTo((7 - a!.velocity[0]) * moving.mass, 1);
  });

  it("slides along a diagonal wall without hitting a neighbour on a different panel", () => {
    const n = Math.SQRT1_2;
    const first = man(0, 6);
    first.wall = { at: [0, 0], normal: [n, n] };
    const next = man(0, 6, 95, 1);
    next.wall = { at: [1, 1], normal: [1, 0] };
    const after = jostle(R, [first, next], 0.02);
    expect(after.map((p) => p.by)).toEqual([null, null]);
    expect(after[0]!.push).toBeUndefined();
    expect(after[0]!.velocity[0]).toBeCloseTo(3, 1);
    expect(after[0]!.velocity[1]).toBeCloseTo(-3, 1);
    expect(after[1]!.velocity).toEqual([6, 0]);
  });

  it("gives the same answer each time", () => {
    const people = [man(-0.42, 7), man(0, 0, 90, 0.1), man(0.3, -2, 100, -0.1)];
    expect(jostle(R, people, 0.1)).toEqual(jostle(R, people, 0.1));
  });
});
