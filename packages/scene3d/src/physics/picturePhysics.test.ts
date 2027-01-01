import { Vector3 } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HairSpec } from "./hairBodies";
import { bringPhysics } from "./loadRapier";
import { type Mover, PicturePhysics } from "./picturePhysics";
import type { Rapier } from "./rapier";

/** Stands in for the hair's bodies: what it is asked is all that these tests look at. */
const hair = vi.hoisted(() => ({ made: 0, removed: 0, breaks: false }));
vi.mock("./hairBodies", () => ({
  HairBodies: class {
    constructor() {
      if (hair.breaks) throw new Error("unreachable");
      hair.made++;
    }
    blow() {}
    remove() {
      hair.removed++;
    }
  },
}));

let worlds = 0;
let stepBreaks = false;
class World {
  numSolverIterations = 0;
  lengthUnit = 1;
  timestep = 0;
  constructor() {
    worlds++;
  }
  step() {
    if (stepBreaks) throw new Error("unreachable");
  }
  free() {
    worlds--;
  }
}
const RAPIER = { World } as unknown as Rapier;

const FRAME = 1 / 60;
/** Twenty links, as long hair has. */
const spec = {
  strands: Array.from({ length: 10 }, () => ({ root: new Vector3(), ends: [new Vector3(), new Vector3()] })), // prettier-ignore
} as unknown as HairSpec;
const person = () =>
  ({
    spec,
    passed: FRAME,
    catchUp: vi.fn(),
    put: vi.fn(),
    aim: vi.fn(),
    show: vi.fn(() => true),
    leave: vi.fn(),
    giveUp: vi.fn(),
  }) satisfies Mover;

const ready = (budget = Infinity) => {
  const physics = new PicturePhysics(budget);
  physics.use(RAPIER);
  return physics;
};
const show = (physics: PicturePhysics, time: number, ...movers: Mover[]) => {
  for (const mover of movers) physics.ask(mover);
  return physics.move(time);
};

beforeEach(() => {
  [worlds, stepBreaks] = [0, false];
  Object.assign(hair, { made: 0, removed: 0, breaks: false });
  vi.restoreAllMocks();
});

describe("the physics of the picture", () => {
  it("frees its worlds once nobody is seen any more", () => {
    const physics = ready();
    const one = person();
    for (let i = 0; i < 10; i++) show(physics, i / 60, one);
    expect(worlds).toBe(1);
    show(physics, 0.2);
    expect(worlds).toBe(0);
    show(physics, 1, one);
    physics.dispose();
    expect(worlds).toBe(0);
    expect(physics.ready).toBe(false);
  });

  it("moves everybody in one world, and settles hair seen for the first time in another", () => {
    const physics = ready();
    const [one, two] = [person(), person()];
    expect(physics.settle(one, new Vector3())).toBe(true);
    expect(worlds).toBe(0);
    for (let i = 0; i < 5; i++) show(physics, i / 60, one, two);
    expect(worlds).toBe(1);
    expect(two.put).toHaveBeenCalledOnce();
  });

  it("says whether anything still moves, and takes a picture's time in short steps", () => {
    const physics = ready();
    const still = { ...person(), passed: 0.05, show: vi.fn(() => false) };
    expect(show(physics, 1, still)).toBe(false);
    expect(still.aim.mock.calls.map(([, share]) => share)).toEqual([1 / 3, 2 / 3, 1]);
  });

  it("clears up after a second camera that stopped", () => {
    const physics = ready();
    const [both, late] = [person(), person()];
    for (let i = 0; i < 60; i++) {
      show(physics, i / 60, both);
      if (i >= 20) continue;
      show(physics, i / 60, both, late);
      expect(worlds).toBe(2);
    }
    expect(worlds).toBe(1);
  });

  it.each(["a step", "a new body"])("goes on without, if %s breaks", (what) => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const physics = ready();
    const one = person();
    show(physics, 0, one);
    if (what === "a step") stepBreaks = true;
    else hair.breaks = true;
    const other = person();
    show(physics, FRAME, one, other);
    expect(physics.ready).toBe(false);
    expect(worlds).toBe(0);
    expect(show(physics, 2 * FRAME, one)).toBe(true);
    expect(one.giveUp).toHaveBeenCalled();
    expect(warned).toHaveBeenCalledOnce();
    physics.dispose();
  });

  it("lets one in a picture, and none beyond its budget", () => {
    // Twenty links each, at 0.04 ms: room for three.
    let [clock, took] = [0, 0];
    vi.spyOn(performance, "now").mockImplementation(() => (clock += took));
    const physics = ready(3);
    const inside: Mover[] = [];
    const waiting = Array.from({ length: 12 }, person);
    for (let i = 0; i < 20; i++) {
      const joined = waiting.filter((mover) => !inside.includes(mover) && physics.letIn(mover));
      expect(joined.length).toBeLessThanOrEqual(1);
      inside.push(...joined);
      took = inside.length * 0.8;
      show(physics, i / 60, ...inside);
    }
    expect(inside).toHaveLength(3);
    expect(physics.hasRoom(person())).toBe(false);
  });

  it("sends the last one away on a slow device, and lets them try again much later", () => {
    let [clock, took] = [0, 0.1];
    vi.spyOn(performance, "now").mockImplementation(() => (clock += took));
    const physics = ready(3);
    const [one, two] = [person(), person()];
    for (let i = 0; i < 120; i++) show(physics, i / 60, one, two);
    expect(two.leave).not.toHaveBeenCalled();
    took = 12;
    for (let i = 120; i < 240; i++) show(physics, i / 60, one, two);
    expect(two.leave).toHaveBeenCalled();
    for (let i = 240; i < 300; i++) show(physics, i / 60);
    expect(physics.hasRoom(two)).toBe(false);
    for (let i = 300; i < 2400; i++) show(physics, i / 60);
    expect(physics.hasRoom(two)).toBe(true);
  });

  it("blows with the wind, in gusts that a replay shows again", () => {
    const physics = ready();
    const at = (time: number) => physics.airAt(time, new Vector3()).x;
    physics.setWind(18, [1, 0]);
    expect(at(1)).toBeGreaterThan(3);
    expect(at(1)).not.toBeCloseTo(at(3));
    expect(at(1)).toBe(at(1));
    physics.setWind(0, [1, 0]);
    expect(at(1)).toBe(0);
  });

  it("does without if Rapier can't be had", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const usePhysics = () => {
      throw new Error("no WebAssembly");
    };
    await bringPhysics({ usePhysics } as never);
    expect(warned).toHaveBeenCalledOnce();
  });
});
