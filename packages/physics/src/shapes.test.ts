import { describe, expect, it } from "vitest";

import { gapTo, roundThing } from "./shapes";
import type { Shape, Thing, Turn, Vector } from "./things";

const surface = { bounce: 0.5, grip: 0.4 };
const quarter: Turn = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
const at = (x: number, y: number, z: number): Vector => ({ x, y, z });

const shapes: Record<Shape["kind"], Shape> = {
  box: { kind: "box", half: at(1, 2, 3) },
  ball: { kind: "ball", radius: 0.7 },
  capsule: { kind: "capsule", from: at(0, 0, 0), to: at(3, 4, 0), radius: 0.2 },
  hull: { kind: "hull", points: [at(0, 0, 0), at(5, 0, 0), at(0, 2, 0), at(0, 0, 3)] },
};

/** Every spot of a coarse grid around a thing that lies in or on it. */
const spotsIn = (thing: Thing) => {
  const spots: Vector[] = [];
  for (let x = -12; x <= 12; x += 0.5)
    for (let y = -12; y <= 12; y += 0.5)
      for (let z = -12; z <= 12; z += 0.5)
        if (
          thing.parts.some(
            (part) => gapTo(part, thing.pose ?? { position: at(0, 0, 0) }, at(x, y, z)) === 0,
          )
        )
          spots.push(at(x, y, z));
  return spots;
};
const away = (a: Vector, b: Vector) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe("roundThing", () => {
  it.each(Object.values(shapes))("holds all of a turned and moved $kind", (shape) => {
    const thing: Thing = {
      id: "it",
      kind: "it",
      pose: { position: at(1, 2, -1), turn: quarter },
      parts: [{ shape, surface, pose: { position: at(2, 0, 1), turn: quarter } }],
    };
    const { middle, radius } = roundThing(thing);
    const spots = spotsIn(thing);
    expect(spots.length).toBeGreaterThan(5);
    expect(Math.max(...spots.map((spot) => away(spot, middle)))).toBeLessThanOrEqual(radius);
  });

  it("holds every part of a thing with several", () => {
    const thing: Thing = {
      id: "it",
      kind: "it",
      parts: [
        { shape: shapes.box, surface },
        { shape: shapes.capsule, surface, pose: { position: at(-6, 0, 2) } },
      ],
    };
    const { middle, radius } = roundThing(thing);
    const far = Math.max(...spotsIn(thing).map((spot) => away(spot, middle)));
    expect(far).toBeLessThanOrEqual(radius);
    // Not needlessly big, or it would keep nothing away.
    expect(radius).toBeLessThan(2 * far);
  });
});
