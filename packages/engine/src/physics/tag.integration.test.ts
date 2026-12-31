import { meet } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { loadPhysics } from "@gumlark/blipit-physics";
import { beforeAll, describe, expect, it } from "vitest";

import type { FielderNow, FieldSpot, GroundSpot, RunnerNow } from "../contract";
import type { BatPhysics, Vector } from "./batPhysics";
import { gloveAt } from "./pocket";
import { type GloveSweep, reachForTag, touchRunner } from "./tag";

type Slide = NonNullable<RunnerNow["slide"]>;
let old: BatPhysics;
let real: BatPhysics;
beforeAll(async () => {
  [old] = await Promise.all([loadPhysics(), R.init()]);
  real = { ...old, meet: (a, b, seconds) => meet(R, a, b, seconds) };
});

const half = Math.SQRT1_2;
/** Fingers up, down, or towards the runner's side of the field. */
const HELD = {
  up: { x: 0, y: 0, z: 0, w: 1 },
  sideways: { x: half, y: 0, z: 0, w: half },
};
const still = { x: 0, y: 0, z: 0 };
const sweep = (
  from: Vector,
  delta: Vector,
  how: keyof typeof HELD,
  spot: FieldSpot,
): GloveSweep => ({
  from,
  delta,
  held: { parts: gloveAt(spot).shut, turn: HELD[how] },
});
/** Somebody with a lead who stands still. The left shoe is at z -0.42 and the right one at 0.42. */
const LEAD: GroundSpot = [-10, 0];
const touches = (glove: GloveSweep) => touchRunner(real, glove, LEAD, LEAD, undefined, 0, 1);

describe("a tag with the glove itself", () => {
  it("goes between planted shoes with the fingers down, and catches both held across", () => {
    const past = { x: 0.8, y: 0, z: 0 };
    const low = { x: -10.4, y: 0.18, z: 0.17 };
    expect(touches(sweep(low, past, "up", "2B"))).toBeNull();
    expect(touches(sweep(low, past, "sideways", "2B"))).not.toBeNull();
  });

  it("touches where glove and runner meet, in the park and within the tick", () => {
    const from = { x: -9, y: 0.95, z: 0 };
    const hit = touches(sweep(from, { x: -1, y: 0, z: 0 }, "up", "SS"))!;
    expect(hit.when).toBeGreaterThan(0.3);
    expect(hit.when).toBeLessThan(1);
    const [x, y, z] = hit.point;
    // The front of the runner, who faces the plate, at the height of the glove.
    expect(x).toBeGreaterThan(-10.1);
    expect(x).toBeLessThan(-9.4);
    expect(Math.abs(y - 0.95)).toBeLessThan(0.17);
    expect(Math.abs(z)).toBeLessThan(0.4);
  });

  it("reaches farther with a first baseman's long mitt than with an infielder's glove", () => {
    // From above, fingers first, onto the helmet.
    const down = { x: 1, y: 0, z: 0, w: 0 };
    const lands = (spot: FieldSpot) => {
      const from = { x: -9.61, y: 1.9, z: 0.05 };
      const held = { parts: gloveAt(spot).shut, turn: down };
      return touches({ from, delta: { x: 0, y: -0.6, z: 0 }, held })!.when;
    };
    expect(lands("2B") - lands("1B")).toBeCloseTo(0.02 / 0.6, 2);
  });

  const holderAt = (x: number, skid = false) =>
    ({
      ...{ id: "holder", spot: "2B", x, z: 0 },
      ...(skid && { skid: { kind: "dive", knees: 90, stand: 99 } }),
    }) as unknown as FielderNow;
  const runner = { id: "runner" } as RunnerNow;
  /** The glove of somebody who reaches for a runner that stands still, after some ticks. */
  const reaches = (holder: FielderNow, ticks: number) => {
    const stands: GroundSpot = [holder.x, holder.z];
    let glove = reachForTag(holder, 0, stands, runner, LEAD, undefined, 1, undefined);
    for (let tick = 2; tick <= ticks; tick++)
      glove = reachForTag(holder, 0, stands, runner, LEAD, undefined, tick, undefined);
    return glove;
  };
  const turned = ({ x, y, z, w }: Vector & { w: number }, v: Vector): Vector => {
    const [a, b, c] = [2 * (y * v.z - z * v.y), 2 * (z * v.x - x * v.z), 2 * (x * v.y - y * v.x)];
    return {
      x: v.x + w * a + y * c - z * b,
      y: v.y + w * b + z * a - x * c,
      z: v.z + w * c + x * b - y * a,
    };
  };

  it("tags a runner who stands still with a glove that rests on him", () => {
    const glove = reaches(holderAt(-9.4), 40);
    expect(glove.delta.x).toBeCloseTo(0, 3);
    expect(touches(glove)?.when).toBe(0);
  });

  it.each([false, true])("holds the fingers away from the shoulder (on the ground: %s)", (skid) => {
    // The runner is toward -x, so the arm goes that way, and the back of the hand is behind it.
    const { held } = reaches(holderAt(-9.1, skid), 40);
    const fingers = turned(held!.turn, { x: 0, y: 1, z: 0 });
    const palm = turned(held!.turn, { x: 0, y: 0, z: -1 });
    expect(fingers.x).toBeLessThan(-0.5);
    expect(palm.x * fingers.x + palm.y * fingers.y + palm.z * fingers.z).toBeCloseTo(0, 6);
    expect(palm.y).toBeLessThan(0);
  });

  it("doesn't ask about a glove that is far away", () => {
    let asked = 0;
    const counted: BatPhysics = { ...real, meet: () => (asked++, null) };
    const far = sweep({ x: -4, y: 1, z: 0 }, still, "up", "2B");
    expect(touchRunner(counted, far, LEAD, LEAD, undefined, 0, 1)).toBeNull();
    expect(asked).toBe(0);
  });
});

/** Evenly spread numbers from 0 to 1 that are the same in every run. */
const spread = (n: number, share: number) => (n * share) % 1;

it.each([undefined, "feet", "head", "hook"] as const)(
  "agrees with the ball-shaped glove of before on nearly every tag (%s)",
  (kind) => {
    let [both, apart, later] = [0, 0, 0];
    for (let n = 1; n <= 150; n++) {
      const u = [0.618, 0.755, 0.57, 0.819, 0.671].map((share) => spread(n, share));
      const slide: Slide | undefined = kind && {
        ...{ kind, way: 1, bag: 2, start: 1, phase: "enter", speed: 6, entry: 2.5, drag: 4 },
        ...{ offset: -0.4 + 0.5 * u[0]!, lateral: 0.1 * (u[1]! - 0.5), brace: 7 },
        aim: 0.17 * (n % 2 ? 1 : -1),
      };
      const runner = { id: "runner" } as RunnerNow;
      const at: GroundSpot = [u[0]! * 2, -39 + u[1]! * 2];
      const holder = {
        ...{ id: "holder", spot: "2B" },
        ...{ x: at[0] + 2 * u[2]! - 1, z: at[1] + 2 * u[3]! - 1 },
      } as FielderNow;
      const first: (number | undefined)[] = [undefined, undefined];
      for (let tick = 1; tick < 25; tick++) {
        const from: GroundSpot = [at[0] - 0.07 * tick, at[1] - 0.07 * tick];
        const to: GroundSpot = [from[0] - 0.07, from[1] - 0.07];
        const stands: GroundSpot = [holder.x, holder.z];
        const glove = reachForTag(holder, 0, stands, runner, to, slide, tick, undefined);
        [real, old].forEach((physics, i) => {
          const hit = touchRunner(physics, glove, from, to, slide, 0, 1);
          if (hit) first[i] ??= tick + hit.when;
        });
      }
      const [now, before] = first;
      if (now !== undefined && before !== undefined) {
        both++;
        later += Math.abs(now - before);
      } else if (now !== before) apart++;
    }
    expect(both).toBeGreaterThan(50);
    expect(apart / both).toBeLessThan(0.06);
    expect(later / both).toBeLessThan(0.5);
  },
);
