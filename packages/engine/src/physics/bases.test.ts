import { describe, expect, it, vi } from "vitest";

import { BASE_MIDDLE, fromBase, reachesBase, wayTo } from "./bases";
import type { BatPhysics, BatTouch } from "./batPhysics";
import { BAG_AT } from "./field";

describe("the bases as they lie in the ballpark", () => {
  it("has first, third and home in fair ground, up to the foul line, and second on its corner", () => {
    for (const bag of [1, 3, 4] as const) {
      const [x, z] = BASE_MIDDLE[bag];
      expect(Math.abs(x)).toBeLessThan(-z);
      // The corner where the base paths meet belongs to it. A step into foul ground doesn't.
      const [cx, cz] = BAG_AT[bag];
      expect(fromBase([cx, cz], bag)).toBeCloseTo(0, 9);
      expect(fromBase([cx + Math.sign(cx) * 0.1, cz + (bag === 4 ? 0.1 : 0)], bag)).toBeGreaterThan(
        0.05,
      );
    }
    expect(BASE_MIDDLE[2]).toEqual(BAG_AT[2]);
  });

  it("puts the near side of first 18 inches before the corner, for whoever runs up the line", () => {
    const { along, across } = wayTo(1, 1);
    expect(along).toBeCloseTo(-0.2286, 6);
    expect(Math.abs(across)).toBeCloseTo(0.2286, 6);
    // Back to first from second he has the same 90 feet less 18 inches.
    expect(wayTo(1, -1).along).toBeCloseTo(-0.2286, 6);
    // Up the middle to second, half of it.
    expect(wayTo(2, 1).along).toBeCloseTo(0, 9);
  });
});

describe("sending a shoe or a hand to the base contact solver", () => {
  const zero = { x: 0, y: 0, z: 0 };
  const step = { from: [2, -1], velocity: [-4, 2], radius: 0.055 } as const;
  const sweep = () => vi.fn<BatPhysics["sweepSphereCapsule"]>().mockReturnValue({ status: "miss" });

  it("preserves a stationary toe and box in tenths of a millimetre at first", () => {
    const meet = vi.fn<NonNullable<BatPhysics["meet"]>>().mockReturnValue(null);
    const [x, z] = BASE_MIDDLE[1];
    const from = [x + 0.1, z - 0.1] as const;
    const physics = { meet, sweepSphereCapsule: sweep() };
    expect(reachesBase(physics, 1, { ...step, from, velocity: [0, 0] }, 0.02)).toBeUndefined();
    expect(meet).toHaveBeenCalledOnce();
    const [tip, base, duration] = meet.mock.calls[0]!;
    expect(tip.parts[0]?.shape).toEqual({ kind: "ball", radius: 550 });
    expect(tip.pose.position.x).toBeCloseTo(1414.213562, 5);
    expect(tip.pose.position.y).toBeCloseTo(230, 5);
    expect(tip.pose.position.z).toBeCloseTo(0, 5);
    expect(base.parts[0]?.shape).toEqual({ kind: "box", half: { x: 2286, y: 320, z: 2286 } });
    expect(base.pose.position).toEqual(zero);
    expect(tip.velocity).toEqual(zero);
    expect(base.velocity).toEqual(zero);
    expect(duration).toBe(0.02);
    expect(physics.sweepSphereCapsule).not.toHaveBeenCalled();
  });

  it("keeps a moving contact in world metres and uses the plate's actual hull", () => {
    const meet = vi
      .fn<NonNullable<BatPhysics["meet"]>>()
      .mockReturnValue({ seconds: 0.12, at: zero });
    const physics = { meet, sweepSphereCapsule: sweep() };
    expect(reachesBase(physics, 4, step, 0.4)).toBe(0.12);
    const [shoe, plate] = meet.mock.calls[0]!;
    expect(shoe.pose.position).toEqual({ x: 2, y: 0.055, z: -1 });
    expect(shoe.velocity).toEqual({ x: -4, y: 0, z: 2 });
    expect(plate.parts[0]?.shape.kind).toBe("hull");
    expect(plate.velocity).toEqual(zero);
    expect(physics.sweepSphereCapsule).not.toHaveBeenCalled();
  });

  it("takes the earliest confirmed edge without a shape query and ignores uncertain sweeps", () => {
    const hit = (time: number): BatTouch => ({
      status: "hit",
      time,
      point: zero,
      normal: zero,
      surfaceVelocity: zero,
    });
    const sweepSphereCapsule = sweep()
      .mockReturnValueOnce(hit(0.28))
      .mockReturnValueOnce({ status: "uncertain", from: 0.01, to: 0.02 })
      .mockReturnValueOnce(hit(0.15));
    const physics = { sweepSphereCapsule };
    expect(reachesBase(physics, 4, step, 0.4)).toBe(0.15);
    expect(sweepSphereCapsule).toHaveBeenCalledTimes(5);
    expect(sweepSphereCapsule.mock.calls[0]![0]).toMatchObject({
      duration: 0.4,
      sphere: {
        position: { x: 2, y: 0, z: -1 },
        velocity: { x: -4, y: 0, z: 2 },
        radius: expect.closeTo(0.0343, 4),
      },
    });
    expect(reachesBase(physics, 2, step, 0.4)).toBeUndefined();
    expect(sweepSphereCapsule).toHaveBeenCalledTimes(9);
    expect(reachesBase(physics, 2, { ...step, from: BASE_MIDDLE[2] }, 0.4)).toBe(0);
    expect(sweepSphereCapsule).toHaveBeenCalledTimes(9);
  });
});
