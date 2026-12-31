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

  it("gives the same answer each time", () => {
    const people = [man(-0.42, 7), man(0, 0, 90, 0.1), man(0.3, -2, 100, -0.1)];
    expect(jostle(R, people, 0.1)).toEqual(jostle(R, people, 0.1));
  });
});
