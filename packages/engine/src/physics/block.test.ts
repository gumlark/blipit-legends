import { describe, expect, it } from "vitest";

import type { PitchFlight } from "../contract";
import { diceFor } from "../random";
import { testSetup } from "../testing/teams";
import type { BatPhysics } from "./batPhysics";
import { type Block, blockPitch, blocksFrom, hopOf, picksHop, upAgain } from "./block";

const flight = (more: Partial<PitchFlight> = {}) =>
  ({
    position: [0.1, 0.35, -0.5],
    velocity: [0, -9, 36],
    spin: [100, 0, 0],
    ...more,
  }) as PitchFlight;
const ratings = { ...Object.values(testSetup(1).teams[0].players)[0]!.ratings, fielding: 0 };

describe("a pitch that bounces before the mitt", () => {
  it("is one that comes down in front of it", () => {
    const hop = hopOf(flight())!;
    expect(hop.length).toBeGreaterThan(0.2);
    expect(hop.x).toBeCloseTo(0.1);
    // Knee high, and one without its way through the air.
    expect(hopOf(flight({ position: [0, 0.6, -0.5], velocity: [0, -5, 40] }))).toBeNull();
    expect(hopOf(flight({ position: undefined }))).toBeNull();
  });

  it("is picked more often on a short or a long hop, right in front of him, by a good glove", () => {
    const usual = picksHop({ length: 0.8, x: 0 }, ratings);
    expect(picksHop({ length: 0.2, x: 0 }, ratings)).toBeGreaterThan(usual);
    expect(picksHop({ length: 1.6, x: 0 }, ratings)).toBeGreaterThan(usual);
    expect(picksHop({ length: 0.8, x: 0.7 }, ratings)).toBeLessThan(usual);
    expect(picksHop({ length: 0.8, x: 0 }, { ...ratings, fielding: 10 })).toBeGreaterThan(usual);
  });
});

describe("a block", () => {
  type Fly = NonNullable<BatPhysics["flyBall"]>;
  /** A ball that is stopped by the mitt after 0.06 s and drops. */
  const drops: Fly = (_, see) => {
    const still = { velocity: { x: 0, y: 0, z: 0 }, spin: { x: 0, y: 0, z: 0 } };
    const mitt = { id: "catcher:mitt", kind: "gear" } as const;
    see({
      ...still,
      seconds: 0.06,
      position: { x: 0.1, y: 0.1, z: 1.3 },
      down: false,
      touch: mitt,
    });
    const ground = { id: "ground", kind: "ground" } as const;
    see({
      ...still,
      seconds: 0.2,
      position: { x: 0.1, y: 0.037, z: 1 },
      down: true,
      touch: ground,
    });
  };
  const block = (fly: Fly, x = 0.1) =>
    blockPitch(fly, flight(), { length: 0.8, x }, { catcher: ratings, dice: diceFor(3, 1) });

  it("tells the ball's way from the plate on, and what it struck", () => {
    const { path } = block(drops);
    expect(path.points[0]).toEqual([0, 0.1, 0.35 - 0.0366, -0.5].map((n) => expect.closeTo(n, 2)));
    expect(path.strikes).toEqual([{ tick: 3, id: "catcher:mitt", kind: "gear" }]);
    expect(path.lands).toBe(10);
    expect(path.points.at(-1)![2]).toBe(0);
  });

  it("has him in front of the ball, but only as far as he gets on his knees", () => {
    expect(Math.abs(block(drops).aside - 0.1)).toBeLessThan(0.45);
    expect(block(drops, 3).aside).toBeLessThan(1);
    expect(blocksFrom({ ...block(drops), aside: 0.3 }, [0, 1.75])).toEqual([0.3, 1.75]);
  });

  it("lets him have a ball at his knees sooner than one that got away from him", () => {
    const { path } = block(drops);
    const near: Block = { aside: 0.1, path };
    const far: Block = { aside: -0.6, path };
    expect(upAgain(near)).toBeLessThan(upAgain(far));
  });

  it("doesn't wait for a ball that goes by him to strike the backstop", () => {
    const { path } = block(drops);
    const wall = { tick: 60, id: "wall 66", kind: "wall" } as const;
    const missed: Block = { aside: -0.6, path: { ...path, strikes: [wall] } };
    expect(upAgain(missed)).toBeLessThan(60);
  });
});
